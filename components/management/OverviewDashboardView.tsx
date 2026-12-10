'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  Calendar,
  CreditCard,
  DollarSign,
  Info,
  Package,
  Plus,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Store,
  TrendingUp,
  UserPlus,
  Users,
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
  AuditLogRecord,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  OrderRecord,
  PurchaseOrder,
  ReturnRecord,
  StockMovement,
  WalkInSaleRecord,
  WorkspaceRole,
} from '@/lib/types';

function createInitialRange(): DateRangeValue {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    preset: 'last_30_days',
    startDate: formatIsoDate(start),
    endDate: formatIsoDate(now),
  };
}

function getBucketKey(dateIso: string, granularity: 'daily' | 'weekly' | 'monthly'): string {
  if (granularity === 'monthly') return dateIso.slice(0, 7);
  if (granularity === 'weekly') {
    const d = new Date(`${dateIso.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateIso.slice(0, 10);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    return formatIsoDate(monday);
  }
  return dateIso.slice(0, 10);
}

function formatBucketLabel(key: string, granularity: 'daily' | 'weekly' | 'monthly'): string {
  if (granularity === 'monthly') {
    const d = new Date(`${key}-01T00:00:00`);
    return Number.isNaN(d.getTime())
      ? key
      : d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }
  const d = new Date(`${key}T00:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  const formatted = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return granularity === 'weekly' ? `Wk ${formatted}` : formatted;
}

export function OverviewDashboardView({
  workspaceType,
  orders,
  walkInSales = [],
  inventory,
  movements = [],
  customers,
  returnsList,
  expenses,
  purchaseOrders = [],
  auditLogs,
}: {
  workspaceType: WorkspaceRole;
  orders: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  inventory: InventoryItem[];
  movements?: StockMovement[];
  customers: CustomerRecord[];
  returnsList: ReturnRecord[];
  expenses: ExpenseRecord[];
  purchaseOrders?: PurchaseOrder[];
  auditLogs: AuditLogRecord[];
}) {
  const { user, directorProfile, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();

  const [dateRange, setDateRange] = useState<DateRangeValue>(createInitialRange);
  const [chartGranularity, setChartGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const basePath = workspaceType === 'owner' ? '/owner' : '/director';
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const dateBounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const filteredOrders = useMemo(
    () => orders.filter((o) => isDateInRange(o.createdAt, dateBounds)),
    [dateBounds, orders]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isDateInRange(e.expenseDate || e.createdAt, dateBounds)),
    [dateBounds, expenses]
  );

  const filteredReturns = useMemo(
    () => returnsList.filter((r) => isDateInRange(r.updatedAt || r.createdAt, dateBounds)),
    [dateBounds, returnsList]
  );

  const isOwner = workspaceType === 'owner';
  const canViewWalkIn = isOwner || hasPermission('walkInSales', 'view');
  const canViewFinance = isOwner || hasPermission('finance', 'view');
  const canViewExpenses = isOwner || hasPermission('expenses', 'view');
  const canViewAuditLogs = isOwner || hasPermission('auditLogs', 'view');

  const activeWalkInSalesAll = useMemo(
    () => (canViewWalkIn || canViewFinance ? walkInSales.filter((w) => w.saleStatus !== 'voided') : []),
    [canViewFinance, canViewWalkIn, walkInSales]
  );
  const filteredWalkInSales = useMemo(
    () =>
      activeWalkInSalesAll.filter((w) =>
        isDateInRange(w.saleDate || w.createdAt, dateBounds)
      ),
    [activeWalkInSalesAll, dateBounds]
  );

  const metrics = useMemo(() => {
    const now = new Date();
    const todayIso = formatIsoDate(now);
    const monthPrefix = todayIso.slice(0, 7);

    const allValidOrders = orders.filter((o) => o.orderStatus !== 'cancelled');
    const ordersToday = allValidOrders.filter((o) => (o.createdAt || '').startsWith(todayIso));
    const ordersThisMonth = allValidOrders.filter((o) => (o.createdAt || '').startsWith(monthPrefix));

    const validFiltered = filteredOrders.filter((o) => o.orderStatus !== 'cancelled');
    const deliveredFiltered = filteredOrders.filter((o) => o.orderStatus === 'delivered');
    const totalRevenue = deliveredFiltered.reduce((s, o) => s + (o.total || 0), 0);
    const pendingOrders = filteredOrders.filter(
      (o) =>
        o.orderStatus === 'pending' ||
        o.orderStatus === 'confirmed' ||
        o.orderStatus === 'processing' ||
        o.orderStatus === 'ready_for_dispatch'
    ).length;
    const completedOrders = deliveredFiltered.length;

    const invMap = new Map(inventory.map((i) => [i.productId || i.id, i]));
    const lowStockList: { id: string; name: string; sku: string; qty: number }[] = [];
    let totalStockUnits = 0;
    let outOfStockCount = 0;
    let lowStockCount = 0;

    for (const p of products) {
      const inv = invMap.get(p.id);
      const qty = Math.max(0, inv ? inv.currentStock : p.stockQuantity || 0);
      const reorder = inv ? inv.reorderLevel : 10;
      totalStockUnits += qty;
      if (qty <= 0) {
        outOfStockCount += 1;
        lowStockList.push({ id: p.id, name: p.name, sku: inv?.sku || p.sku, qty });
      } else if (qty <= reorder || p.availabilityStatus === 'low_stock') {
        lowStockCount += 1;
        lowStockList.push({ id: p.id, name: p.name, sku: inv?.sku || p.sku, qty });
      }
    }

    const financial = computeFinancialProfitSummary({
      orders: filteredOrders,
      walkInSales: filteredWalkInSales,
      expenses: filteredExpenses,
      inventory,
      purchaseOrders,
      products,
      returnsList: filteredReturns,
    });

    // Time-series velocity from live DB orders (+ Walk-in POS for Owner channel comparison)
    const bucketMap = new Map<
      string,
      { revenue: number; count: number; onlineRev: number; walkInRev: number; walkInCount: number }
    >();
    for (const o of validFiltered) {
      const iso = (o.createdAt || '').slice(0, 10);
      if (!iso) continue;
      const key = getBucketKey(iso, chartGranularity);
      const prev = bucketMap.get(key) || {
        revenue: 0,
        count: 0,
        onlineRev: 0,
        walkInRev: 0,
        walkInCount: 0,
      };
      prev.revenue += o.total || 0;
      prev.onlineRev += o.total || 0;
      prev.count += 1;
      bucketMap.set(key, prev);
    }
    for (const w of filteredWalkInSales) {
      const iso = (w.saleDate || w.createdAt || '').slice(0, 10);
      if (!iso) continue;
      const key = getBucketKey(iso, chartGranularity);
      const prev = bucketMap.get(key) || {
        revenue: 0,
        count: 0,
        onlineRev: 0,
        walkInRev: 0,
        walkInCount: 0,
      };
      prev.walkInRev += w.finalPayableLkr || 0;
      prev.walkInCount += 1;
      bucketMap.set(key, prev);
    }
    const series = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([key, stats]) => ({
        key,
        label: formatBucketLabel(key, chartGranularity),
        revenue: stats.revenue,
        count: stats.count,
        onlineRev: stats.onlineRev,
        walkInRev: stats.walkInRev,
        walkInCount: stats.walkInCount,
      }));

    // Lookup products for brand & category attribution
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const prodSales = new Map<string, { name: string; units: number; revenue: number }>();
    const catSales = new Map<string, { label: string; revenue: number; units: number }>();
    const brandSales = new Map<string, { label: string; revenue: number; units: number }>();
    const payMethods = { cod: { count: 0, revenue: 0 }, bank_transfer: { count: 0, revenue: 0 } };

    for (const o of validFiltered) {
      if (o.paymentMethod === 'bank_transfer') {
        payMethods.bank_transfer.count += 1;
        payMethods.bank_transfer.revenue += o.total || 0;
      } else {
        payMethods.cod.count += 1;
        payMethods.cod.revenue += o.total || 0;
      }

      for (const line of o.items || []) {
        const prod = prodMap.get(line.productId);
        const qty = Math.max(1, line.quantity || 1);
        const lineRev = line.lineTotal || 0;

        const pEntry = prodSales.get(line.productId) || {
          name: prod?.name || line.productName,
          units: 0,
          revenue: 0,
        };
        pEntry.units += qty;
        pEntry.revenue += lineRev;
        prodSales.set(line.productId, pEntry);

        const catLabel = prod?.mainCategoryLabel || prod?.mainCategory || 'Korean Catalog';
        const cEntry = catSales.get(catLabel) || { label: catLabel, revenue: 0, units: 0 };
        cEntry.revenue += lineRev;
        cEntry.units += qty;
        catSales.set(catLabel, cEntry);

        const brandLabel = prod?.brand || 'HI OPPA Partner';
        const bEntry = brandSales.get(brandLabel) || { label: brandLabel, revenue: 0, units: 0 };
        bEntry.revenue += lineRev;
        bEntry.units += qty;
        brandSales.set(brandLabel, bEntry);
      }
    }

    const statusCounts: Record<string, number> = {
      pending: 0,
      confirmed: 0,
      processing: 0,
      ready_for_dispatch: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const o of filteredOrders) {
      statusCounts[o.orderStatus] = (statusCounts[o.orderStatus] || 0) + 1;
    }

    const attentionOrdersCount = (statusCounts.pending || 0) + (statusCounts.confirmed || 0);
    const availableProductsCount = Math.max(0, products.length - outOfStockCount);
    const recentCustomers = [...customers]
      .sort((a, b) => (b.lastOrderAt || b.updatedAt || '').localeCompare(a.lastOrderAt || a.updatedAt || ''))
      .slice(0, 4);

    const walkInTodayList = activeWalkInSalesAll.filter((w) =>
      (w.saleDate || w.createdAt || '').startsWith(todayIso)
    );
    const walkInMonthList = activeWalkInSalesAll.filter((w) =>
      (w.saleDate || w.createdAt || '').startsWith(monthPrefix)
    );
    const walkInCustomerIds = new Set<string>();
    for (const c of customers) {
      if (
        (c.walkInOrders || 0) > 0 ||
        c.customerSource === 'walk_in' ||
        c.customerSource === 'omnichannel'
      ) {
        walkInCustomerIds.add(c.id);
      }
    }
    for (const w of activeWalkInSalesAll) {
      if (w.customerType === 'registered' && w.customerId) {
        walkInCustomerIds.add(w.customerId);
      }
    }

    const onlineActiveRevenue = validFiltered.reduce((s, o) => s + (o.total || 0), 0);
    const walkInFilteredRevenue = filteredWalkInSales.reduce(
      (s, w) => s + (w.finalPayableLkr || 0),
      0
    );
    const walkInFilteredCollected = filteredWalkInSales.reduce(
      (s, w) => s + (w.amountPaidLkr || 0),
      0
    );
    const walkInFilteredOutstanding = filteredWalkInSales.reduce(
      (s, w) => s + (w.outstandingBalanceLkr || 0),
      0
    );

    return {
      totalRevenue,
      totalOrders: filteredOrders.length,
      ordersTodayCount: ordersToday.length,
      salesToday: ordersToday.reduce((s, o) => s + (o.total || 0), 0),
      salesThisMonth: ordersThisMonth.reduce((s, o) => s + (o.total || 0), 0),
      pendingOrders,
      completedOrders,
      attentionOrdersCount,
      totalProducts: products.length,
      availableProductsCount,
      totalStockUnits,
      lowStockCount,
      outOfStockCount,
      recentStockUpdatesCount: movements.length,
      lowStockList: lowStockList.sort((a, b) => a.qty - b.qty),
      financial,
      series,
      topProducts: Array.from(prodSales.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
      byCategory: Array.from(catSales.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
      byBrand: Array.from(brandSales.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
      payMethods,
      statusCounts,
      pendingReturns: returnsList.filter((r) => r.status === 'requested').length,
      pendingPurchases: purchaseOrders.filter((p) => p.status === 'draft' || p.status === 'ordered' || p.status === 'partially_received').length,
      recentCustomers,
      onlineActiveCount: validFiltered.length,
      onlineActiveRevenue,
      walkInCount: filteredWalkInSales.length,
      walkInRevenue: walkInFilteredRevenue,
      walkInCollected: walkInFilteredCollected,
      walkInOutstanding: walkInFilteredOutstanding,
      walkInCustomersCount: walkInCustomerIds.size,
      walkInGuestCount: activeWalkInSalesAll.filter((w) => w.customerType === 'guest').length,
      walkInTodayCount: walkInTodayList.length,
      walkInTodayRevenue: walkInTodayList.reduce((s, w) => s + (w.finalPayableLkr || 0), 0),
      walkInMonthCount: walkInMonthList.length,
      walkInMonthRevenue: walkInMonthList.reduce((s, w) => s + (w.finalPayableLkr || 0), 0),
      combinedChannelRevenue: onlineActiveRevenue + walkInFilteredRevenue,
    };
  }, [
    activeWalkInSalesAll,
    chartGranularity,
    customers,
    filteredExpenses,
    filteredOrders,
    filteredReturns,
    filteredWalkInSales,
    inventory,
    movements.length,
    orders,
    products,
    purchaseOrders,
    returnsList,
  ]);

  const maxSeriesRevenue = Math.max(1, ...metrics.series.map((d) => d.revenue));
  const maxChannelSeriesRevenue = Math.max(
    1,
    ...metrics.series.map((d) => Math.max(d.onlineRev, d.walkInRev))
  );
  const maxCatRevenue = Math.max(1, ...metrics.byCategory.map((c) => c.revenue));
  const maxBrandRevenue = Math.max(1, ...metrics.byBrand.map((b) => b.revenue));
  const totalPayRevenue = Math.max(
    1,
    metrics.payMethods.cod.revenue + metrics.payMethods.bank_transfer.revenue
  );

  const presetButtons: { key: DateFilterPreset; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'last_7_days', label: 'Last 7 Days' },
    { key: 'last_30_days', label: 'Last 30 Days' },
    { key: 'this_month', label: 'This Month' },
    { key: 'last_month', label: 'Last Month' },
    { key: 'all', label: 'All Time' },
    { key: 'custom', label: 'Custom Range' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Executive Header */}
      <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#388e3c] flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>
              {workspaceType === 'owner'
                ? 'HI OPPA Executive Command Center'
                : 'Director Operations Overview'}
            </span>
            <span>&middot;</span>
            <span className="font-mono text-[#4a554a] lowercase">{user?.email}</span>
          </div>
          <h2 className="text-2xl font-extrabold text-[#171c18] tracking-tight">
            {workspaceType === 'owner'
              ? 'Business Performance & Live Operations'
              : `Welcome, ${directorProfile?.displayName || 'HI OPPA Director'}`}
          </h2>
          <p className="text-xs text-[#4a554a] max-w-2xl">
            Every metric and chart reflects verified Firestore records across orders, warehouse inventory,
            purchase orders, and storefront catalog without synthetic placeholders.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          {hasPermission('orders', 'create') && (
            <Link
              href={`${basePath}/orders`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Manage Orders</span>
            </Link>
          )}
          {hasPermission('inventory', 'edit') && (
            <Link
              href={`${basePath}/inventory`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
            >
              <Boxes className="w-4 h-4" />
              <span>Adjust Stock</span>
            </Link>
          )}
          {workspaceType === 'owner' && (
            <Link
              href="/owner/users"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 text-[#388e3c]" />
              <span>Directors</span>
            </Link>
          )}
        </div>
      </section>

      {/* Date Filter Bar */}
      <section className="bg-white rounded-2xl border border-[#e6ebe6] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] mr-2">
            <Calendar className="w-3.5 h-3.5" />
            <span>Reporting Window:</span>
          </span>
          {presetButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => setDateRange((prev) => ({ ...prev, preset: btn.key }))}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                dateRange.preset === btn.key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9] hover:text-[#1b5e20]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {dateRange.preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="font-bold text-[#4a554a]">From</label>
            <input
              type="date"
              value={dateRange.startDate}
              onChange={(e) => setDateRange((p) => ({ ...p, startDate: e.target.value }))}
              className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-xs"
            />
            <label className="font-bold text-[#4a554a]">To</label>
            <input
              type="date"
              value={dateRange.endDate}
              onChange={(e) => setDateRange((p) => ({ ...p, endDate: e.target.value }))}
              className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-xs"
            />
          </div>
        )}
      </section>

      {/* Group 1: Business Performance */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Business Performance
          </h3>
          <span className="text-[11px] text-[#4a554a] font-semibold">
            {dateBounds.startIso || dateBounds.endIso
              ? `${dateBounds.startIso || 'Start'} to ${dateBounds.endIso || 'Today'}`
              : 'All Recorded Dates'}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#4a554a]">
              <span>Delivered Revenue</span>
              <ShoppingBag className="w-3.5 h-3.5 text-[#1b5e20]" />
            </div>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {currency} {metrics.totalRevenue.toLocaleString()}
            </div>
            <p className="text-[10px] text-[#717a6d]">
              Pipeline: {currency} {metrics.financial.pipelineSales.toLocaleString()} ({metrics.financial.pipelineCount})
            </p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Total Orders</span>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {metrics.totalOrders}
            </div>
            <p className="text-[10px] text-[#717a6d]">In selected range</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Orders Today</span>
            <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
              {metrics.ordersTodayCount}
            </div>
            <p className="text-[10px] text-[#717a6d]">Live today count</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Sales Today</span>
            <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
              {currency} {metrics.salesToday.toLocaleString()}
            </div>
            <p className="text-[10px] text-[#717a6d]">Today&apos;s active order volume</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Sales This Month</span>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {currency} {metrics.salesThisMonth.toLocaleString()}
            </div>
            <p className="text-[10px] text-[#717a6d]">Month active order volume</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Pending Orders</span>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {metrics.pendingOrders}
            </div>
            <p className="text-[10px] text-[#717a6d]">Awaiting shipment</p>
          </div>

          <div className="bg-white rounded-xl border border-[#a5d6a7] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#1b5e20] block">Completed Orders</span>
            <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
              {metrics.completedOrders}
            </div>
            <p className="text-[10px] text-[#4a554a]">Delivered orders</p>
          </div>
        </div>
      </section>

      {/* Order Status Breakdown (8 Clickable Metrics) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Order Status Breakdown
          </h3>
          <Link
            href={`${basePath}/orders`}
            className="text-[11px] font-bold text-[#388e3c] hover:underline flex items-center gap-1"
          >
            <span>Open Orders Queue</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          {[
            { label: 'Total Orders', count: metrics.totalOrders, href: `${basePath}/orders`, accent: 'border-[#a5d6a7] text-[#171c18]' },
            { label: 'Pending / New', count: metrics.statusCounts.pending || 0, href: `${basePath}/orders?status=pending`, accent: 'border-[#e6ebe6] text-[#1b5e20]' },
            { label: 'Confirmed', count: metrics.statusCounts.confirmed || 0, href: `${basePath}/orders?status=confirmed`, accent: 'border-[#e6ebe6] text-[#1b5e20]' },
            { label: 'Processing', count: metrics.statusCounts.processing || 0, href: `${basePath}/orders?status=processing`, accent: 'border-[#e6ebe6] text-[#171c18]' },
            { label: 'Ready Dispatch', count: metrics.statusCounts.ready_for_dispatch || 0, href: `${basePath}/orders?status=ready_for_dispatch`, accent: 'border-[#e6ebe6] text-[#171c18]' },
            { label: 'Shipped', count: metrics.statusCounts.shipped || 0, href: `${basePath}/orders?status=shipped`, accent: 'border-[#e6ebe6] text-[#1b5e20]' },
            { label: 'Delivered', count: metrics.statusCounts.delivered || 0, href: `${basePath}/orders?status=delivered`, accent: 'border-[#81c784] text-[#1b5e20]' },
            { label: 'Cancelled', count: metrics.statusCounts.cancelled || 0, href: `${basePath}/orders?status=cancelled`, accent: 'border-[#e6ebe6] text-[#93000a]' },
          ].map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className={`bg-white rounded-xl border ${card.accent} hover:border-[#1b5e20] p-3.5 transition-colors space-y-1`}
            >
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#4a554a] block truncate">
                {card.label}
              </span>
              <div className="text-xl font-extrabold tabular-nums">{card.count}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Group 2: Product & Inventory Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Product &amp; Inventory Overview
          </h3>
          <span className="text-[11px] text-[#4a554a] font-semibold">
            {customers.length} customers &middot; {metrics.pendingPurchases} open purchase orders &middot; {metrics.pendingReturns} open returns
          </span>
        </div>

        <div
          className={`grid grid-cols-2 sm:grid-cols-3 ${
            workspaceType === 'owner' ? 'lg:grid-cols-5' : 'lg:grid-cols-6'
          } gap-3`}
        >
          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#4a554a]">
              <span>Total Products</span>
              <Package className="w-3.5 h-3.5 text-[#1b5e20]" />
            </div>
            <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
              {metrics.totalProducts}
            </div>
            <p className="text-[10px] text-[#717a6d]">Shared storefront SKUs</p>
          </div>

          {workspaceType !== 'owner' && (
            <div className="bg-white rounded-xl border border-[#a5d6a7] p-4 space-y-1">
              <span className="text-[11px] font-bold text-[#1b5e20] block">Available Products</span>
              <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                {metrics.availableProductsCount}
              </div>
              <p className="text-[10px] text-[#4a554a]">Ready for dispatch</p>
            </div>
          )}

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Total Stock Units</span>
            <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
              {metrics.totalStockUnits.toLocaleString()}
            </div>
            <p className="text-[10px] text-[#717a6d]">Warehouse on-hand units</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Low Stock Products</span>
            <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
              {metrics.lowStockCount}
            </div>
            <p className="text-[10px] text-[#717a6d]">At or below reorder level</p>
          </div>

          <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
            <span className="text-[11px] font-bold text-[#4a554a] block">Out-of-Stock Products</span>
            <div
              className={`text-xl font-extrabold tabular-nums ${
                metrics.outOfStockCount > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
              }`}
            >
              {metrics.outOfStockCount}
            </div>
            <p className="text-[10px] text-[#717a6d]">Requires PO replenishment</p>
          </div>

          {workspaceType === 'owner' || canViewFinance ? (
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1 col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-[#4a554a] block">Total Inventory Value</span>
              <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                {currency} {metrics.financial.inventoryRetailValue.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">
                {metrics.financial.inventoryCostComplete && metrics.financial.inventoryCostValue !== null
                  ? `Cost basis: ${currency} ${metrics.financial.inventoryCostValue.toLocaleString()}`
                  : 'Retail valuation (cost basis partial)'}
              </p>
            </div>
          ) : (
            <Link
              href="/director/inventory"
              className="bg-white rounded-xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 space-y-1 transition-colors"
            >
              <span className="text-[11px] font-bold text-[#4a554a] block">Recent Stock Updates</span>
              <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                {metrics.recentStockUpdatesCount}
              </div>
              <p className="text-[10px] text-[#717a6d]">
                {movements[0]?.createdAt
                  ? `Last: ${new Date(movements[0].createdAt).toLocaleDateString()}`
                  : 'Warehouse movements logged'}
              </p>
            </Link>
          )}
        </div>
      </section>

      {/* Business Operations Snapshot */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Business Operations Center
          </h3>
          {workspaceType !== 'owner' && (
            <Link
              href="/director/activity"
              className="text-[11px] font-bold text-[#388e3c] hover:underline flex items-center gap-1"
            >
              <span>My Activity History</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <Link
              href={`${basePath}/orders`}
              className="bg-white rounded-xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 flex items-center justify-between transition-colors"
            >
              <div>
                <span className="text-[11px] font-bold text-[#4a554a] block">Today&apos;s Orders</span>
                <span className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                  {metrics.ordersTodayCount}
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#388e3c]">Dispatch Queue &rarr;</span>
            </Link>
            <Link
              href={`${basePath}/orders?status=pending`}
              className="bg-white rounded-xl border border-[#a5d6a7] hover:border-[#1b5e20] p-4 flex items-center justify-between transition-colors"
            >
              <div>
                <span className="text-[11px] font-bold text-[#1b5e20] block">Orders Requiring Attention</span>
                <span className="text-xl font-extrabold text-[#171c18] tabular-nums">
                  {metrics.attentionOrdersCount}
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#1b5e20]">Review Now &rarr;</span>
            </Link>
            <Link
              href={`${basePath}/purchase-orders`}
              className="bg-white rounded-xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 flex items-center justify-between transition-colors"
            >
              <div>
                <span className="text-[11px] font-bold text-[#4a554a] block">Pending Purchases</span>
                <span className="text-xl font-extrabold text-[#171c18] tabular-nums">
                  {metrics.pendingPurchases}
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#388e3c]">Inbound POs &rarr;</span>
            </Link>
          </div>

          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#e6ebe6] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#e6ebe6] pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                Recent Customer Activity
              </span>
              <Link href={`${basePath}/customers`} className="text-[11px] font-bold text-[#388e3c] hover:underline">
                Directory
              </Link>
            </div>
            {metrics.recentCustomers.length === 0 ? (
              <p className="text-xs text-[#4a554a] py-4 text-center">No customer activity recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {metrics.recentCustomers.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#171c18] truncate">{c.name}</div>
                      <div className="text-[10px] text-[#4a554a] truncate">{c.city}, {c.district}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase shrink-0">
                      {c.totalOrders} ord
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#e6ebe6] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#e6ebe6] pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                Recent Operational Activities
              </span>
              <Link
                href={canViewAuditLogs ? `${basePath}/audit-logs` : '/director/activity'}
                className="text-[11px] font-bold text-[#388e3c] hover:underline"
              >
                Full Log
              </Link>
            </div>
            {auditLogs.length === 0 && movements.length === 0 ? (
              <p className="text-xs text-[#4a554a] py-4 text-center">No operational actions recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {(auditLogs.length > 0
                  ? auditLogs.slice(0, 4).map((a) => ({
                      id: a.id,
                      label: `${a.module} • ${a.action}`,
                      summary: a.summary,
                    }))
                  : movements.slice(0, 4).map((m) => ({
                      id: m.id,
                      label: `inventory • ${m.movementType.replace(/_/g, ' ')}`,
                      summary: `${m.productName} (${m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta})`,
                    }))
                ).map((item) => (
                  <div key={item.id} className="p-2.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs">
                    <div className="text-[10px] font-extrabold uppercase text-[#1b5e20]">{item.label}</div>
                    <div className="text-[#171c18] truncate font-medium">{item.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Group 3: Financial Overview */}
      {(canViewFinance || canViewExpenses) && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Financial Overview
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              {canViewExpenses && (
                <Link
                  href={`${basePath}/expenses`}
                  className="text-[11px] font-bold text-[#1b5e20] hover:underline flex items-center gap-1"
                >
                  <Receipt className="w-3 h-3" />
                  <span>Expense Management</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
              {canViewFinance && (
                <Link
                  href={`${basePath}/finance`}
                  className="text-[11px] font-bold text-[#388e3c] hover:underline flex items-center gap-1"
                >
                  <span>Open Finance &amp; Ledger</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#4a554a]">
                <span>Total Expenses</span>
                <DollarSign className="w-3.5 h-3.5 text-[#ba1a1a]" />
              </div>
              <div className="text-xl font-extrabold text-[#ba1a1a] tabular-nums">
                {currency} {metrics.financial.totalExpenses.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">
                {filteredExpenses.length} entries · Paid {currency}{' '}
                {metrics.financial.paidExpenses.toLocaleString()}
                {metrics.financial.outstandingExpenses > 0
                  ? ` · Unpaid ${currency} ${metrics.financial.outstandingExpenses.toLocaleString()}`
                  : ''}
              </p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[11px] font-bold text-[#4a554a] block">Cost of Goods Sold (COGS)</span>
              {metrics.financial.cogsAvailable && metrics.financial.cogsTotal !== null ? (
                <>
                  <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
                    {currency} {metrics.financial.cogsTotal.toLocaleString()}
                  </div>
                  <p className="text-[10px] text-[#388e3c]">
                    Verified across {metrics.financial.deliveredCount} delivered order(s)
                  </p>
                </>
              ) : (
                <>
                  <div className="text-sm font-extrabold text-[#4a554a] pt-1">
                    Unit Cost Incomplete
                  </div>
                  <p className="text-[10px] text-[#717a6d]">
                    {metrics.financial.cogsMissingSkus.length} SKU(s) missing unit cost in Inventory/POs
                  </p>
                </>
              )}
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[11px] font-bold text-[#4a554a] block">Gross Profit</span>
              {metrics.financial.grossProfit !== null ? (
                <>
                  <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                    {currency} {metrics.financial.grossProfit.toLocaleString()}
                  </div>
                  <p className="text-[10px] text-[#717a6d]">
                    Delivered revenue &minus; refunds &minus; COGS
                  </p>
                </>
              ) : (
                <>
                  <div className="text-sm font-extrabold text-[#4a554a] pt-1">
                    Requires Complete COGS
                  </div>
                  <p className="text-[10px] text-[#717a6d]">
                    Add unit costs in Inventory to unlock exact Gross Profit
                  </p>
                </>
              )}
            </div>

            <div className="bg-white rounded-xl border border-[#a5d6a7] p-4 space-y-1">
              <span className="text-[11px] font-bold text-[#1b5e20] block">Net Profit</span>
              {metrics.financial.netProfit !== null ? (
                <>
                  <div
                    className={`text-xl font-extrabold tabular-nums ${
                      metrics.financial.netProfit >= 0 ? 'text-[#1b5e20]' : 'text-[#ba1a1a]'
                    }`}
                  >
                    {currency} {metrics.financial.netProfit.toLocaleString()}
                  </div>
                  <p className="text-[10px] text-[#4a554a]">Gross Profit minus Expenses</p>
                </>
              ) : (
                <>
                  <div className="text-sm font-extrabold text-[#4a554a] pt-1">
                    Pending Unit Cost Data
                  </div>
                  <p className="text-[10px] text-[#717a6d] flex items-center gap-1">
                    <Info className="w-3 h-3 shrink-0" />
                    <span>Zero-fabrication rule active</span>
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Revenue vs Expenses & Operating Surplus/Deficit Comparison */}
          {(() => {
            const rev = Math.max(0, metrics.financial.grossSales - metrics.financial.refundedTotal);
            const exp = metrics.financial.totalExpenses;
            const scaleMax = Math.max(1, rev, exp);
            const revPct = Math.round((rev / scaleMax) * 100);
            const expPct = Math.round((exp / scaleMax) * 100);
            const paidPct = exp > 0 ? Math.round((metrics.financial.paidExpenses / exp) * 100) : 0;
            return (
              <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-5 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#4a554a]">
                    Operating Surplus / Deficit (Cash View)
                  </div>
                  <div
                    className={`text-lg font-extrabold tabular-nums ${
                      metrics.financial.operatingSurplusDeficit >= 0
                        ? 'text-[#1b5e20]'
                        : 'text-[#ba1a1a]'
                    }`}
                  >
                    {metrics.financial.operatingSurplusDeficit >= 0 ? '+' : ''}
                    {currency} {metrics.financial.operatingSurplusDeficit.toLocaleString()}
                  </div>
                  <p className="text-[10px] text-[#717a6d]">
                    Recognized revenue minus refunds minus total company expenses (excludes COGS). Paid expenses: {paidPct}% settled.
                  </p>
                </div>
                <div className="lg:col-span-7 space-y-2">
                  <div>
                    <div className="flex justify-between text-[11px] font-bold mb-1">
                      <span className="text-[#1b5e20]">Recognized Revenue (Net of Refunds)</span>
                      <span className="tabular-nums">
                        {currency} {rev.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#f5f7f5] overflow-hidden">
                      <div
                        className="h-full bg-[#1b5e20] rounded-full transition-all"
                        style={{ width: `${revPct}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold mb-1">
                      <span className="text-[#ba1a1a]">Company Expenses (Paid + Unpaid)</span>
                      <span className="tabular-nums">
                        {currency} {exp.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#f5f7f5] overflow-hidden">
                      <div
                        className="h-full bg-[#ba1a1a] rounded-full transition-all"
                        style={{ width: `${expPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Group 4: Walk-in Office Sales & Channel Comparison */}
      {canViewWalkIn && (
        <section className="space-y-4 bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
                <Store className="w-4 h-4" />
                <span>Walk-in Office Sales &amp; Channel Analytics</span>
              </h3>
              <p className="text-[11px] text-[#4a554a]">
                Direct Matara counter POS metrics tracked alongside website orders without double counting.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`${basePath}/walk-in-sales`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold uppercase tracking-wider"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Open Walk-in POS</span>
              </Link>
              <Link
                href={`${basePath}/walk-in-history`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold uppercase tracking-wider"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Walk-in History</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#4a554a] block">Total Online Sales</span>
              <div className="text-base font-extrabold text-[#171c18] tabular-nums">
                {metrics.onlineActiveCount}
              </div>
              <p className="text-[10px] text-[#4a554a] tabular-nums">
                {currency} {metrics.onlineActiveRevenue.toLocaleString()}
              </p>
            </div>

            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#4a554a] block">Total Walk-in Sales</span>
              <div className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                {metrics.walkInCount}
              </div>
              <p className="text-[10px] text-[#4a554a]">Completed POS invoices</p>
            </div>

            <div className="bg-[#e8f5e9]/70 rounded-xl border border-[#a5d6a7] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#1b5e20] block">Office Sales Revenue</span>
              <div className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                {currency} {metrics.walkInRevenue.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#4a554a] tabular-nums">
                Paid: {currency} {metrics.walkInCollected.toLocaleString()}
                {metrics.walkInOutstanding > 0
                  ? ` · Due: ${currency} ${metrics.walkInOutstanding.toLocaleString()}`
                  : ''}
              </p>
            </div>

            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#4a554a] block">Walk-in Customers</span>
              <div className="text-base font-extrabold text-[#171c18] tabular-nums">
                {metrics.walkInCustomersCount}
              </div>
              <p className="text-[10px] text-[#717a6d]">
                +{metrics.walkInGuestCount} guest bill(s)
              </p>
            </div>

            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#4a554a] block">Today&apos;s Walk-in</span>
              <div className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                {currency} {metrics.walkInTodayRevenue.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">{metrics.walkInTodayCount} sale(s) today</p>
            </div>

            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#4a554a] block">Monthly Walk-in</span>
              <div className="text-base font-extrabold text-[#171c18] tabular-nums">
                {currency} {metrics.walkInMonthRevenue.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">{metrics.walkInMonthCount} sale(s) this month</p>
            </div>

            <div className="bg-[#1b5e20] text-white rounded-xl p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#c8e6c9] block">Combined Revenue</span>
              <div className="text-base font-extrabold tabular-nums">
                {currency} {metrics.combinedChannelRevenue.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#c8e6c9]">Online + Direct Office</p>
            </div>
          </div>

          {/* Online vs Walk-in Comparison Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
            <div className="lg:col-span-4 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold uppercase text-[#171c18]">Channel Revenue Split</span>
                <span className="font-bold text-[#1b5e20] tabular-nums">
                  {currency} {metrics.combinedChannelRevenue.toLocaleString()}
                </span>
              </div>
              {(() => {
                const denom = Math.max(1, metrics.combinedChannelRevenue);
                const onlinePct = Math.round((metrics.onlineActiveRevenue / denom) * 100);
                const walkInPct = metrics.combinedChannelRevenue > 0 ? 100 - onlinePct : 0;
                return (
                  <>
                    <div className="w-full h-3 rounded-full bg-white border border-[#e6ebe6] overflow-hidden flex">
                      <div
                        style={{ width: `${onlinePct}%` }}
                        className="h-full bg-[#388e3c]"
                        title={`Online: ${onlinePct}%`}
                      />
                      <div
                        style={{ width: `${walkInPct}%` }}
                        className="h-full bg-[#81c784]"
                        title={`Walk-in: ${walkInPct}%`}
                      />
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-semibold text-[#171c18]">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#388e3c]" />
                          Online / WhatsApp
                        </span>
                        <span className="font-bold tabular-nums">
                          {currency} {metrics.onlineActiveRevenue.toLocaleString()} ({onlinePct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-semibold text-[#171c18]">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#81c784]" />
                          Walk-in Office POS
                        </span>
                        <span className="font-bold tabular-nums text-[#1b5e20]">
                          {currency} {metrics.walkInRevenue.toLocaleString()} ({walkInPct}%)
                        </span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="lg:col-span-8 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold uppercase text-[#171c18]">
                  Online vs Walk-in Sales Comparison ({chartGranularity})
                </span>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#388e3c]" /> Online
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#81c784]" /> Walk-in POS
                  </span>
                </div>
              </div>
              {metrics.series.length === 0 ? (
                <div className="h-36 flex items-center justify-center text-xs text-[#4a554a]">
                  No channel sales recorded in this date window.
                </div>
              ) : (
                <div className="h-36 flex items-end justify-between gap-2 overflow-x-auto pt-2">
                  {metrics.series.map((b) => {
                    const onlineH =
                      b.onlineRev > 0
                        ? Math.max(8, Math.round((b.onlineRev / maxChannelSeriesRevenue) * 100))
                        : 0;
                    const walkInH =
                      b.walkInRev > 0
                        ? Math.max(8, Math.round((b.walkInRev / maxChannelSeriesRevenue) * 100))
                        : 0;
                    return (
                      <div
                        key={`cmp-${b.key}`}
                        className="flex-1 min-w-[46px] flex flex-col items-center gap-1"
                      >
                        <div className="w-full max-w-[44px] h-24 bg-white rounded-lg border border-[#e6ebe6] px-1 pt-1 flex items-end justify-center gap-1">
                          <div
                            style={{ height: `${onlineH}%` }}
                            className="flex-1 bg-[#388e3c] rounded-t"
                            title={`Online ${b.label}: ${currency} ${b.onlineRev.toLocaleString()}`}
                          />
                          <div
                            style={{ height: `${walkInH}%` }}
                            className="flex-1 bg-[#81c784] rounded-t"
                            title={`Walk-in ${b.label}: ${currency} ${b.walkInRev.toLocaleString()} (${b.walkInCount} POS)`}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-[#171c18] whitespace-nowrap">
                          {b.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Sales Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#1b5e20]" />
                <span>Revenue &amp; Order Trends</span>
              </h3>
              <p className="text-[11px] text-[#4a554a]">
                Real-time Firestore sales aggregation ({metrics.series.length} active periods)
              </p>
            </div>
            <div className="flex items-center gap-1 bg-[#f5f7f5] p-1 rounded-lg border border-[#e6ebe6]">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase ${
                    chartGranularity === g
                      ? 'bg-[#1b5e20] text-white'
                      : 'text-[#4a554a] hover:text-[#1b5e20]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {metrics.series.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] px-4 space-y-1">
              <p className="text-xs font-bold text-[#171c18]">No orders recorded in this date window</p>
              <p className="text-[11px] text-[#4a554a]">
                Storefront checkouts and WhatsApp manual orders populate these bars live.
              </p>
            </div>
          ) : (
            <div className="h-52 flex items-end justify-between gap-2 pt-4 overflow-x-auto">
              {metrics.series.map((bucket) => {
                const pct = Math.max(8, Math.round((bucket.revenue / maxSeriesRevenue) * 100));
                return (
                  <div
                    key={bucket.key}
                    className="flex-1 min-w-[44px] flex flex-col items-center gap-1.5"
                  >
                    <span className="text-[10px] font-bold text-[#1b5e20] tabular-nums">
                      {bucket.count} ord
                    </span>
                    <div className="w-full max-w-[44px] h-32 bg-[#f5f7f5] rounded-lg flex items-end overflow-hidden border border-[#e6ebe6]">
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full bg-[#388e3c] hover:bg-[#1b5e20] transition-all rounded-t-md"
                        title={`${bucket.label}: ${currency} ${bucket.revenue.toLocaleString()} (${bucket.count} orders)`}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-[#171c18] whitespace-nowrap">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Fulfillment Pipeline
            </h3>
            <Link
              href={`${basePath}/orders`}
              className="text-xs font-bold text-[#388e3c] hover:underline"
            >
              Open Orders
            </Link>
          </div>

          <div className="space-y-2 text-xs">
            {(
              [
                ['pending', 'Pending Review'],
                ['confirmed', 'Confirmed'],
                ['processing', 'Packing / Processing'],
                ['ready_for_dispatch', 'Ready for Dispatch'],
                ['shipped', 'Dispatched / Shipped'],
                ['delivered', 'Delivered'],
                ['cancelled', 'Cancelled'],
              ] as const
            ).map(([key, label]) => {
              const count = metrics.statusCounts[key] || 0;
              const pct =
                filteredOrders.length > 0 ? Math.round((count / filteredOrders.length) * 100) : 0;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#171c18]">{label}</span>
                    <span className="font-mono text-[11px] font-bold text-[#1b5e20] tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#f5f7f5] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${
                        key === 'cancelled' ? 'bg-[#717a6d]' : 'bg-[#388e3c]'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Category, Brand, Best-Selling Products & Payment Method Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
            Best-Selling Products
          </h3>
          {metrics.topProducts.length === 0 ? (
            <p className="text-xs text-[#4a554a] py-6 text-center">No product sales in this period.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {metrics.topProducts.map((item) => (
                <div
                  key={item.name}
                  className="p-2.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#171c18] truncate">{item.name}</div>
                    <div className="text-[11px] text-[#4a554a] tabular-nums">{item.units} units sold</div>
                  </div>
                  <div className="font-extrabold text-[#1b5e20] tabular-nums shrink-0">
                    {currency} {item.revenue.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
            Sales by Category &amp; Brand
          </h3>
          {metrics.byCategory.length === 0 ? (
            <p className="text-xs text-[#4a554a] py-6 text-center">No category/brand sales recorded yet.</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  By Category
                </div>
                {metrics.byCategory.map((c) => (
                  <div key={c.label} className="space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span className="truncate pr-2">{c.label}</span>
                      <span className="tabular-nums text-[#1b5e20]">
                        {currency} {c.revenue.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#f5f7f5] overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, Math.round((c.revenue / maxCatRevenue) * 100))}%` }}
                        className="h-full bg-[#1b5e20] rounded-full"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#e6ebe6]">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  By Brand
                </div>
                {metrics.byBrand.slice(0, 4).map((b) => (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span className="truncate pr-2">{b.label}</span>
                      <span className="tabular-nums text-[#1b5e20]">
                        {currency} {b.revenue.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#f5f7f5] overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, Math.round((b.revenue / maxBrandRevenue) * 100))}%` }}
                        className="h-full bg-[#4caf50] rounded-full"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#1b5e20]" />
              <span>Payment Method Overview</span>
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#171c18]">Cash on Delivery</span>
                <span className="font-mono font-bold text-[#1b5e20] tabular-nums">
                  {Math.round((metrics.payMethods.cod.revenue / totalPayRevenue) * 100)}%
                </span>
              </div>
              <div className="flex justify-between text-[#4a554a] tabular-nums">
                <span>{metrics.payMethods.cod.count} orders</span>
                <span className="font-extrabold text-[#171c18]">
                  {currency} {metrics.payMethods.cod.revenue.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#171c18]">Bank Transfer (HNB / BOC)</span>
                <span className="font-mono font-bold text-[#1b5e20] tabular-nums">
                  {Math.round((metrics.payMethods.bank_transfer.revenue / totalPayRevenue) * 100)}%
                </span>
              </div>
              <div className="flex justify-between text-[#4a554a] tabular-nums">
                <span>{metrics.payMethods.bank_transfer.count} orders</span>
                <span className="font-extrabold text-[#171c18]">
                  {currency} {metrics.payMethods.bank_transfer.revenue.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between text-[11px] text-[#4a554a]">
              <span className="flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>{customers.length} tracked customers</span>
              </span>
              <span className="flex items-center gap-1">
                <RotateCcw className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>{metrics.pendingReturns} open returns</span>
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Low Stock Watchlist + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#388e3c]" />
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Low Stock &amp; Restock Watchlist
              </h3>
            </div>
            <Link
              href={`${basePath}/inventory`}
              className="text-xs font-bold text-[#388e3c] hover:underline"
            >
              Warehouse Console
            </Link>
          </div>

          {metrics.lowStockList.length === 0 ? (
            <div className="py-8 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
              All SKUs are above reorder threshold.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {metrics.lowStockList.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#171c18] truncate">{item.name}</p>
                    <p className="text-[11px] text-[#4a554a] font-mono">SKU: {item.sku}</p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0 tabular-nums ${
                      item.qty <= 0
                        ? 'bg-[#ffdad6]/70 text-[#93000a]'
                        : 'bg-[#e8f5e9] text-[#1b5e20]'
                    }`}
                  >
                    {item.qty} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1b5e20]" />
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                {canViewAuditLogs
                  ? 'Recent Cross-Workspace Audit Trail'
                  : 'Recent Storefront Orders'}
              </h3>
            </div>
            {canViewAuditLogs ? (
              <Link href={`${basePath}/audit-logs`} className="text-xs font-bold text-[#388e3c] hover:underline">
                Complete Logs
              </Link>
            ) : (
              <Link href={`${basePath}/orders`} className="text-xs font-bold text-[#388e3c] hover:underline">
                View Orders
              </Link>
            )}
          </div>

          {canViewAuditLogs ? (
            auditLogs.length === 0 ? (
              <div className="py-8 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
                No operational audit entries logged yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {auditLogs.slice(0, 7).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-[#1b5e20]">
                        {entry.actorRole} &bull; {entry.module} &bull; {entry.action}
                      </span>
                      <p className="text-xs font-medium text-[#171c18] truncate">
                        {entry.summary}
                      </p>
                    </div>
                    <span className="text-[10px] text-[#717a6d] shrink-0 tabular-nums">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : orders.length === 0 ? (
            <div className="py-8 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
              No customer orders recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {orders.slice(0, 7).map((ord) => (
                <div
                  key={ord.orderId}
                  className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#171c18] truncate">
                      {ord.orderId} &bull; {ord.customerName}
                    </p>
                    <p className="text-[11px] text-[#4a554a]">
                      {ord.district} &bull; {currency} {ord.total.toLocaleString()}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                    {ord.orderStatus.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </motion.div>
  );
}
