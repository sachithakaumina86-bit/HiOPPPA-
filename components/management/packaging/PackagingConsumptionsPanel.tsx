'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Eye,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  X,
} from 'lucide-react';
import {
  computeAggregatedPackagingRequirements,
  formatConsumptionSourceLabel,
  mapOrderSourceToConsumptionSourceType,
} from '@/lib/packaging-phase3-validation';
import { formatPackagingQuantity, roundPackagingQty } from '@/lib/packaging-validation';
import {
  OrderRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingProfileRecord,
  PackagingSourceItemInput,
  PackagingUnit,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  WalkInSaleRecord,
} from '@/lib/types';
import {
  PackagingIntegrationBundle,
  PackagingRequirementsCard,
  PackagingReversalModal,
} from './PackagingRequirementsCard';

type SubTabKey = 'pending_orders' | 'pending_sales' | 'history' | 'reversals';

export function PackagingConsumptionsPanel({
  orders,
  walkInSales,
  materials,
  profiles,
  rules,
  assignments,
  consumptions,
  reversals,
  canReadOrders,
  canReadWalkInSales,
  canConsume,
  canReverse,
  currencySymbol = 'Rs.',
  onActionFeedback,
}: {
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  materials: PackagingMaterialRecord[];
  profiles: PackagingProfileRecord[];
  rules: ProductPackagingRuleRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  consumptions: PackagingConsumptionRecord[];
  reversals: PackagingConsumptionReversalRecord[];
  canReadOrders: boolean;
  canReadWalkInSales: boolean;
  canConsume: boolean;
  canReverse: boolean;
  currencySymbol?: string;
  onActionFeedback: (message: string, isError?: boolean) => void;
}) {
  const [subTab, setSubTab] = useState<SubTabKey>('pending_orders');
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | PackagingConsumptionSourceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'blocked' | 'consumed' | 'reversed'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reviewTarget, setReviewTarget] = useState<{
    sourceType: PackagingConsumptionSourceType;
    sourceId: string;
    sourceReference: string;
    sourceStatus: string;
    customerName: string;
    items: PackagingSourceItemInput[];
  } | null>(null);
  const [viewingConsumption, setViewingConsumption] =
    useState<PackagingConsumptionRecord | null>(null);
  const [reversingConsumption, setReversingConsumption] =
    useState<PackagingConsumptionRecord | null>(null);

  const bundle: PackagingIntegrationBundle = useMemo(
    () => ({
      materials,
      profiles,
      rules,
      assignments,
      consumptions,
      reversals,
      canView: true,
      canConsume,
      canReverse,
    }),
    [assignments, canConsume, canReverse, consumptions, materials, profiles, reversals, rules]
  );

  const materialsMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );
  const profilesMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );
  const rulesMap = useMemo(
    () => new Map(rules.map((r) => [r.productId || r.id, r])),
    [rules]
  );
  const assignmentsMap = useMemo(
    () => new Map(assignments.map((a) => [a.productId || a.id, a])),
    [assignments]
  );

  const consumedOrderIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of consumptions) {
      if (c.sourceType === 'website_order' || c.sourceType === 'manual_order') {
        set.add(c.sourceRecordId);
      }
    }
    return set;
  }, [consumptions]);

  const consumedSaleIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of consumptions) {
      if (c.sourceType === 'walkin_pos_sale') {
        set.add(c.sourceRecordId);
      }
    }
    return set;
  }, [consumptions]);

  const reversalByConsumptionId = useMemo(
    () => new Map(reversals.map((r) => [r.consumptionId, r])),
    [reversals]
  );

  const matchesDateRange = useCallback(
    (rawDate?: string) => {
      if (!fromDate && !toDate) return true;
      if (!rawDate) return false;
      const day = String(rawDate).slice(0, 10);
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      return true;
    },
    [fromDate, toDate]
  );

  const pendingOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      if (ord.orderStatus === 'cancelled') return false;
      const oid = ord.id || ord.orderId;
      if (consumedOrderIds.has(oid)) return false;
      const ordSource = mapOrderSourceToConsumptionSourceType(ord.source);
      if (sourceFilter !== 'all' && sourceFilter !== ordSource) return false;
      const ordDate = typeof ord.createdAt === 'string' ? ord.createdAt : '';
      if (!matchesDateRange(ordDate)) return false;
      if (statusFilter === 'ready' || statusFilter === 'blocked') {
        const calc = computeAggregatedPackagingRequirements({
          sourceItems: (ord.items || []).map((it) => ({
            productId: it.productId,
            productSku: it.sku,
            productName: it.productName,
            variantLabel: it.variantLabel,
            quantity: it.quantity,
          })),
          materialsMap,
          rulesMap,
          profilesMap,
          assignmentsMap,
        });
        if (statusFilter === 'ready' && !calc.canConfirmConsumption) return false;
        if (statusFilter === 'blocked' && calc.canConfirmConsumption) return false;
      }
      if (!q) return true;
      return (
        ord.orderId.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        ord.orderStatus.toLowerCase().includes(q)
      );
    });
  }, [
    assignmentsMap,
    consumedOrderIds,
    matchesDateRange,
    materialsMap,
    orders,
    profilesMap,
    rulesMap,
    searchQuery,
    sourceFilter,
    statusFilter,
  ]);

  const pendingSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return walkInSales.filter((sale) => {
      if (sale.saleStatus === 'voided') return false;
      const sid = sale.id || sale.saleId;
      if (consumedSaleIds.has(sid)) return false;
      if (sourceFilter !== 'all' && sourceFilter !== 'walkin_pos_sale') return false;
      if (!matchesDateRange(sale.saleDate || sale.createdAt)) return false;
      if (statusFilter === 'ready' || statusFilter === 'blocked') {
        const calc = computeAggregatedPackagingRequirements({
          sourceItems: (sale.items || []).map((it) => ({
            productId: it.productId,
            productSku: it.sku,
            productName: it.productName,
            variantLabel: it.variantLabel,
            quantity: it.quantity,
          })),
          materialsMap,
          rulesMap,
          profilesMap,
          assignmentsMap,
        });
        if (statusFilter === 'ready' && !calc.canConfirmConsumption) return false;
        if (statusFilter === 'blocked' && calc.canConfirmConsumption) return false;
      }
      if (!q) return true;
      return (
        sale.saleId.toLowerCase().includes(q) ||
        sale.customerName.toLowerCase().includes(q)
      );
    });
  }, [
    assignmentsMap,
    consumedSaleIds,
    matchesDateRange,
    materialsMap,
    profilesMap,
    rulesMap,
    searchQuery,
    sourceFilter,
    statusFilter,
    walkInSales,
  ]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return consumptions.filter((c) => {
      if (sourceFilter !== 'all' && c.sourceType !== sourceFilter) return false;
      const isRev = reversalByConsumptionId.has(c.id);
      if (statusFilter === 'consumed' && isRev) return false;
      if (statusFilter === 'reversed' && !isRev) return false;
      if (!matchesDateRange(c.transactionDate || c.createdAt)) return false;
      if (!q) return true;
      return (
        c.consumptionNumber.toLowerCase().includes(q) ||
        c.sourceReference.toLowerCase().includes(q) ||
        c.customerNameSnapshot.toLowerCase().includes(q) ||
        c.confirmedByEmail.toLowerCase().includes(q)
      );
    });
  }, [
    consumptions,
    matchesDateRange,
    reversalByConsumptionId,
    searchQuery,
    sourceFilter,
    statusFilter,
  ]);

  const filteredReversals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reversals.filter((r) => {
      if (sourceFilter !== 'all' && r.sourceType !== sourceFilter) return false;
      if (!matchesDateRange(r.transactionDate || r.createdAt)) return false;
      if (!q) return true;
      return (
        r.reversalNumber.toLowerCase().includes(q) ||
        r.consumptionNumber.toLowerCase().includes(q) ||
        r.sourceReference.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.reversedByEmail.toLowerCase().includes(q)
      );
    });
  }, [matchesDateRange, reversals, searchQuery, sourceFilter]);

  const filteredMaterialUsage = useMemo(() => {
    const totals = new Map<
      string,
      { materialId: string; name: string; sku: string; unit: PackagingUnit; qty: number; valueLkr: number }
    >();
    for (const con of filteredHistory) {
      for (const m of con.consumedMaterials) {
        const cur = totals.get(m.materialId);
        if (cur) {
          cur.qty = roundPackagingQty(cur.qty + m.quantityConsumed, cur.unit);
          cur.valueLkr = Math.round((cur.valueLkr + m.totalValueLkr) * 100) / 100;
        } else {
          totals.set(m.materialId, {
            materialId: m.materialId,
            name: m.materialNameSnapshot,
            sku: m.materialSkuSnapshot,
            unit: m.unitSnapshot,
            qty: roundPackagingQty(m.quantityConsumed, m.unitSnapshot),
            valueLkr: Math.round(m.totalValueLkr * 100) / 100,
          });
        }
      }
    }
    return Array.from(totals.values()).sort((a, b) => b.valueLkr - a.valueLkr);
  }, [filteredHistory]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || sourceFilter !== 'all' || statusFilter !== 'all' || fromDate || toDate
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
            Awaiting Orders
          </div>
          <div className="text-2xl font-bold text-[#111811] mt-1 tabular-nums">
            {canReadOrders ? pendingOrders.length : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
            Awaiting POS Sales
          </div>
          <div className="text-2xl font-bold text-[#111811] mt-1 tabular-nums">
            {canReadWalkInSales ? pendingSales.length : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-[#cfe0cf] bg-[#f7faf7] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1b5e20]">
            Confirmed Consumptions
          </div>
          <div className="text-2xl font-bold text-[#1b5e20] mt-1 tabular-nums">
            {consumptions.length}
          </div>
        </div>
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
            Reversals / Recoveries
          </div>
          <div className="text-2xl font-bold text-[#991b1b] mt-1 tabular-nums">
            {reversals.length}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'pending_orders',
                  label: `Orders Awaiting Packaging (${canReadOrders ? pendingOrders.length : 0})`,
                  icon: ShoppingBag,
                },
                {
                  id: 'pending_sales',
                  label: `POS Sales Awaiting (${canReadWalkInSales ? pendingSales.length : 0})`,
                  icon: ShoppingCart,
                },
                {
                  id: 'history',
                  label: `Consumption History (${consumptions.length})`,
                  icon: Boxes,
                },
                {
                  id: 'reversals',
                  label: `Reversals (${reversals.length})`,
                  icon: RotateCcw,
                },
              ] as Array<{ id: SubTabKey; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSubTab(tab.id);
                    setStatusFilter('all');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1b5e20] text-white'
                      : 'text-[#4a564a] bg-[#f5f7f5] hover:bg-[#e8f5e9]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-[#738073] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order, sale, ref, user..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#d6ddd6] text-xs focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#eef2ee] text-xs">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | PackagingConsumptionSourceType)}
            aria-label="Filter by source type"
            className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#3f4b3f] focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All Sources</option>
            <option value="website_order">Website Order</option>
            <option value="manual_order">Manual / WhatsApp Order</option>
            <option value="walkin_pos_sale">POS / Walk-in Sale</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'all' | 'ready' | 'blocked' | 'consumed' | 'reversed'
              )
            }
            aria-label="Filter by status"
            className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#3f4b3f] focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All Statuses</option>
            {subTab === 'history' ? (
              <>
                <option value="consumed">Consumed</option>
                <option value="reversed">Reversed</option>
              </>
            ) : subTab !== 'reversals' ? (
              <>
                <option value="ready">Stock Ready</option>
                <option value="blocked">Blocked / Shortage</option>
              </>
            ) : null}
          </select>

          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5c685c]">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#111811]"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5c685c]">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#111811]"
            />
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSourceFilter('all');
                setStatusFilter('all');
                setFromDate('');
                setToDate('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[11px] font-semibold text-[#4a564a] hover:bg-[#f5f7f5]"
            >
              <X className="w-3 h-3" />
              Clear Filters
            </button>
          )}
        </div>

        {subTab === 'pending_orders' && (
          !canReadOrders ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              Orders view permission is required to list website and manual orders awaiting packaging confirmation.
            </div>
          ) : pendingOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              No eligible orders are currently awaiting packaging confirmation.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
              <table className="w-full text-xs">
                <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-3">Order Ref</th>
                    <th className="text-left font-semibold px-3.5 py-3">Customer</th>
                    <th className="text-left font-semibold px-3.5 py-3">Order Status</th>
                    <th className="text-right font-semibold px-3.5 py-3">Items</th>
                    <th className="text-left font-semibold px-3.5 py-3">Packaging Readiness</th>
                    <th className="text-right font-semibold px-3.5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ed]">
                  {pendingOrders.map((ord) => {
                    const sourceItems: PackagingSourceItemInput[] = (ord.items || []).map((it) => ({
                      productId: it.productId,
                      productSku: it.sku,
                      productName: it.productName,
                      variantLabel: it.variantLabel,
                      quantity: it.quantity,
                    }));
                    const calc = computeAggregatedPackagingRequirements({
                      sourceItems,
                      materialsMap,
                      rulesMap,
                      profilesMap,
                      assignmentsMap,
                    });
                    return (
                      <tr key={ord.id || ord.orderId} className="hover:bg-[#fafcfa]">
                        <td className="px-3.5 py-3 font-mono font-semibold text-[#1b5e20] whitespace-nowrap">
                          {ord.orderId}
                          <div className="text-[10px] font-sans font-normal text-[#5c685c] capitalize">
                            {ord.source || 'website'} order
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-[#111811]">{ord.customerName}</td>
                        <td className="px-3.5 py-3 uppercase text-[11px] font-semibold text-[#4a564a]">
                          {ord.orderStatus.replace(/_/g, ' ')}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums">
                          {ord.itemCount ?? (ord.items?.length || 0)}
                        </td>
                        <td className="px-3.5 py-3">
                          {calc.canConfirmConsumption ? (
                            <span className="inline-flex items-center gap-1 text-[#1b5e20] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ready ({calc.aggregatedLines.length} mat.)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {calc.overallStatus.replace(/_/g, ' ')}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setReviewTarget({
                                sourceType: mapOrderSourceToConsumptionSourceType(ord.source),
                                sourceId: ord.id || ord.orderId,
                                sourceReference: ord.orderId,
                                sourceStatus: ord.orderStatus,
                                customerName: ord.customerName,
                                items: sourceItems,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#e8f5e9]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Review &amp; Confirm
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {subTab === 'pending_sales' && (
          !canReadWalkInSales ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              Walk-in Sales view permission is required to list POS sales awaiting packaging confirmation.
            </div>
          ) : pendingSales.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              No completed POS / walk-in sales are currently awaiting packaging confirmation.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
              <table className="w-full text-xs">
                <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-3">Sale Ref</th>
                    <th className="text-left font-semibold px-3.5 py-3">Customer</th>
                    <th className="text-left font-semibold px-3.5 py-3">Sale Date</th>
                    <th className="text-right font-semibold px-3.5 py-3">Items</th>
                    <th className="text-left font-semibold px-3.5 py-3">Packaging Readiness</th>
                    <th className="text-right font-semibold px-3.5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ed]">
                  {pendingSales.map((sale) => {
                    const sourceItems: PackagingSourceItemInput[] = (sale.items || []).map((it) => ({
                      productId: it.productId,
                      productSku: it.sku,
                      productName: it.productName,
                      variantLabel: it.variantLabel,
                      quantity: it.quantity,
                    }));
                    const calc = computeAggregatedPackagingRequirements({
                      sourceItems,
                      materialsMap,
                      rulesMap,
                      profilesMap,
                      assignmentsMap,
                    });
                    return (
                      <tr key={sale.id || sale.saleId} className="hover:bg-[#fafcfa]">
                        <td className="px-3.5 py-3 font-mono font-semibold text-[#1b5e20] whitespace-nowrap">
                          {sale.saleId}
                        </td>
                        <td className="px-3.5 py-3 text-[#111811]">{sale.customerName}</td>
                        <td className="px-3.5 py-3 text-[#5c685c] whitespace-nowrap">
                          {sale.saleDate}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums">
                          {sale.itemCount ?? (sale.items?.length || 0)}
                        </td>
                        <td className="px-3.5 py-3">
                          {calc.canConfirmConsumption ? (
                            <span className="inline-flex items-center gap-1 text-[#1b5e20] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ready ({calc.aggregatedLines.length} mat.)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {calc.overallStatus.replace(/_/g, ' ')}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setReviewTarget({
                                sourceType: 'walkin_pos_sale',
                                sourceId: sale.id || sale.saleId,
                                sourceReference: sale.saleId,
                                sourceStatus: sale.saleStatus,
                                customerName: sale.customerName,
                                items: sourceItems,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#e8f5e9]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Review &amp; Confirm
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {subTab === 'history' && (
          filteredHistory.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              No packaging consumptions have been confirmed yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMaterialUsage.length > 0 && (
                <div className="rounded-lg border border-[#dce6dc] bg-[#fafcfa] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#1b5e20] mb-2">
                    Material Usage Summary ({filteredHistory.length} consumption record(s))
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filteredMaterialUsage.slice(0, 8).map((u) => (
                      <div
                        key={u.materialId}
                        className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white text-[11px]"
                      >
                        <span className="font-semibold text-[#111811]">{u.name}</span>{' '}
                        <span className="font-mono text-[#1b5e20] font-bold tabular-nums">
                          {formatPackagingQuantity(u.qty, u.unit)}
                        </span>{' '}
                        <span className="text-[#5c685c] tabular-nums">
                          ({currencySymbol} {u.valueLkr.toFixed(2)})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
                <table className="w-full text-xs">
                <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-3">Consumption #</th>
                    <th className="text-left font-semibold px-3.5 py-3">Source Ref</th>
                    <th className="text-left font-semibold px-3.5 py-3">Customer</th>
                    <th className="text-right font-semibold px-3.5 py-3">Materials</th>
                    <th className="text-right font-semibold px-3.5 py-3">Cost</th>
                    <th className="text-left font-semibold px-3.5 py-3">Confirmed By</th>
                    <th className="text-left font-semibold px-3.5 py-3">Status</th>
                    <th className="text-right font-semibold px-3.5 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ed]">
                  {filteredHistory.map((con) => {
                    const rev = reversalByConsumptionId.get(con.id);
                    return (
                      <tr key={con.id} className="hover:bg-[#fafcfa]">
                        <td className="px-3.5 py-3 font-mono font-semibold text-[#111811] whitespace-nowrap">
                          {con.consumptionNumber}
                          <div className="text-[10px] font-sans font-normal text-[#5c685c]">
                            {con.transactionDate}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#1b5e20]">
                            {con.sourceReference}
                          </div>
                          <div className="text-[10px] text-[#5c685c]">
                            {formatConsumptionSourceLabel(con.sourceType)}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-[#111811]">{con.customerNameSnapshot}</td>
                        <td className="px-3.5 py-3 text-right tabular-nums">
                          {con.materialLineCount}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums font-semibold">
                          {currencySymbol} {con.totalCostLkr.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="text-[#111811]">{con.confirmedByEmail}</div>
                          <div className="text-[10px] text-[#5c685c] uppercase">
                            {con.confirmedByRole}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          {rev ? (
                            <span className="text-[11px] font-bold text-amber-800">Reversed</span>
                          ) : (
                            <span className="text-[11px] font-bold text-[#1b5e20]">Consumed</span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingConsumption(con)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[#3f4b3f] hover:bg-[#f5f7f5]"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>
                            {canReverse && !rev && (
                              <button
                                type="button"
                                onClick={() => setReversingConsumption(con)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reverse
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
          )
        )}

        {subTab === 'reversals' && (
          filteredReversals.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c]">
              No packaging reversals or material recoveries recorded.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
              <table className="w-full text-xs">
                <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-3">Reversal #</th>
                    <th className="text-left font-semibold px-3.5 py-3">Original Consumption</th>
                    <th className="text-left font-semibold px-3.5 py-3">Recovered Materials</th>
                    <th className="text-left font-semibold px-3.5 py-3">Reason</th>
                    <th className="text-left font-semibold px-3.5 py-3">Reversed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ed]">
                  {filteredReversals.map((rev) => (
                    <tr key={rev.id} className="hover:bg-[#fafcfa] align-top">
                      <td className="px-3.5 py-3 font-mono font-semibold text-[#991b1b] whitespace-nowrap">
                        {rev.reversalNumber}
                        <div className="text-[10px] font-sans font-normal text-[#5c685c]">
                          {rev.transactionDate}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#111811]">
                          {rev.consumptionNumber}
                        </div>
                        <div className="text-[10px] text-[#5c685c] font-mono">
                          Ref: {rev.sourceReference}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 space-y-1">
                        {rev.recoveredMaterials.map((m) => (
                          <div key={m.materialId} className="text-[11px]">
                            <span className="font-semibold text-[#111811]">
                              {m.materialNameSnapshot}
                            </span>
                            :{' '}
                            <span className="font-bold text-[#1b5e20] tabular-nums">
                              +{formatPackagingQuantity(m.recoveredQty, m.unitSnapshot)}
                            </span>{' '}
                            <span className="text-[#5c685c]">
                              (of {formatPackagingQuantity(m.originalConsumedQty, m.unitSnapshot)})
                            </span>
                          </div>
                        ))}
                      </td>
                      <td className="px-3.5 py-3 max-w-xs text-[#111811]">{rev.reason}</td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="text-[#111811]">{rev.reversedByEmail}</div>
                        <div className="text-[10px] text-[#5c685c] uppercase">
                          {rev.reversedByRole}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#d6ddd6] bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-[#e6ebe6] bg-[#f7faf7] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Review Packaging · {reviewTarget.sourceReference}
                </h3>
                <p className="text-[11px] text-[#5c685c]">
                  {formatConsumptionSourceLabel(reviewTarget.sourceType)} &middot;{' '}
                  {reviewTarget.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed] text-xs">
                {reviewTarget.items.map((it, idx) => (
                  <div
                    key={`${it.productId}_${idx}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#111811]">{it.productName}</div>
                      <div className="text-[11px] text-[#5c685c] font-mono">
                        {it.productSku || it.productId}
                        {it.variantLabel ? ` · ${it.variantLabel}` : ''}
                      </div>
                    </div>
                    <span className="font-bold tabular-nums">&times; {it.quantity}</span>
                  </div>
                ))}
              </div>
              <PackagingRequirementsCard
                mode="confirmable"
                sourceType={reviewTarget.sourceType}
                sourceId={reviewTarget.sourceId}
                sourceReference={reviewTarget.sourceReference}
                sourceStatus={reviewTarget.sourceStatus}
                sourceItems={reviewTarget.items}
                bundle={bundle}
                currencySymbol={currencySymbol}
                onConsumed={(rec, already) => {
                  onActionFeedback(
                    already
                      ? `Packaging was already confirmed (${rec.consumptionNumber}).`
                      : `Confirmed packaging consumption ${rec.consumptionNumber} for ${rec.sourceReference}.`
                  );
                  setReviewTarget(null);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {viewingConsumption && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#d6ddd6] bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-[#e6ebe6] bg-[#f7faf7] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#111811] font-mono">
                  {viewingConsumption.consumptionNumber}
                </h3>
                <p className="text-[11px] text-[#5c685c]">
                  {formatConsumptionSourceLabel(viewingConsumption.sourceType)} &middot; Ref:{' '}
                  {viewingConsumption.sourceReference} &middot;{' '}
                  {viewingConsumption.customerNameSnapshot}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingConsumption(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div>
                <div className="font-semibold text-[#111811] mb-1.5">Source Products</div>
                <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed]">
                  {viewingConsumption.sourceItems.map((it, idx) => (
                    <div
                      key={`${it.productId}_${idx}`}
                      className="px-3.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-semibold text-[#111811]">{it.productName}</div>
                        <div className="text-[11px] text-[#5c685c]">
                          {it.productSku} &middot;{' '}
                          {it.profileName
                            ? `Profile: ${it.profileName} (${it.profileCode})`
                            : 'Individual Rule'}
                        </div>
                      </div>
                      <span className="font-bold tabular-nums">&times; {it.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-semibold text-[#111811] mb-1.5">
                  Deducted Packaging Materials
                </div>
                <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed]">
                  {viewingConsumption.consumedMaterials.map((m) => (
                    <div
                      key={m.materialId}
                      className="px-3.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-semibold text-[#111811]">
                          {m.materialNameSnapshot}
                        </div>
                        <div className="text-[11px] font-mono text-[#5c685c]">
                          {m.materialSkuSnapshot} &middot; Balance: {m.previousBalance} &rarr;{' '}
                          {m.newBalance} {m.unitSnapshot}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-[#991b1b]">
                          -{formatPackagingQuantity(m.quantityConsumed, m.unitSnapshot)}
                        </div>
                        <div className="text-[10px] text-[#5c685c]">
                          {currencySymbol} {m.totalValueLkr.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="text-[11px] text-[#5c685c] flex justify-between">
                <span>
                  Confirmed by <strong>{viewingConsumption.confirmedByEmail}</strong> (
                  {viewingConsumption.confirmedByRole})
                </span>
                <span>
                  {viewingConsumption.createdAt
                    ? new Date(viewingConsumption.createdAt).toLocaleString()
                    : viewingConsumption.transactionDate}
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex justify-end gap-2">
              {canReverse && !reversalByConsumptionId.has(viewingConsumption.id) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingConsumption;
                    setViewingConsumption(null);
                    setReversingConsumption(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Authorized Reversal / Recovery
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingConsumption(null)}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {reversingConsumption && (
        <PackagingReversalModal
          consumption={reversingConsumption}
          onClose={() => setReversingConsumption(null)}
          onReversed={(rev) => {
            setReversingConsumption(null);
            onActionFeedback(
              `Reversed ${rev.consumptionNumber} via ${rev.reversalNumber} (${rev.recoveredLineCount} material(s) recovered).`
            );
          }}
        />
      )}
    </div>
  );
}
