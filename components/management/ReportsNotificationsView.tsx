'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCheck,
  Download,
  Search,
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
import { normalizeExpenseRecord } from '@/lib/expense-validation';
import {
  exportToSafeCsv,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/management-service';
import {
  buildInvoiceReports,
  formatInvoiceReportTableSpec,
} from '@/lib/invoice-reports';
import {
  buildInvoiceReportCsvString,
} from '@/lib/invoice-report-export';
import {
  CustomerRecord,
  ExpenseCategoryRecord,
  ExpenseRecord,
  InventoryItem,
  InvoiceRecord,
  NotificationRecord,
  OrderRecord,
  PaymentRecord,
  PurchaseOrder,
  ReturnRecord,
  SalesTransaction,
  SupplierRecord,
  WalkInSaleRecord,
} from '@/lib/types';

type ReportTabKey =
  | 'sales'
  | 'revenue'
  | 'invoices'
  | 'orders-daily'
  | 'orders-weekly'
  | 'orders-monthly'
  | 'products'
  | 'inventory'
  | 'low-stock'
  | 'purchases'
  | 'delivery'
  | 'customers'
  | 'suppliers'
  | 'expenses'
  | 'profit';

const REPORT_TABS: {
  key: ReportTabKey;
  label: string;
  requiredModule?: 'finance' | 'expenses' | 'invoices';
}[] = [
  { key: 'sales', label: 'Sales', requiredModule: 'finance' },
  { key: 'revenue', label: 'Revenue', requiredModule: 'finance' },
  { key: 'invoices', label: 'Invoices & Billing', requiredModule: 'invoices' },
  { key: 'orders-daily', label: 'Daily Orders' },
  { key: 'orders-weekly', label: 'Weekly Orders' },
  { key: 'orders-monthly', label: 'Monthly Orders' },
  { key: 'products', label: 'Product Performance' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'low-stock', label: 'Low / Out-of-Stock' },
  { key: 'purchases', label: 'Purchase Orders' },
  { key: 'delivery', label: 'Delivery & Districts' },
  { key: 'customers', label: 'Customer Activity' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'expenses', label: 'Expenses', requiredModule: 'expenses' },
  { key: 'profit', label: 'Profit', requiredModule: 'finance' },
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

function getWeekStartKey(dateIso: string): string {
  const clean = (dateIso || '').slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean || 'Unknown';
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  return formatIsoDate(monday);
}

export function ReportsModule({
  orders,
  walkInSales = [],
  inventory = [],
  purchaseOrders = [],
  suppliers = [],
  customers = [],
  expenses = [],
  expenseCategories = [],
  returnsList = [],
  invoices = [],
  invoicePayments = [],
}: {
  orders: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  inventory?: InventoryItem[];
  purchaseOrders?: PurchaseOrder[];
  suppliers?: SupplierRecord[];
  customers?: CustomerRecord[];
  expenses?: ExpenseRecord[];
  expenseCategories?: ExpenseCategoryRecord[];
  returnsList?: ReturnRecord[];
  transactions?: SalesTransaction[];
  invoices?: InvoiceRecord[];
  invoicePayments?: PaymentRecord[];
}) {
  const { role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const isOwner = role === 'owner';
  const basePath = isOwner ? '/owner' : '/director';
  const canViewFinance = isOwner || hasPermission('finance', 'view');
  const canViewExpenses = isOwner || hasPermission('expenses', 'view') || canViewFinance;
  const canViewWalkIn = isOwner || hasPermission('walkInSales', 'view') || canViewFinance;
  const canViewInvoices = isOwner || hasPermission('invoices', 'view');
  const canExport = hasPermission('reports', 'export');

  const [reportTab, setReportTab] = useState<ReportTabKey>(() =>
    canViewFinance ? 'sales' : 'orders-daily'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'last_30_days', startDate: today, endDate: today };
  });

  const activeTab: ReportTabKey =
    (reportTab === 'sales' || reportTab === 'revenue' || reportTab === 'profit') && !canViewFinance
      ? canViewExpenses
        ? 'expenses'
        : 'orders-daily'
      : reportTab === 'expenses' && !canViewExpenses
      ? 'orders-daily'
      : reportTab === 'invoices' && !canViewInvoices
      ? 'orders-daily'
      : reportTab;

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
    () =>
      expenses
        .map((e) => normalizeExpenseRecord(e, expenseCategories))
        .filter((e) => isDateInRange(e.expenseDate || e.createdAt, dateBounds)),
    [dateBounds, expenseCategories, expenses]
  );

  const scopedReturns = useMemo(
    () => returnsList.filter((r) => isDateInRange(r.createdAt, dateBounds)),
    [dateBounds, returnsList]
  );

  const scopedWalkInSales = useMemo(
    () =>
      canViewWalkIn
        ? walkInSales.filter(
            (w) => w.saleStatus !== 'voided' && isDateInRange(w.saleDate || w.createdAt, dateBounds)
          )
        : [],
    [canViewWalkIn, dateBounds, walkInSales]
  );

  const invoiceReportSummary = useMemo(() => {
    if (!canViewInvoices) return null;
    const presetMap =
      dateRange.preset === 'today'
        ? ('today' as const)
        : dateRange.preset === 'this_month'
          ? ('this_month' as const)
          : dateRange.preset === 'last_30_days'
            ? ('last_30_days' as const)
            : dateRange.preset === 'all'
              ? ('all' as const)
              : ('custom' as const);
    return buildInvoiceReports({
      invoices,
      payments: invoicePayments,
      filter: {
        datePreset: presetMap,
        startDate: dateBounds.startIso || '',
        endDate: dateBounds.endIso || '',
        dateBasis: 'issueDate',
        customerId: 'all',
        customerQuery: searchQuery,
        invoiceStatus: 'all',
        paymentStatus: 'all',
      },
    });
  }, [canViewInvoices, dateBounds.endIso, dateBounds.startIso, dateRange.preset, invoicePayments, invoices, searchQuery]);

  const reportData = useMemo(() => {
    const activeOrders = scopedOrders.filter((o) => o.orderStatus !== 'cancelled');
    const byDistrict = new Map<string, { count: number; delivered: number; active: number; total: number }>();
    const byOrderStatus = new Map<string, number>();
    const byMethod = { cod: 0, bank_transfer: 0 };
    const dailyMap = new Map<
      string,
      {
        orders: number;
        delivered: number;
        cancelled: number;
        deliveredRev: number;
        gross: number;
        discounts: number;
        shipping: number;
      }
    >();
    const weeklyMap = new Map<string, { orders: number; delivered: number; cancelled: number; gross: number }>();
    const monthlyMap = new Map<string, { orders: number; delivered: number; cancelled: number; gross: number }>();
    const productStats = new Map<
      string,
      { id: string; name: string; sku: string; units: number; revenue: number }
    >();
    const prodSkuMap = new Map(products.map((p) => [p.id, p.sku]));

    for (const o of scopedOrders) {
      byOrderStatus.set(o.orderStatus, (byOrderStatus.get(o.orderStatus) || 0) + 1);
      const dayKey = (o.createdAt || '').slice(0, 10) || 'Unknown';
      const weekKey = getWeekStartKey(dayKey);
      const monthKey = dayKey.slice(0, 7) || 'Unknown';
      const isCancelled = o.orderStatus === 'cancelled';
      const isDelivered = o.orderStatus === 'delivered';

      const dRec = dailyMap.get(dayKey) || {
        orders: 0,
        delivered: 0,
        cancelled: 0,
        deliveredRev: 0,
        gross: 0,
        discounts: 0,
        shipping: 0,
      };
      dRec.orders += 1;
      if (isDelivered) {
        dRec.delivered += 1;
        dRec.deliveredRev += o.total || 0;
      }
      if (isCancelled) dRec.cancelled += 1;
      else {
        dRec.gross += o.total || 0;
        dRec.discounts += o.discount || 0;
        dRec.shipping += o.shippingFee || 0;
      }
      dailyMap.set(dayKey, dRec);

      const wRec = weeklyMap.get(weekKey) || { orders: 0, delivered: 0, cancelled: 0, gross: 0 };
      wRec.orders += 1;
      if (isDelivered) wRec.delivered += 1;
      if (isCancelled) wRec.cancelled += 1;
      else wRec.gross += o.total || 0;
      weeklyMap.set(weekKey, wRec);

      const mRec = monthlyMap.get(monthKey) || { orders: 0, delivered: 0, cancelled: 0, gross: 0 };
      mRec.orders += 1;
      if (isDelivered) mRec.delivered += 1;
      if (isCancelled) mRec.cancelled += 1;
      else mRec.gross += o.total || 0;
      monthlyMap.set(monthKey, mRec);

      const distKey = o.district || 'Unknown';
      const dist = byDistrict.get(distKey) || { count: 0, delivered: 0, active: 0, total: 0 };
      dist.count += 1;
      if (isDelivered) dist.delivered += 1;
      if (!isCancelled) {
        dist.active += 1;
        dist.total += o.total || 0;
      }
      byDistrict.set(distKey, dist);
    }

    for (const w of scopedWalkInSales) {
      const dayKey = (w.saleDate || w.createdAt || '').slice(0, 10) || 'Unknown';
      const dRec = dailyMap.get(dayKey) || {
        orders: 0,
        delivered: 0,
        cancelled: 0,
        deliveredRev: 0,
        gross: 0,
        discounts: 0,
        shipping: 0,
      };
      dRec.orders += 1;
      dRec.delivered += 1;
      dRec.deliveredRev += w.finalPayableLkr || 0;
      dRec.gross += w.finalPayableLkr || 0;
      dRec.discounts += w.discountLkr || 0;
      dailyMap.set(dayKey, dRec);
    }

    for (const o of activeOrders) {
      if (o.paymentMethod === 'bank_transfer') byMethod.bank_transfer += o.total || 0;
      else byMethod.cod += o.total || 0;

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
        warehouse: inv?.warehouseLocation || 'Matara Main Warehouse',
      };
    });

    const lowStockRows = inventoryRows
      .filter((r) => r.status === 'low_stock' || r.status === 'out_of_stock')
      .sort((a, b) => a.qty - b.qty);

    const supplierStats = suppliers.map((s) => {
      const sPos = scopedPos.filter((po) => po.supplierId === s.id && po.status !== 'cancelled');
      return {
        id: s.id,
        companyName: s.companyName,
        country: s.country,
        specialty: s.categorySpecialty,
        leadTimeDays: s.leadTimeDays,
        poCount: sPos.length,
        openPos: sPos.filter((po) => po.status !== 'received').length,
        totalSpend: sPos.reduce((sum, po) => sum + (po.totalLkr || 0), 0),
        status: s.status,
      };
    });

    const customerActivity = [...customers]
      .map((c) => ({
        ...c,
        ordersInWindow: scopedOrders.filter(
          (o) =>
            o.customerId === c.id ||
            (o.customerPhone && o.customerPhone === c.phone)
        ).length,
      }))
      .sort((a, b) => (b.lastOrderAt || b.updatedAt || '').localeCompare(a.lastOrderAt || a.updatedAt || ''));

    const expenseByCategory = new Map<
      string,
      { label: string; count: number; total: number; paid: number; outstanding: number }
    >();
    for (const ex of scopedExpenses) {
      const row = expenseByCategory.get(ex.category) || {
        label: ex.categoryName,
        count: 0,
        total: 0,
        paid: 0,
        outstanding: 0,
      };
      row.count += 1;
      row.total += ex.finalAmountLkr;
      row.paid += ex.amountPaidLkr;
      row.outstanding += ex.outstandingBalanceLkr;
      expenseByCategory.set(ex.category, row);
    }

    const profitSummary = computeFinancialProfitSummary({
      orders: scopedOrders,
      walkInSales: scopedWalkInSales,
      expenses: scopedExpenses,
      inventory,
      purchaseOrders,
      products,
      returnsList: scopedReturns,
    });

    return {
      activeOrders,
      byOrderStatus: Array.from(byOrderStatus.entries()).map(([status, count]) => ({ status, count })),
      districts: Array.from(byDistrict.entries())
        .map(([district, stats]) => ({ district, ...stats }))
        .sort((a, b) => b.count - a.count),
      byMethod,
      dailyRevenue: Array.from(dailyMap.entries())
        .map(([date, stats]) => ({ date, ...stats }))
        .sort((a, b) => b.date.localeCompare(a.date)),
      weeklyOrders: Array.from(weeklyMap.entries())
        .map(([weekStart, stats]) => ({ weekStart, ...stats }))
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
      monthlyOrders: Array.from(monthlyMap.entries())
        .map(([month, stats]) => ({ month, ...stats }))
        .sort((a, b) => b.month.localeCompare(a.month)),
      productPerformance: Array.from(productStats.values()).sort((a, b) => b.units - a.units),
      inventoryRows,
      lowStockRows,
      supplierStats,
      customerActivity,
      expenseCategories: Array.from(expenseByCategory.entries())
        .map(([category, stats]) => ({ category, ...stats }))
        .sort((a, b) => b.total - a.total),
      profitSummary,
    };
  }, [customers, inventory, products, purchaseOrders, scopedExpenses, scopedOrders, scopedPos, scopedReturns, scopedWalkInSales, suppliers]);

  const q = searchQuery.trim().toLowerCase();

  const handleExportCurrentReport = () => {
    if (!canExport) return;
    const today = formatIsoDate(new Date());
    switch (activeTab) {
      case 'sales':
        exportToSafeCsv(
          `hioppa-sales-report-${today}.csv`,
          ['ID', 'Date', 'Customer', 'Channel', 'Payment Method', 'Status', 'Total (LKR)'],
          [
            ...scopedOrders.map((o) => [
              o.orderId,
              (o.createdAt || '').slice(0, 10),
              o.customerName,
              o.source || 'website',
              o.paymentMethod,
              o.orderStatus,
              o.total,
            ]),
            ...scopedWalkInSales.map((w) => [
              w.saleId,
              w.saleDate || (w.createdAt || '').slice(0, 10),
              w.customerName,
              'walk_in_office',
              w.paymentMethod,
              w.paymentStatus,
              w.finalPayableLkr,
            ]),
          ]
        );
        break;
      case 'revenue':
        exportToSafeCsv(
          `hioppa-revenue-report-${today}.csv`,
          [
            'Date',
            'Orders',
            'Delivered Revenue (LKR)',
            'Active Order Volume (LKR)',
            'Discounts (LKR)',
            'Shipping (LKR)',
          ],
          reportData.dailyRevenue.map((d) => [
            d.date,
            d.orders,
            d.deliveredRev,
            d.gross,
            d.discounts,
            d.shipping,
          ])
        );
        break;
      case 'orders-daily':
        exportToSafeCsv(
          `hioppa-daily-orders-${today}.csv`,
          ['Date', 'Total Orders', 'Delivered', 'Cancelled', 'Order Volume (LKR)'],
          reportData.dailyRevenue.map((d) => [d.date, d.orders, d.delivered, d.cancelled, d.gross])
        );
        break;
      case 'orders-weekly':
        exportToSafeCsv(
          `hioppa-weekly-orders-${today}.csv`,
          ['Week Starting', 'Total Orders', 'Delivered', 'Cancelled', 'Order Volume (LKR)'],
          reportData.weeklyOrders.map((w) => [w.weekStart, w.orders, w.delivered, w.cancelled, w.gross])
        );
        break;
      case 'orders-monthly':
        exportToSafeCsv(
          `hioppa-monthly-orders-${today}.csv`,
          ['Month', 'Total Orders', 'Delivered', 'Cancelled', 'Order Volume (LKR)'],
          reportData.monthlyOrders.map((m) => [m.month, m.orders, m.delivered, m.cancelled, m.gross])
        );
        break;
      case 'products':
        exportToSafeCsv(
          `hioppa-product-performance-${today}.csv`,
          ['SKU', 'Product', 'Units Sold', 'Sales Value (LKR)'],
          reportData.productPerformance.map((p) => [p.sku, p.name, p.units, p.revenue])
        );
        break;
      case 'inventory':
        exportToSafeCsv(
          `hioppa-inventory-report-${today}.csv`,
          isOwner
            ? ['SKU', 'Product', 'Stock Qty', 'Reorder Level', 'Unit Cost (LKR)', 'Selling Price (LKR)', 'Retail Value (LKR)', 'Status']
            : ['SKU', 'Product', 'Stock Qty', 'Reorder Level', 'Selling Price (LKR)', 'Retail Value (LKR)', 'Status'],
          reportData.inventoryRows.map((r) =>
            isOwner
              ? [r.sku, r.name, r.qty, r.reorder, r.unitCost, r.sellPrice, r.retailValue, r.status]
              : [r.sku, r.name, r.qty, r.reorder, r.sellPrice, r.retailValue, r.status]
          )
        );
        break;
      case 'low-stock':
        exportToSafeCsv(
          `hioppa-low-stock-report-${today}.csv`,
          ['SKU', 'Product', 'Warehouse', 'Current Stock', 'Reorder Level', 'Status'],
          reportData.lowStockRows.map((r) => [r.sku, r.name, r.warehouse, r.qty, r.reorder, r.status])
        );
        break;
      case 'purchases':
        exportToSafeCsv(
          `hioppa-purchases-report-${today}.csv`,
          isOwner
            ? ['PO Number', 'Supplier', 'Freight', 'Expected Arrival', 'Actual Arrival', 'Total (LKR)', 'Status']
            : ['PO Number', 'Supplier', 'Freight', 'Expected Arrival', 'Actual Arrival', 'Total Units', 'Status'],
          scopedPos.map((po) => [
            po.poNumber,
            po.supplierName,
            po.freightMethod,
            po.expectedArrivalDate || '',
            po.actualArrivalDate || '',
            isOwner
              ? po.totalLkr
              : po.items.reduce((s, i) => s + (i.quantityOrdered || 0), 0),
            po.status,
          ])
        );
        break;
      case 'delivery':
        exportToSafeCsv(
          `hioppa-delivery-districts-${today}.csv`,
          ['District', 'Total Orders', 'Delivered Orders', 'Active / Non-Cancelled', 'Order Volume (LKR)'],
          reportData.districts.map((d) => [d.district, d.count, d.delivered, d.active, d.total])
        );
        break;
      case 'customers':
        exportToSafeCsv(
          `hioppa-customer-activity-${today}.csv`,
          ['Customer', 'Phone', 'City', 'District', 'Total Orders', 'Orders in Window', 'Loyalty Tier', 'Last Order'],
          reportData.customerActivity.map((c) => [
            c.name,
            c.phone,
            c.city,
            c.district,
            c.totalOrders,
            c.ordersInWindow,
            c.loyaltyTier,
            c.lastOrderAt || '',
          ])
        );
        break;
      case 'suppliers':
        exportToSafeCsv(
          `hioppa-suppliers-report-${today}.csv`,
          isOwner
            ? ['Supplier', 'Country', 'Lead Time (Days)', 'PO Count', 'Open POs', 'Spend (LKR)', 'Status']
            : ['Supplier', 'Country', 'Lead Time (Days)', 'PO Count', 'Open POs', 'Status'],
          reportData.supplierStats.map((s) =>
            isOwner
              ? [s.companyName, s.country, s.leadTimeDays, s.poCount, s.openPos, s.totalSpend, s.status]
              : [s.companyName, s.country, s.leadTimeDays, s.poCount, s.openPos, s.status]
          )
        );
        break;
      case 'expenses':
        exportToSafeCsv(
          `hioppa-expenses-report-${today}.csv`,
          [
            'Expense ID',
            'Date',
            'Title',
            'Category',
            'Scope',
            'Vendor',
            'Method',
            'Status',
            'Total (LKR)',
            'Paid (LKR)',
            'Outstanding (LKR)',
          ],
          scopedExpenses.map((e) => [
            e.expenseNumber,
            e.expenseDate,
            e.title,
            e.categoryName,
            e.costScope,
            e.vendor,
            e.paymentMethod,
            e.paymentStatus,
            e.finalAmountLkr,
            e.amountPaidLkr,
            e.outstandingBalanceLkr,
          ])
        );
        break;
      case 'invoices':
        if (invoiceReportSummary) {
          const spec = formatInvoiceReportTableSpec({
            reportType: 'invoice_summary',
            reports: invoiceReportSummary,
            currency,
          });
          const csv = buildInvoiceReportCsvString(spec);
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `hioppa-invoices-report-${today}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        }
        break;
      case 'profit':
        exportToSafeCsv(
          `hioppa-profit-statement-${today}.csv`,
          ['Metric', 'Value (LKR)', 'Completeness'],
          [
            ['Delivered Revenue (Recognized)', reportData.profitSummary.grossSales, 'Complete'],
            ['Active Order Pipeline', reportData.profitSummary.pipelineSales, 'Informational'],
            ['Refunds Deducted', reportData.profitSummary.refundedTotal, 'Complete'],
            ['Net Sales (ex-shipping & refunds)', reportData.profitSummary.netSales, 'Complete'],
            [
              'Verified COGS (Delivered)',
              reportData.profitSummary.cogsTotal ?? 'Unavailable (Missing Unit Cost)',
              reportData.profitSummary.cogsAvailable ? 'Complete' : 'Incomplete',
            ],
            [
              'Gross Profit',
              reportData.profitSummary.grossProfit ?? 'Pending COGS',
              reportData.profitSummary.cogsAvailable ? 'Complete' : 'Incomplete',
            ],
            ['Total Company Expenses', reportData.profitSummary.totalExpenses, 'Complete'],
            ['Paid Company Expenses', reportData.profitSummary.paidExpenses, 'Complete'],
            ['Unpaid / Outstanding Expenses', reportData.profitSummary.outstandingExpenses, 'Complete'],
            ['Operating Surplus / Deficit (Before COGS)', reportData.profitSummary.operatingSurplusDeficit, 'Cash View'],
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

  const visibleTabs = REPORT_TABS.filter((t) => {
    if (t.requiredModule === 'finance') return canViewFinance;
    if (t.requiredModule === 'expenses') return canViewExpenses;
    if (t.requiredModule === 'invoices') return canViewInvoices;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#1b5e20]" />
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                {canViewFinance ? 'Business Reports & CSV Exports' : 'Operational Reports & Exports'}
              </h2>
              <p className="text-xs text-[#4a554a]">
                {visibleTabs.length} live reports computed directly from shared Firestore records.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter rows..."
                className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-44"
              />
            </div>
            {canExport && (
              <button
                type="button"
                onClick={handleExportCurrentReport}
                className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export {visibleTabs.find((t) => t.key === activeTab)?.label} CSV</span>
              </button>
            )}
          </div>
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

        {/* Report Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setReportTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                activeTab === t.key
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
      {activeTab === 'sales' && canViewFinance && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
            <span className="font-bold text-[#171c18]">
              Sales Report ({reportData.activeOrders.length} online + {scopedWalkInSales.length} walk-in)
            </span>
            <span className="font-extrabold text-[#1b5e20] tabular-nums">
              COD: {currency} {reportData.byMethod.cod.toLocaleString()} &bull; Bank Transfer: {currency} {reportData.byMethod.bank_transfer.toLocaleString()} &bull; Walk-in POS: {currency} {scopedWalkInSales.reduce((s, w) => s + (w.finalPayableLkr || 0), 0).toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Sale / Order ID</th>
                  <th className="py-3 px-4 font-extrabold">Date</th>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Channel &amp; Method</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {[
                  ...scopedWalkInSales.map((w) => ({
                    id: w.saleId,
                    date: (w.saleDate || w.createdAt || '').slice(0, 10),
                    customer: w.customerName,
                    channel: 'walk_in_office',
                    method: w.paymentMethod,
                    status: w.paymentStatus,
                    total: w.finalPayableLkr,
                  })),
                  ...scopedOrders.map((o) => ({
                    id: o.orderId,
                    date: (o.createdAt || '').slice(0, 10),
                    customer: o.customerName,
                    channel: o.source || 'website',
                    method: o.paymentMethod,
                    status: o.orderStatus,
                    total: o.total,
                  })),
                ]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .filter(
                    (row) =>
                      !q ||
                      row.id.toLowerCase().includes(q) ||
                      row.customer.toLowerCase().includes(q) ||
                      row.channel.toLowerCase().includes(q)
                  )
                  .map((row) => (
                    <tr key={row.id}>
                      <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{row.id}</td>
                      <td className="py-3 px-4 text-[#4a554a]">{row.date}</td>
                      <td className="py-3 px-4">{row.customer}</td>
                      <td className="py-3 px-4 uppercase text-[10px]">
                        {row.channel.replace(/_/g, ' ')} &bull; {row.method.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 uppercase text-[10px] font-bold">
                        {row.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                        {currency} {row.total.toLocaleString()}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'revenue' && canViewFinance && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
            <span className="font-bold">Daily Revenue Breakdown</span>
            <span className="font-extrabold text-[#1b5e20] tabular-nums">
              Delivered Revenue: {currency} {reportData.profitSummary.grossSales.toLocaleString()} &bull; Pipeline: {currency}{' '}
              {reportData.profitSummary.pipelineSales.toLocaleString()}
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
                  <th className="py-3 px-4 font-extrabold text-right">Order Volume</th>
                  <th className="py-3 px-4 font-extrabold text-right">Delivered Rev</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.dailyRevenue.map((d) => (
                  <tr key={d.date}>
                    <td className="py-3 px-4 font-mono font-bold">{d.date}</td>
                    <td className="py-3 px-4 tabular-nums">{d.orders}</td>
                    <td className="py-3 px-4 tabular-nums">{currency} {d.discounts.toLocaleString()}</td>
                    <td className="py-3 px-4 tabular-nums">{currency} {d.shipping.toLocaleString()}</td>
                    <td className="py-3 px-4 text-right text-[#4a554a] font-bold tabular-nums">
                      {currency} {d.gross.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {d.deliveredRev.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(activeTab === 'orders-daily' || activeTab === 'orders-weekly' || activeTab === 'orders-monthly') && (
        <div className="space-y-4">
          {(() => {
            const rows =
              activeTab === 'orders-daily'
                ? reportData.dailyRevenue.map((d) => ({ period: d.date, ...d }))
                : activeTab === 'orders-weekly'
                ? reportData.weeklyOrders.map((w) => ({ period: `Wk ${w.weekStart}`, ...w }))
                : reportData.monthlyOrders.map((m) => ({ period: m.month, ...m }));
            const filtered = rows.filter((r) => !q || r.period.toLowerCase().includes(q));
            const maxOrders = Math.max(1, ...filtered.map((r) => r.orders));

            return (
              <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
                <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
                  <span className="font-bold text-[#171c18]">
                    {activeTab === 'orders-daily'
                      ? 'Daily Order Flow'
                      : activeTab === 'orders-weekly'
                      ? 'Weekly Order Flow'
                      : 'Monthly Order Flow'}
                  </span>
                  <span className="text-[#4a554a] font-semibold">
                    {scopedOrders.length} orders across {filtered.length} period(s)
                  </span>
                </div>

                {filtered.length > 0 && (
                  <div className="p-4 border-b border-[#e6ebe6] flex items-end gap-2 h-36 overflow-x-auto bg-[#f5f7f5]/50">
                    {filtered
                      .slice(0, 14)
                      .reverse()
                      .map((r) => (
                        <div key={r.period} className="flex-1 min-w-[44px] flex flex-col items-center gap-1">
                          <span className="text-[10px] font-bold text-[#1b5e20] tabular-nums">{r.orders}</span>
                          <div className="w-full max-w-[36px] h-16 bg-white border border-[#e6ebe6] rounded flex items-end overflow-hidden">
                            <div
                              style={{ height: `${Math.max(8, Math.round((r.orders / maxOrders) * 100))}%` }}
                              className="w-full bg-[#388e3c] rounded-t"
                            />
                          </div>
                          <span className="text-[10px] font-semibold text-[#4a554a] whitespace-nowrap">{r.period}</span>
                        </div>
                      ))}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                      <tr>
                        <th className="py-3 px-4 font-extrabold">Period</th>
                        <th className="py-3 px-4 font-extrabold">Total Orders</th>
                        <th className="py-3 px-4 font-extrabold">Delivered</th>
                        <th className="py-3 px-4 font-extrabold">Cancelled</th>
                        <th className="py-3 px-4 font-extrabold text-right">Order Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e6ebe6]">
                      {filtered.map((r) => (
                        <tr key={r.period}>
                          <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{r.period}</td>
                          <td className="py-3 px-4 font-bold tabular-nums">{r.orders}</td>
                          <td className="py-3 px-4 text-[#1b5e20] tabular-nums">{r.delivered}</td>
                          <td className="py-3 px-4 text-[#93000a] tabular-nums">{r.cancelled}</td>
                          <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                            {currency} {r.gross.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {activeTab === 'products' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold">Product Performance &amp; Best Sellers</span>
            <span className="text-[#4a554a]">{reportData.productPerformance.length} SKUs sold</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Rank</th>
                  <th className="py-3 px-4 font-extrabold">SKU</th>
                  <th className="py-3 px-4 font-extrabold">Product</th>
                  <th className="py-3 px-4 font-extrabold">Units Sold</th>
                  <th className="py-3 px-4 font-extrabold text-right">Sales Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.productPerformance
                  .filter(
                    (p) =>
                      !q ||
                      p.name.toLowerCase().includes(q) ||
                      p.sku.toLowerCase().includes(q)
                  )
                  .map((p, idx) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-bold text-[#717a6d]">#{idx + 1}</td>
                      <td className="py-3 px-4 font-mono text-[#1b5e20]">{p.sku}</td>
                      <td className="py-3 px-4 font-bold">{p.name}</td>
                      <td className="py-3 px-4 font-bold tabular-nums">{p.units}</td>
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

      {activeTab === 'inventory' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between gap-2 text-xs">
            <span className="font-bold">Current Warehouse Valuation &amp; Stock</span>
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
                  {isOwner && <th className="py-3 px-4 font-extrabold">Unit Cost</th>}
                  <th className="py-3 px-4 font-extrabold">Retail Value</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.inventoryRows
                  .filter(
                    (r) =>
                      !q ||
                      r.name.toLowerCase().includes(q) ||
                      r.sku.toLowerCase().includes(q)
                  )
                  .map((r) => (
                    <tr key={r.sku}>
                      <td className="py-3 px-4 font-mono text-[#1b5e20]">{r.sku}</td>
                      <td className="py-3 px-4 font-bold">{r.name}</td>
                      <td className="py-3 px-4 font-bold tabular-nums">{r.qty}</td>
                      {isOwner && (
                        <td className="py-3 px-4 tabular-nums">
                          {r.unitCost > 0 ? `${currency} ${r.unitCost.toLocaleString()}` : 'Not set'}
                        </td>
                      )}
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

      {activeTab === 'low-stock' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold text-[#171c18]">Low Stock &amp; Out-of-Stock Replenishment List</span>
            <span className="font-extrabold text-[#ba1a1a] tabular-nums">
              {reportData.lowStockRows.length} SKU(s) requiring attention
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">SKU</th>
                  <th className="py-3 px-4 font-extrabold">Product</th>
                  <th className="py-3 px-4 font-extrabold">Warehouse</th>
                  <th className="py-3 px-4 font-extrabold">On Hand</th>
                  <th className="py-3 px-4 font-extrabold">Reorder Level</th>
                  <th className="py-3 px-4 font-extrabold">Alert Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.lowStockRows
                  .filter(
                    (r) =>
                      !q ||
                      r.name.toLowerCase().includes(q) ||
                      r.sku.toLowerCase().includes(q)
                  )
                  .map((r) => (
                    <tr key={r.sku}>
                      <td className="py-3 px-4 font-mono text-[#1b5e20]">{r.sku}</td>
                      <td className="py-3 px-4 font-bold">{r.name}</td>
                      <td className="py-3 px-4 text-[#4a554a]">{r.warehouse}</td>
                      <td className="py-3 px-4 font-extrabold tabular-nums">{r.qty}</td>
                      <td className="py-3 px-4 tabular-nums">{r.reorder}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            r.status === 'out_of_stock'
                              ? 'bg-[#ffdad6]/70 text-[#93000a]'
                              : 'bg-[#e8f5e9] text-[#1b5e20]'
                          }`}
                        >
                          {r.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'purchases' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">PO Number</th>
                  <th className="py-3 px-4 font-extrabold">Supplier</th>
                  <th className="py-3 px-4 font-extrabold">Freight</th>
                  <th className="py-3 px-4 font-extrabold">ETA / Arrived</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">
                    {isOwner ? 'Total Landed' : 'Units Ordered'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {scopedPos
                  .filter(
                    (po) =>
                      !q ||
                      po.poNumber.toLowerCase().includes(q) ||
                      po.supplierName.toLowerCase().includes(q)
                  )
                  .map((po) => (
                    <tr key={po.id}>
                      <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{po.poNumber}</td>
                      <td className="py-3 px-4 font-bold">{po.supplierName}</td>
                      <td className="py-3 px-4 uppercase text-[10px]">{po.freightMethod.replace('_', ' ')}</td>
                      <td className="py-3 px-4 text-[11px] text-[#4a554a]">
                        {po.expectedArrivalDate || 'TBD'}
                        {po.actualArrivalDate ? ` (Arr: ${po.actualArrivalDate})` : ''}
                      </td>
                      <td className="py-3 px-4 uppercase text-[10px] font-bold">{po.status.replace('_', ' ')}</td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                        {isOwner
                          ? `${currency} ${po.totalLkr.toLocaleString()}`
                          : `${po.items.reduce((s, i) => s + (i.quantityOrdered || 0), 0)} units`}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'delivery' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {reportData.byOrderStatus.map((st) => (
              <div key={st.status} className="bg-white rounded-xl border border-[#e6ebe6] p-3 text-xs">
                <div className="text-[10px] font-bold uppercase text-[#4a554a]">
                  {st.status.replace(/_/g, ' ')}
                </div>
                <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">{st.count}</div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
            <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
              <span className="font-bold">Delivery Status &amp; Sri Lankan District Demand</span>
              <span className="text-[#4a554a]">{scopedReturns.length} return(s) in range</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">District</th>
                    <th className="py-3 px-4 font-extrabold">Total Orders</th>
                    <th className="py-3 px-4 font-extrabold">Delivered</th>
                    <th className="py-3 px-4 font-extrabold">Active Orders</th>
                    <th className="py-3 px-4 font-extrabold text-right">Order Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {reportData.districts
                    .filter((d) => !q || d.district.toLowerCase().includes(q))
                    .map((d) => (
                      <tr key={d.district}>
                        <td className="py-3 px-4 font-bold">{d.district}</td>
                        <td className="py-3 px-4 tabular-nums">{d.count}</td>
                        <td className="py-3 px-4 text-[#1b5e20] font-bold tabular-nums">{d.delivered}</td>
                        <td className="py-3 px-4 tabular-nums">{d.active}</td>
                        <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                          {currency} {d.total.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'customers' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between text-xs">
            <span className="font-bold">Customer Activity &amp; Repeat Order Report</span>
            <span className="text-[#4a554a]">{reportData.customerActivity.length} customers</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Location</th>
                  <th className="py-3 px-4 font-extrabold">Lifetime Orders</th>
                  <th className="py-3 px-4 font-extrabold">Orders in Window</th>
                  <th className="py-3 px-4 font-extrabold">Loyalty Tier</th>
                  <th className="py-3 px-4 font-extrabold text-right">Last Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.customerActivity
                  .filter(
                    (c) =>
                      !q ||
                      c.name.toLowerCase().includes(q) ||
                      c.phone.toLowerCase().includes(q) ||
                      c.district.toLowerCase().includes(q)
                  )
                  .map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4">
                        <div className="font-bold">{c.name}</div>
                        <div className="text-[11px] text-[#4a554a]">{c.phone}</div>
                      </td>
                      <td className="py-3 px-4 text-[#4a554a]">{c.city}, {c.district}</td>
                      <td className="py-3 px-4 font-bold tabular-nums">{c.totalOrders}</td>
                      <td className="py-3 px-4 font-bold text-[#1b5e20] tabular-nums">{c.ordersInWindow}</td>
                      <td className="py-3 px-4 uppercase text-[10px] font-bold">{c.loyaltyTier}</td>
                      <td className="py-3 px-4 text-right text-[11px] text-[#717a6d]">
                        {c.lastOrderAt ? c.lastOrderAt.slice(0, 10) : 'Recorded'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'suppliers' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Supplier</th>
                  <th className="py-3 px-4 font-extrabold">Country</th>
                  <th className="py-3 px-4 font-extrabold">Lead Time</th>
                  <th className="py-3 px-4 font-extrabold">PO Count</th>
                  <th className="py-3 px-4 font-extrabold">Open POs</th>
                  {isOwner && <th className="py-3 px-4 font-extrabold text-right">Purchase Total</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.supplierStats
                  .filter(
                    (s) =>
                      !q ||
                      s.companyName.toLowerCase().includes(q) ||
                      s.country.toLowerCase().includes(q)
                  )
                  .map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4 font-bold">{s.companyName}</td>
                      <td className="py-3 px-4">{s.country}</td>
                      <td className="py-3 px-4 tabular-nums">{s.leadTimeDays} days</td>
                      <td className="py-3 px-4 tabular-nums">{s.poCount}</td>
                      <td className="py-3 px-4 tabular-nums">{s.openPos}</td>
                      {isOwner && (
                        <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                          {currency} {s.totalSpend.toLocaleString()}
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'expenses' && canViewExpenses && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold">Expenses by Category</span>
              <span className="ml-3 text-[#4a554a] tabular-nums">
                Paid: <strong className="text-[#1b5e20]">{currency} {reportData.profitSummary.paidExpenses.toLocaleString()}</strong> · Unpaid:{' '}
                <strong className="text-[#ba1a1a]">{currency} {reportData.profitSummary.outstandingExpenses.toLocaleString()}</strong>
              </span>
            </div>
            <div className="flex items-center gap-4">
              <Link
                href={`${basePath}/expenses`}
                className="font-bold text-[#1b5e20] hover:underline"
              >
                Full Expense Reports &amp; PDF &rarr;
              </Link>
              <span className="font-extrabold text-[#ba1a1a] tabular-nums">
                Total: {currency} {reportData.profitSummary.totalExpenses.toLocaleString()}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Category</th>
                  <th className="py-3 px-4 font-extrabold">Entries</th>
                  <th className="py-3 px-4 font-extrabold text-right">Paid</th>
                  <th className="py-3 px-4 font-extrabold text-right">Outstanding</th>
                  <th className="py-3 px-4 font-extrabold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {reportData.expenseCategories.map((c) => (
                  <tr key={c.category}>
                    <td className="py-3 px-4 font-bold text-[#1b5e20]">{c.label}</td>
                    <td className="py-3 px-4 tabular-nums">{c.count}</td>
                    <td className="py-3 px-4 text-right font-bold text-[#1b5e20] tabular-nums">
                      {currency} {c.paid.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#8d6e00] tabular-nums">
                      {currency} {c.outstanding.toLocaleString()}
                    </td>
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

      {activeTab === 'profit' && canViewFinance && (
        <div className="bg-white rounded-2xl border border-[#a5d6a7] p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6ebe6] pb-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Profit &amp; Margin Statement (Strict Verified Accounting)
              </h3>
              <p className="text-xs text-[#4a554a]">
                Recognizes only delivered order revenue minus refunded returns, verified unit cost COGS, and logged company expenses.
              </p>
            </div>
            <div className="text-xs font-bold text-[#4a554a] tabular-nums">
              Active Pipeline: {currency} {reportData.profitSummary.pipelineSales.toLocaleString()} &middot; Refunds Deducted: {currency}{' '}
              {reportData.profitSummary.refundedTotal.toLocaleString()}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Delivered Revenue (Recognized)</div>
              <div className="text-xl font-extrabold text-[#171c18] tabular-nums mt-1">
                {currency} {reportData.profitSummary.grossSales.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Verified COGS (Delivered)</div>
              <div className="text-xl font-extrabold text-[#171c18] tabular-nums mt-1">
                {reportData.profitSummary.cogsTotal !== null
                  ? `${currency} ${reportData.profitSummary.cogsTotal.toLocaleString()}`
                  : 'Cost incomplete'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Company Expenses</div>
              <div className="text-xl font-extrabold text-[#ba1a1a] tabular-nums mt-1">
                {currency} {reportData.profitSummary.totalExpenses.toLocaleString()}
              </div>
              <div className="text-[10px] text-[#717a6d] mt-1 tabular-nums">
                Paid {currency} {reportData.profitSummary.paidExpenses.toLocaleString()} · Due {currency}{' '}
                {reportData.profitSummary.outstandingExpenses.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="font-bold text-[#4a554a]">Operating Surplus / Deficit</div>
              <div
                className={`text-xl font-extrabold tabular-nums mt-1 ${
                  reportData.profitSummary.operatingSurplusDeficit >= 0
                    ? 'text-[#1b5e20]'
                    : 'text-[#ba1a1a]'
                }`}
              >
                {reportData.profitSummary.operatingSurplusDeficit >= 0 ? '+' : ''}
                {currency} {reportData.profitSummary.operatingSurplusDeficit.toLocaleString()}
              </div>
              <div className="text-[10px] text-[#717a6d] mt-1">Before COGS</div>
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

      {activeTab === 'invoices' && canViewInvoices && invoiceReportSummary && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-extrabold text-[#171c18]">
                Invoices &amp; Receivables Summary
              </span>
              <span className="text-[#4a554a] tabular-nums">
                Active: <strong>{invoiceReportSummary.summary.activeInvoicesCount}</strong> · Paid:{' '}
                <strong className="text-[#1b5e20]">
                  {currency} {invoiceReportSummary.summary.totalAmountCollectedLkr.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>{' '}
                · Due:{' '}
                <strong className="text-[#ba1a1a]">
                  {currency} {invoiceReportSummary.summary.totalOutstandingBalanceLkr.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </span>
            </div>
            <Link
              href={`${basePath}/invoices?tab=reports`}
              className="font-bold text-[#1b5e20] hover:underline"
            >
              Full Invoice Reports (Excel / PDF) &rarr;
            </Link>
          </div>
          <div className="overflow-x-auto">
            {(() => {
              const spec = formatInvoiceReportTableSpec({
                reportType: 'invoice_summary',
                reports: invoiceReportSummary,
                currency,
              });
              return (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      {spec.headers.map((h, i) => (
                        <th
                          key={h}
                          className={`py-3 px-4 font-extrabold ${
                            spec.numericColIndices.includes(i) ? 'text-right' : ''
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {spec.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={spec.headers.length}
                          className="py-10 text-center text-[#4a554a]"
                        >
                          No invoices match this date range or search filter.
                        </td>
                      </tr>
                    ) : (
                      spec.rows.map((row, idx) => (
                        <tr key={`${row[0]}-${idx}`} className="hover:bg-[#f5f7f5]/60">
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`py-2.5 px-4 tabular-nums ${
                                spec.numericColIndices.includes(ci) ? 'text-right font-bold' : ''
                              }`}
                            >
                              {typeof cell === 'number' && spec.headers[ci]?.includes(currency)
                                ? cell.toLocaleString('en-LK', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                : String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function resolveNotificationHref(linkHref: string | undefined, basePath: string): string {
  if (!linkHref || !linkHref.startsWith('/')) {
    return `${basePath}/notifications`;
  }
  if (linkHref.startsWith('/owner/')) {
    return `${basePath}${linkHref.slice('/owner'.length)}`;
  }
  if (linkHref.startsWith('/director/')) {
    return `${basePath}${linkHref.slice('/director'.length)}`;
  }
  return `${basePath}${linkHref}`;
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
  const router = useRouter();
  const { role, hasPermission } = useAdminAuth();
  const { products } = useCms();
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const basePath = role === 'owner' ? '/owner' : '/director';
  const canViewFinance = role === 'owner' || hasPermission('finance', 'view');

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
        href: canViewFinance ? `${basePath}/expenses` : `${basePath}/orders`,
      },
      {
        id: 'live-pending-returns',
        label: 'Pending Return Requests',
        count: pendingReturns.length,
        detail: 'Awaiting manager decision',
        href: `${basePath}/returns`,
      },
    ];
  }, [basePath, canViewFinance, inventory, orders, payments, products, purchaseOrders, returnsList]);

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
                if (n.linkHref) {
                  router.push(resolveNotificationHref(n.linkHref, basePath));
                }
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
