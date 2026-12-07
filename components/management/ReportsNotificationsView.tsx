'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCheck,
  Download,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  computeFinancialProfitSummary,
  DateFilterPreset,
  DateRangeValue,
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
} from '@/lib/analytics-utils';
import {
  exportToSafeCsv,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/management-service';
import {
  ExpenseRecord,
  InventoryItem,
  NotificationRecord,
  OrderRecord,
  PaymentRecord,
  PurchaseOrder,
  ReturnRecord,
  SalesTransaction,
  SupplierRecord,
} from '@/lib/types';

type ReportTabKey =
  | 'sales'
  | 'revenue'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'purchases'
  | 'suppliers'
  | 'expenses'
  | 'profit';

const REPORT_TABS: { key: ReportTabKey; label: string }[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'revenue', label: 'Revenue' },
  { key: 'orders', label: 'Orders' },
  { key: 'products', label: 'Product Performance' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'profit', label: 'Profit' },
];

const DATE_PRESETS: { key: DateFilterPreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'last_7_days', label: 'Last 7 Days' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'custom', label: 'Custom' },
];

export function ReportsModule({
  orders,
  inventory = [],
  purchaseOrders = [],
  suppliers = [],
  expenses = [],
  returnsList = [],
}: {
  orders: OrderRecord[];
  inventory?: InventoryItem[];
  purchaseOrders?: PurchaseOrder[];
  suppliers?: SupplierRecord[];
  expenses?: ExpenseRecord[];
  returnsList?: ReturnRecord[];
  transactions?: SalesTransaction[];
}) {
  const { role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const canExport = hasPermission('reports', 'export');

  const [reportTab, setReportTab] = useState<ReportTabKey>('sales');
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'last_30_days', startDate: today, endDate: today };
  });

  const dateBounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const scopedOrders = useMemo(
    () => orders.filter((o) => isDateInRange(o.createdAt, dateBounds)),
    [dateBounds, orders]
  );

  const scopedPos = useMemo(
    () => purchaseOrders.filter((po) => isDateInRange(po.createdAt, dateBounds)),
    [dateBounds, purchaseOrders]
  );

  const scopedExpenses = useMemo(
    () => expenses.filter((e) => isDateInRange(e.expenseDate || e.createdAt, dateBounds)),
    [dateBounds, expenses]
  );

  const scopedReturns = useMemo(
    () => returnsList.filter((r) => isDateInRange(r.createdAt, dateBounds)),
    [dateBounds, returnsList]
  );

  const reportData = useMemo(() => {
    const activeOrders = scopedOrders.filter((o) => o.orderStatus !== 'cancelled');
    const byDistrict = new Map<string, { count: number; total: number }>();
    const byMethod = { cod: 0, bank_transfer: 0 };
    const dailyRevenue = new Map<string, { orders: number; gross: number; discounts: number; shipping: number }>();
    const productStats = new Map<
      string,
      { id: string; name: string; sku: string; units: number; revenue: number }
    >();
    const prodSkuMap = new Map(products.map((p) => [p.id, p.sku]));

    for (const o of activeOrders) {
      const dist = byDistrict.get(o.district || 'Unknown') || { count: 0, total: 0 };
      dist.count += 1;
      dist.total += o.total || 0;
      byDistrict.set(o.district || 'Unknown', dist);

      if (o.paymentMethod === 'bank_transfer') byMethod.bank_transfer += o.total || 0;
      else byMethod.cod += o.total || 0;

      const day = (o.createdAt || '').slice(0, 10) || 'Unknown';
      const dRec = dailyRevenue.get(day) || { orders: 0, gross: 0, discounts: 0, shipping: 0 };
      dRec.orders += 1;
      dRec.gross += o.total || 0;
      dRec.discounts += o.discount || 0;
      dRec.shipping += o.shippingFee || 0;
      dailyRevenue.set(day, dRec);

      for (const it of o.items || []) {
        const cur = productStats.get(it.productId) || {
          id: it.productId,
          name: it.productName,
          sku: prodSkuMap.get(it.productId) || it.productId,
          units: 0,
          revenue: 0,
        };
        cur.units += it.quantity || 1;
        cur.revenue += it.lineTotal || 0;
        productStats.set(it.productId, cur);
      }
    }

    const invMap = new Map(inventory.map((i) => [i.productId || i.id, i]));
    const inventoryRows = products.map((p) => {
      const inv = invMap.get(p.id);
      const qty = Math.max(0, inv ? inv.currentStock : p.stockQuantity || 0);
      const reorder = inv ? inv.reorderLevel : 10;
      const unitCost = inv?.unitCostLkr ?? 0;
      return {
        sku: inv?.sku || p.sku,
        name: p.name,
        qty,
        reorder,
        unitCost,
        sellPrice: p.priceLkr,
        retailValue: qty * p.priceLkr,
        costValue: unitCost > 0 ? qty * unitCost : null,
        status: qty <= 0 ? 'out_of_stock' : qty <= reorder ? 'low_stock' : 'healthy',
      };
    });

    const supplierStats = suppliers.map((s) => {
      const sPos = scopedPos.filter((po) => po.supplierId === s.id && po.status !== 'cancelled');
      return {
        id: s.id,
        companyName: s.companyName,
        country: s.country,
        poCount: sPos.length,
        openPos: sPos.filter((po) => po.status !== 'received').length,
        totalSpend: sPos.reduce((sum, po) => sum + (po.totalLkr || 0), 0),
        status: s.status,
      };
    });

    const expenseByCategory = new Map<string, { count: number; total: number }>();
    for (const ex of scopedExpenses) {
      const row = expenseByCategory.get(ex.category) || { count: 0, total: 0 };
      row.count += 1;
      row.total += ex.amountLkr || 0;
      expenseByCategory.set(ex.category, row);
    }

    const profitSummary = computeFinancialProfitSummary({
      orders: scopedOrders,
      expenses: scopedExpenses,
      inventory,
      purchaseOrders,
      products,
    });

    return {
      activeOrders,
      districts: Array.from(byDistrict.entries())
        .map(([district, stats]) => ({ district, ...stats }))
        .sort((a, b) => b.total - a.total),
      byMethod,
      dailyRevenue: Array.from(dailyRevenue.entries())
        .map(([date, stats]) => ({ date, ...stats }))
        .sort((a, b) => b.date.localeCompare(a.date)),
      productPerformance: Array.from(productStats.values()).sort((a, b) => b.revenue - a.revenue),
      inventoryRows,
      supplierStats,
      expenseCategories: Array.from(expenseByCategory.entries())
        .map(([category, stats]) => ({ category, ...stats }))
        .sort((a, b) => b.total - a.total),
      profitSummary,
    };
  }, [inventory, products, purchaseOrders, scopedExpenses, scopedOrders, scopedPos, suppliers]);

  const handleExportCurrentReport = () => {
    if (!canExport) return;
    const today = formatIsoDate(new Date());
    switch (reportTab) {
      case 'sales':
        exportToSafeCsv(
          `hioppa-sales-report-${today}.csv`,
          ['Order ID', 'Date', 'Customer', 'Channel', 'Payment Method', 'Status', 'Total (LKR)'],
          scopedOrders.map((o) => [
            o.orderId,
            (o.createdAt || '').slice(0, 10),
            o.customerName,
            o.source || 'website',
            o.paymentMethod,
            o.orderStatus,
            o.total,
          ])
        );
        break;
      case 'revenue':
        exportToSafeCsv(
          `hioppa-revenue-report-${today}.csv`,
          ['Date', 'Orders', 'Gross Total (LKR)', 'Discounts (LKR)', 'Shipping (LKR)'],
          reportData.dailyRevenue.map((d) => [d.date, d.orders, d.gross, d.discounts, d.shipping])
        );
        break;
      case 'orders':
        exportToSafeCsv(
          `hioppa-orders-district-report-${today}.csv`,
          ['District', 'Active Orders', 'Total Sales (LKR)'],
          reportData.districts.map((d) => [d.district, d.count, d.total])
        );
        break;
      case 'products':
        exportToSafeCsv(
          `hioppa-product-performance-${today}.csv`,
          ['SKU', 'Product', 'Units Sold', 'Revenue (LKR)'],
          reportData.productPerformance.map((p) => [p.sku, p.name, p.units, p.revenue])
        );
        break;
      case 'inventory':
        exportToSafeCsv(
          `hioppa-inventory-report-${today}.csv`,
          ['SKU', 'Product', 'Stock Qty', 'Reorder Level', 'Unit Cost (LKR)', 'Selling Price (LKR)', 'Retail Value (LKR)', 'Status'],
          reportData.inventoryRows.map((r) => [
            r.sku,
            r.name,
            r.qty,
            r.reorder,
            r.unitCost,
            r.sellPrice,
            r.retailValue,
            r.status,
          ])
        );
        break;
      case 'purchases':
        exportToSafeCsv(
          `hioppa-purchases-report-${today}.csv`,
          ['PO Number', 'Supplier', 'Freight', 'Expected Arrival', 'Total (LKR)', 'Status'],
          scopedPos.map((po) => [
            po.poNumber,
            po.supplierName,
            po.freightMethod,
            po.expectedArrivalDate || '',
            po.totalLkr,
            po.status,
          ])
        );
        break;
      case 'suppliers':
        exportToSafeCsv(
          `hioppa-suppliers-report-${today}.csv`,
          ['Supplier', 'Country', 'PO Count', 'Open POs', 'Spend (LKR)', 'Status'],
          reportData.supplierStats.map((s) => [
            s.companyName,
            s.country,
            s.poCount,
            s.openPos,
            s.totalSpend,
            s.status,
          ])
        );
        break;
      case 'expenses':
        exportToSafeCsv(
          `hioppa-expenses-report-${today}.csv`,
          ['Date', 'Title', 'Category', 'Vendor', 'Method', 'Amount (LKR)'],
          scopedExpenses.map((e) => [
            e.expenseDate,
            e.title,
            e.category,
            e.vendor,
            e.paymentMethod,
            e.amountLkr,
          ])
        );
        break;
      case 'profit':
        exportToSafeCsv(
          `hioppa-profit-statement-${today}.csv`,
          ['Metric', 'Value (LKR)', 'Completeness'],
          [
            ['Gross Sales', reportData.profitSummary.grossSales, 'Complete'],
            ['Net Sales (ex-shipping)', reportData.profitSummary.netSales, 'Complete'],
            [
              'Verified COGS',
              reportData.profitSummary.cogsTotal ?? 'Unavailable (Missing Unit Cost)',
              reportData.profitSummary.cogsAvailable ? 'Complete' : 'Incomplete',
            ],
            [
              'Gross Profit',
              reportData.profitSummary.grossProfit ?? 'Pending COGS',
              reportData.profitSummary.cogsAvailable ? 'Complete' : 'Incomplete',
            ],
            ['Operating Expenses', reportData.profitSummary.totalExpenses, 'Complete'],
            [
              'Net Profit',
              reportData.profitSummary.netProfit ?? 'Pending COGS',
              reportData.profitSummary.cogsAvailable ? 'Complete' : 'Incomplete',
            ],
          ]
        );
        break;
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#1b5e20]" />
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Business Reports &amp; CSV Exports
              </h2>
              <p className="text-xs text-[#4a554a]">
                9 live operational &amp; financial reports computed directly from Firestore collections.
              </p>
            </div>
          </div>

          {canExport && (
            <button
              type="button"
              onClick={handleExportCurrentReport}
              className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export {REPORT_TABS.find((t) => t.key === reportTab)?.label} CSV</span>
            </button>
          )}
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#e6ebe6]">
          <Calendar className="w-3.5 h-3.5 text-[#1b5e20]" />
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Date Window:</span>
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setDateRange((prev) => ({ ...prev, preset: p.key }))}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                dateRange.preset === p.key
                  ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]'
                  : 'text-[#4a554a] hover:bg-[#f5f7f5]'
              }`}
            >
              {p.label}
            </button>
          ))}
          {dateRange.preset === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={dateRange.startDate}
                onChange={(e) => setDateRange((prev) => ({ ...prev, startDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
              <span className="text-[#717a6d]">&rarr;</span>
              <input
                type="date"
                value={dateRange.endDate}
                onChange={(e) => setDateRange((prev) => ({ ...prev, endDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
            </div>
          )}
        </div>

        {/* 9 Report Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          {REPORT_TABS.filter((t) =>
            role === 'owner' ? true : t.key !== 'expenses' && t.key !== 'profit'
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setReportTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                reportTab === t.key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* REPORT BODIES */}
      {reportTab === 'sales' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
            <span className="font-bold text-[#171c18]">
              Sales Report ({reportData.activeOrders.length} active orders)
            </span>
            <span className="font-extrabold text-[#1b5e20] tabular-nums">
              COD: {currency} {reportData.byMethod.cod.toLocaleString()} &bull; Bank Transfer: {currency} {reportData.byMethod.bank_transfer.toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Order ID</th>
                  <th className="py-3 px-4 font-extrabold">Date</th>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Method</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {scopedOrders.map((o) => (
                  <tr key={o.orderId}>
                    <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{o.orderId}</td>
                    <td className="py-3 px-4 text-[#4a554a]">{(o.createdAt || '').slice(0, 10)}</td>
                    <td className="py-3 px-4">{o.customerName}</td>
                    <td className="py-3 px-4 uppercase text-[10px]">{o.paymentMethod.replace('_', ' ')}</td>
                    <td className="py-3 px-4 uppercase text-[10px] font-bold">{o.orderStatus.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                      {currency} {o.total.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'revenue' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold">Daily Revenue Breakdown</span>
            <span className="font-extrabold text-[#1b5e20] tabular-nums">
              Total: {currency} {reportData.profitSummary.grossSales.toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Date</th>
                  <th className="py-3 px-4 font-extrabold">Orders</th>
                  <th className="py-3 px-4 font-extrabold">Discounts</th>
                  <th className="py-3 px-4 font-extrabold">Shipping</th>
                  <th className="py-3 px-4 font-extrabold text-right">Gross Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.dailyRevenue.map((d) => (
                  <tr key={d.date}>
                    <td className="py-3 px-4 font-mono font-bold">{d.date}</td>
                    <td className="py-3 px-4 tabular-nums">{d.orders}</td>
                    <td className="py-3 px-4 tabular-nums">{currency} {d.discounts.toLocaleString()}</td>
                    <td className="py-3 px-4 tabular-nums">{currency} {d.shipping.toLocaleString()}</td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {d.gross.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold">Orders by Sri Lankan District</span>
            <span className="text-[#4a554a]">{scopedReturns.length} return(s) in range</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">District</th>
                  <th className="py-3 px-4 font-extrabold">Active Orders</th>
                  <th className="py-3 px-4 font-extrabold text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.districts.map((d) => (
                  <tr key={d.district}>
                    <td className="py-3 px-4 font-bold">{d.district}</td>
                    <td className="py-3 px-4 tabular-nums">{d.count}</td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {d.total.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'products' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">SKU</th>
                  <th className="py-3 px-4 font-extrabold">Product</th>
                  <th className="py-3 px-4 font-extrabold">Units Sold</th>
                  <th className="py-3 px-4 font-extrabold text-right">Sales Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.productPerformance.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono text-[#1b5e20]">{p.sku}</td>
                    <td className="py-3 px-4 font-bold">{p.name}</td>
                    <td className="py-3 px-4 tabular-nums">{p.units}</td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {p.revenue.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'inventory' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
            <span className="font-bold">Current Warehouse Valuation</span>
            <span className="font-extrabold text-[#1b5e20] tabular-nums">
              Retail Value: {currency} {reportData.profitSummary.inventoryRetailValue.toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">SKU</th>
                  <th className="py-3 px-4 font-extrabold">Product</th>
                  <th className="py-3 px-4 font-extrabold">Qty</th>
                  <th className="py-3 px-4 font-extrabold">Unit Cost</th>
                  <th className="py-3 px-4 font-extrabold">Retail Value</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.inventoryRows.map((r) => (
                  <tr key={r.sku}>
                    <td className="py-3 px-4 font-mono text-[#1b5e20]">{r.sku}</td>
                    <td className="py-3 px-4 font-bold">{r.name}</td>
                    <td className="py-3 px-4 font-bold tabular-nums">{r.qty}</td>
                    <td className="py-3 px-4 tabular-nums">
                      {r.unitCost > 0 ? `${currency} ${r.unitCost.toLocaleString()}` : 'Not set'}
                    </td>
                    <td className="py-3 px-4 font-extrabold tabular-nums">
                      {currency} {r.retailValue.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 uppercase text-[10px] font-bold">{r.status.replace('_', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'purchases' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">PO Number</th>
                  <th className="py-3 px-4 font-extrabold">Supplier</th>
                  <th className="py-3 px-4 font-extrabold">Freight</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">Total Landed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {scopedPos.map((po) => (
                  <tr key={po.id}>
                    <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{po.poNumber}</td>
                    <td className="py-3 px-4 font-bold">{po.supplierName}</td>
                    <td className="py-3 px-4 uppercase text-[10px]">{po.freightMethod.replace('_', ' ')}</td>
                    <td className="py-3 px-4 uppercase text-[10px] font-bold">{po.status.replace('_', ' ')}</td>
                    <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                      {currency} {po.totalLkr.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'suppliers' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Supplier</th>
                  <th className="py-3 px-4 font-extrabold">Country</th>
                  <th className="py-3 px-4 font-extrabold">PO Count</th>
                  <th className="py-3 px-4 font-extrabold">Open POs</th>
                  <th className="py-3 px-4 font-extrabold text-right">Purchase Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.supplierStats.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-bold">{s.companyName}</td>
                    <td className="py-3 px-4">{s.country}</td>
                    <td className="py-3 px-4 tabular-nums">{s.poCount}</td>
                    <td className="py-3 px-4 tabular-nums">{s.openPos}</td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {s.totalSpend.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'expenses' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold">Expenses by Category</span>
            <span className="font-extrabold text-[#ba1a1a] tabular-nums">
              Total: {currency} {reportData.profitSummary.totalExpenses.toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Category</th>
                  <th className="py-3 px-4 font-extrabold">Entries</th>
                  <th className="py-3 px-4 font-extrabold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.expenseCategories.map((c) => (
                  <tr key={c.category}>
                    <td className="py-3 px-4 uppercase font-bold text-[#1b5e20]">{c.category.replace('_', ' ')}</td>
                    <td className="py-3 px-4 tabular-nums">{c.count}</td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#ba1a1a] tabular-nums">
                      {currency} {c.total.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'profit' && (
        <div className="bg-white rounded-2xl border border-[#a5d6a7] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#e6ebe6] pb-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Profit &amp; Margin Statement (Strict Verified Accounting)
              </h3>
              <p className="text-xs text-[#4a554a]">
                Calculated only from recorded order revenue, verified unit cost COGS, and logged operating expenses.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Gross Sales Revenue</div>
              <div className="text-xl font-extrabold text-[#171c18] tabular-nums mt-1">
                {currency} {reportData.profitSummary.grossSales.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Verified COGS</div>
              <div className="text-xl font-extrabold text-[#171c18] tabular-nums mt-1">
                {reportData.profitSummary.cogsTotal !== null
                  ? `${currency} ${reportData.profitSummary.cogsTotal.toLocaleString()}`
                  : 'Cost incomplete'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Operating Expenses</div>
              <div className="text-xl font-extrabold text-[#ba1a1a] tabular-nums mt-1">
                {currency} {reportData.profitSummary.totalExpenses.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7]">
              <div className="font-bold text-[#1b5e20]">Net Profit</div>
              <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums mt-1">
                {reportData.profitSummary.netProfit !== null
                  ? `${currency} ${reportData.profitSummary.netProfit.toLocaleString()}`
                  : 'Pending COGS'}
              </div>
            </div>
          </div>

          {!reportData.profitSummary.cogsAvailable && (
            <p className="text-xs text-[#4a554a]">
              Add verified unit costs in Inventory or receive Purchase Orders for:{' '}
              <strong>{reportData.profitSummary.cogsMissingSkus.join(', ')}</strong>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function NotificationsCenterView({
  notifications,
  orders = [],
  inventory = [],
  purchaseOrders = [],
  payments = [],
  returnsList = [],
}: {
  notifications: NotificationRecord[];
  orders?: OrderRecord[];
  inventory?: InventoryItem[];
  purchaseOrders?: PurchaseOrder[];
  payments?: PaymentRecord[];
  returnsList?: ReturnRecord[];
}) {
  const { role } = useAdminAuth();
  const { products } = useCms();
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const basePath = role === 'owner' ? '/owner' : '/director';

  const liveOperationalAlerts = useMemo(() => {
    const invMap = new Map(inventory.map((i) => [i.productId || i.id, i]));
    const lowStockSkus = products.filter((p) => {
      const inv = invMap.get(p.id);
      const qty = inv ? inv.currentStock : p.stockQuantity;
      const reorder = inv ? inv.reorderLevel : 10;
      return qty <= reorder;
    });
    const pendingOrders = orders.filter(
      (o) => o.orderStatus === 'pending' || o.orderStatus === 'confirmed'
    );
    const pendingPos = purchaseOrders.filter(
      (po) => po.status === 'draft' || po.status === 'ordered' || po.status === 'partially_received'
    );
    const pendingTransfers = orders.filter(
      (o) => o.orderStatus !== 'cancelled' && o.paymentStatus === 'awaiting_transfer'
    );
    const pendingPayRecords = payments.filter((p) => p.status === 'pending');
    const pendingReturns = returnsList.filter((r) => r.status === 'requested');

    return [
      {
        id: 'live-low-stock',
        label: 'Low / Out-of-Stock SKUs',
        count: lowStockSkus.length,
        detail: `${lowStockSkus.filter((p) => (invMap.get(p.id)?.currentStock ?? p.stockQuantity) <= 0).length} out of stock`,
        href: `${basePath}/inventory`,
      },
      {
        id: 'live-new-orders',
        label: 'New / Pending Orders',
        count: pendingOrders.length,
        detail: 'Awaiting dispatch prep',
        href: `${basePath}/orders`,
      },
      {
        id: 'live-pending-pos',
        label: 'Pending Purchase Orders',
        count: pendingPos.length,
        detail: 'Inbound shipments open',
        href: `${basePath}/purchase-orders`,
      },
      {
        id: 'live-pending-payments',
        label: 'Pending Payments & Slips',
        count: pendingTransfers.length + pendingPayRecords.length,
        detail: 'Awaiting bank transfer verification',
        href: role === 'owner' ? '/owner/finance' : `${basePath}/orders`,
      },
      {
        id: 'live-pending-returns',
        label: 'Pending Return Requests',
        count: pendingReturns.length,
        detail: 'Awaiting manager decision',
        href: `${basePath}/returns`,
      },
    ];
  }, [basePath, inventory, orders, payments, products, purchaseOrders, returnsList, role]);

  return (
    <div className="space-y-6">
      {/* Live Computed Operational Queue */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {liveOperationalAlerts.map((alert) => (
          <Link
            key={alert.id}
            href={alert.href}
            className={`rounded-2xl border p-4 shadow-xs transition-colors flex flex-col justify-between gap-2 ${
              alert.count > 0
                ? 'bg-[#e8f5e9]/60 border-[#81c784] hover:border-[#1b5e20]'
                : 'bg-white border-[#e6ebe6] hover:border-[#81c784]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-[#1b5e20]">{alert.label}</span>
              <AlertTriangle
                className={`w-3.5 h-3.5 ${alert.count > 0 ? 'text-[#1b5e20]' : 'text-[#717a6d]'}`}
              />
            </div>
            <div className="text-2xl font-extrabold text-[#171c18] tabular-nums">{alert.count}</div>
            <div className="text-[10px] text-[#4a554a]">{alert.detail}</div>
          </Link>
        ))}
      </div>

      {/* Persisted Firestore Alerts Feed */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-[#1b5e20]" />
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              System &amp; Inventory Alert Stream
            </h2>
            <p className="text-xs text-[#4a554a]">
              {unreadIds.length} unread alert(s) recorded across orders, stock thresholds, purchase orders, and payments.
            </p>
          </div>
        </div>
        {unreadIds.length > 0 && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead(unreadIds)}
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#e6ebe6] py-14 text-center text-xs text-[#4a554a]">
            No persisted notification events recorded yet. Live operational queues above update automatically.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                if (!n.read) void markNotificationRead(n.id);
              }}
              className={`rounded-2xl border p-4 cursor-pointer transition-colors flex items-start justify-between gap-4 ${
                n.read
                  ? 'bg-white border-[#e6ebe6]'
                  : 'bg-[#e8f5e9]/70 border-[#a5d6a7]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#1b5e20] text-white text-[10px] font-bold uppercase">
                    {n.category}
                  </span>
                  <span className="text-[10px] font-bold uppercase text-[#388e3c]">
                    {n.severity}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#171c18]">{n.title}</h3>
                <p className="text-xs text-[#4a554a]">{n.message}</p>
              </div>
              <span className="text-[11px] text-[#717a6d] shrink-0">
                {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
