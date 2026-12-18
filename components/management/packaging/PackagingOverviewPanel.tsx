'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  CheckCircle2,
  Coins,
  FileText,
  PackageCheck,
  PackageX,
  Plus,
  RotateCcw,
  Truck,
} from 'lucide-react';
import {
  formatPackagingQuantity,
  PackagingDashboardMetrics,
  roundCurrencyLkr,
} from '@/lib/packaging-validation';
import {
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
} from '@/lib/types';
import {
  formatLkr,
  MovementTypeTag,
  StockHealthLabel,
} from './PackagingShared';

export function PackagingOverviewPanel({
  metrics,
  recentMovements,
  consumptions = [],
  reversals = [],
  pendingOrdersCount = 0,
  pendingSalesCount = 0,
  pendingShortageCount = 0,
  currencySymbol,
  canCreate,
  canEdit,
  onSelectMaterial,
  onReceiveStock,
  onOpenTab,
  onOpenAddMaterial,
}: {
  metrics: PackagingDashboardMetrics;
  recentMovements: PackagingMovementRecord[];
  consumptions?: PackagingConsumptionRecord[];
  reversals?: PackagingConsumptionReversalRecord[];
  pendingOrdersCount?: number;
  pendingSalesCount?: number;
  pendingShortageCount?: number;
  currencySymbol: string;
  canCreate: boolean;
  canEdit: boolean;
  onSelectMaterial: (material: PackagingMaterialRecord) => void;
  onReceiveStock: (material?: PackagingMaterialRecord) => void;
  onOpenTab: (
    tab:
      | 'catalogue'
      | 'reorder'
      | 'receive'
      | 'adjust'
      | 'movements'
      | 'categories'
      | 'consumptions'
      | 'reports'
  ) => void;
  onOpenAddMaterial: () => void;
}) {
  const totalGrossConsumptionLkr = roundCurrencyLkr(
    consumptions.reduce((s, c) => s + Number(c.totalCostLkr || 0), 0)
  );
  const totalRecoveredLkr = roundCurrencyLkr(
    reversals.reduce((s, r) => s + Number(r.totalRecoveredCostLkr || 0), 0)
  );
  const totalNetConsumptionLkr = roundCurrencyLkr(totalGrossConsumptionLkr - totalRecoveredLkr);
  const recentReceipts = recentMovements.filter((m) => m.movementType === 'stock_receive').slice(0, 3);
  const recentAdjustments = recentMovements
    .filter(
      (m) =>
        m.movementType !== 'opening_stock' &&
        m.movementType !== 'stock_receive' &&
        m.movementType !== 'order_packaging_consumption' &&
        m.movementType !== 'pos_packaging_consumption' &&
        m.movementType !== 'packaging_consumption_reversal'
    )
    .slice(0, 3);

  const trendByDay = React.useMemo(() => {
    const map = new Map<string, { date: string; valueLkr: number; count: number }>();
    for (const c of consumptions) {
      const dt = (c.transactionDate || c.createdAt || '').slice(0, 10);
      if (!dt) continue;
      const prev = map.get(dt) || { date: dt, valueLkr: 0, count: 0 };
      prev.valueLkr = roundCurrencyLkr(prev.valueLkr + Number(c.totalCostLkr || 0));
      prev.count += 1;
      map.set(dt, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10);
  }, [consumptions]);
  const maxTrendVal = Math.max(1, ...trendByDay.map((d) => d.valueLkr));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Active Packaging SKUs
            </span>
            <Boxes className="w-4 h-4 text-[#1b5e20]" />
          </div>
          <p className="text-2xl font-bold text-[#111811] tabular-nums mt-2">
            {metrics.activeMaterialCount}
          </p>
          <p className="text-xs text-[#5c685c] mt-1">
            {metrics.activeCategoryCount} active categories &middot; {metrics.inactiveMaterialCount} inactive SKUs
          </p>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Total Packaging Inventory Value
            </span>
            <Coins className="w-4 h-4 text-[#1b5e20]" />
          </div>
          <p className="text-2xl font-bold text-[#1b5e20] tabular-nums mt-2">
            {formatLkr(metrics.totalInventoryValueLkr, currencySymbol)}
          </p>
          <p className="text-xs text-[#5c685c] mt-1">
            Valued via Weighted Average Cost across active SKUs
          </p>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Low Stock &amp; Out of Stock
            </span>
            <AlertTriangle className="w-4 h-4 text-[#ca8a04]" />
          </div>
          <div className="flex items-baseline gap-3 mt-2">
            <p className="text-2xl font-bold text-[#111811] tabular-nums">
              {metrics.lowStockCount}
            </p>
            <span className="text-xs font-semibold text-[#991b1b] tabular-nums">
              ({metrics.outOfStockCount} out of stock)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('reorder')}
            className="text-xs font-semibold text-[#1b5e20] hover:underline mt-1"
          >
            View Reorder Queue &rarr;
          </button>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Stock Received This Month
            </span>
            <PackageCheck className="w-4 h-4 text-[#1b5e20]" />
          </div>
          <p className="text-2xl font-bold text-[#111811] tabular-nums mt-2">
            {metrics.receivedTransactionsThisMonth}
          </p>
          <p className="text-xs text-[#5c685c] mt-1 tabular-nums">
            Inbound Spend: {formatLkr(metrics.receivedValueThisMonthLkr, currencySymbol)}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Adjustments This Month
            </span>
            <ArrowDownUp className="w-4 h-4 text-[#5c685c]" />
          </div>
          <p className="text-2xl font-bold text-[#111811] tabular-nums mt-2">
            {metrics.adjustmentTransactionsThisMonth}
          </p>
          <button
            type="button"
            onClick={() => onOpenTab('movements')}
            className="text-xs font-semibold text-[#1b5e20] hover:underline mt-1"
          >
            Inspect Movement Ledger &rarr;
          </button>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-[#f8faf8] p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold text-[#5c685c] uppercase tracking-wide">
              Quick Actions
            </span>
            <p className="text-xs text-[#5c685c] mt-1">
              Record deliveries, physical counts, or new packaging consumables.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {canCreate && (
              <button
                type="button"
                onClick={onOpenAddMaterial}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Material
              </button>
            )}
            {(canCreate || canEdit) && (
              <button
                type="button"
                onClick={() => onReceiveStock(undefined)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1b5e20] bg-white text-[#1b5e20] text-xs font-semibold hover:bg-[#eef5ee]"
              >
                Receive Stock
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenTab('reports')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#cfd8cf] bg-white text-[#111811] text-xs font-semibold hover:bg-[#f5f7f5]"
            >
              <FileText className="w-3.5 h-3.5 text-[#1b5e20]" />
              Reports
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
              Pending Packaging Confirmations
            </span>
            <p className="text-xl font-bold text-[#111811] tabular-nums mt-1">
              {pendingOrdersCount + pendingSalesCount}
            </p>
            <p className="text-[11px] text-[#5c685c]">
              {pendingOrdersCount} order(s) &middot; {pendingSalesCount} POS sale(s)
              {pendingShortageCount > 0 ? ` · ${pendingShortageCount} shortage alert(s)` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('consumptions')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] text-[11px] font-semibold hover:bg-[#eef5ee] shrink-0"
          >
            <Truck className="w-3.5 h-3.5" />
            Dispatch
          </button>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
              Recorded Consumption (Net LKR)
            </span>
            <Truck className="w-4 h-4 text-[#1b5e20]" />
          </div>
          <p className="text-xl font-bold text-[#1b5e20] tabular-nums mt-1">
            {formatLkr(totalNetConsumptionLkr, currencySymbol)}
          </p>
          <p className="text-[11px] text-[#5c685c] tabular-nums">
            {consumptions.length} consumption(s) &middot; Gross {formatLkr(totalGrossConsumptionLkr, currencySymbol)}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
              Reversals / Recoveries
            </span>
            <RotateCcw className="w-4 h-4 text-[#991b1b]" />
          </div>
          <p className="text-xl font-bold text-[#991b1b] tabular-nums mt-1">
            {reversals.length}
          </p>
          <p className="text-[11px] text-[#5c685c] tabular-nums">
            Recovered Value: {formatLkr(totalRecoveredLkr, currencySymbol)}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-[#111811]">
              Stock Summary Grouped by Unit of Measurement
            </h3>
            <p className="text-xs text-[#5c685c]">
              Physical quantities are strictly grouped per unit so pieces, boxes, rolls, and weight units are never mixed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('catalogue')}
            className="text-xs font-semibold text-[#1b5e20] hover:underline"
          >
            Browse Full Catalogue &rarr;
          </button>
        </div>

        {metrics.unitBreakdown.length === 0 ? (
          <div className="text-center py-8 text-xs text-[#5c685c] bg-[#fafbfa] rounded-lg border border-dashed border-[#dce3dc]">
            No active packaging materials recorded yet. Add your first packaging material to begin tracking.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {metrics.unitBreakdown.map((u) => (
              <div
                key={u.unit}
                className="rounded-lg border border-[#e6ebe6] bg-[#fafbfa] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111811]">{u.label}</span>
                  <span className="text-[11px] text-[#5c685c] tabular-nums">
                    {u.materialCount} SKU{u.materialCount === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="text-lg font-bold text-[#1b5e20] tabular-nums mt-1.5">
                  {formatPackagingQuantity(u.totalQuantity, u.unit)}
                </p>
                <p className="text-[11px] text-[#5c685c] tabular-nums mt-0.5">
                  Value: {formatLkr(u.totalValueLkr, currencySymbol)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#111811]">Materials Requiring Reorder</h3>
              <p className="text-xs text-[#5c685c]">
                Active SKUs at or below configured Reorder Level.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('reorder')}
              className="text-xs font-semibold text-[#1b5e20] hover:underline"
            >
              View All ({metrics.reorderAttentionMaterials.length})
            </button>
          </div>

          {metrics.reorderAttentionMaterials.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#1b5e20] bg-[#f8faf8] rounded-lg border border-[#e6ebe6] flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5" />
              <span>All active packaging materials are above reorder thresholds.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#eef2ee]">
              {metrics.reorderAttentionMaterials.slice(0, 6).map((mat) => (
                <div
                  key={mat.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMaterial(mat)}
                      className="font-semibold text-[#111811] hover:text-[#1b5e20] truncate block text-left"
                    >
                      {mat.name}
                    </button>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="font-mono text-[11px] text-[#5c685c]">{mat.sku}</span>
                      <StockHealthLabel material={mat} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-[#111811] tabular-nums">
                      {formatPackagingQuantity(mat.currentStock, mat.unit)}
                    </p>
                    <p className="text-[11px] text-[#5c685c] tabular-nums">
                      Reorder: {formatPackagingQuantity(mat.reorderLevel, mat.unit)}
                    </p>
                    {(canCreate || canEdit) && (
                      <button
                        type="button"
                        onClick={() => onReceiveStock(mat)}
                        className="mt-1 text-[11px] font-semibold text-[#1b5e20] hover:underline"
                      >
                        Receive Stock
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#111811]">Recent Stock Movements</h3>
              <p className="text-xs text-[#5c685c]">
                Latest immutable ledger entries across all materials.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('movements')}
              className="text-xs font-semibold text-[#1b5e20] hover:underline"
            >
              Full Ledger &rarr;
            </button>
          </div>

          {recentMovements.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5c685c] bg-[#fafbfa] rounded-lg border border-dashed border-[#dce3dc] flex flex-col items-center gap-1.5">
              <PackageX className="w-5 h-5 text-[#8a968a]" />
              <span>No packaging stock movements recorded yet.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#eef2ee]">
              {recentMovements.slice(0, 6).map((mov) => (
                <div
                  key={mov.id}
                  className="py-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <MovementTypeTag type={mov.movementType} />
                      <span className="font-mono text-[11px] text-[#5c685c]">
                        {mov.materialSkuSnapshot}
                      </span>
                    </div>
                    <p className="font-medium text-[#111811] truncate mt-1">
                      {mov.materialNameSnapshot}
                    </p>
                    <p className="text-[11px] text-[#5c685c]">
                      {mov.transactionDate} &middot; {mov.performedByEmail}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p
                      className={`font-bold ${
                        mov.quantityIn > 0 ? 'text-[#1b5e20]' : 'text-[#991b1b]'
                      }`}
                    >
                      {mov.quantityIn > 0
                        ? `+${formatPackagingQuantity(mov.quantityIn, mov.unitSnapshot)}`
                        : `-${formatPackagingQuantity(mov.quantityOut, mov.unitSnapshot)}`}
                    </p>
                    <p className="text-[11px] text-[#5c685c]">
                      Bal: {mov.previousBalance} &rarr; {mov.newBalance}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#111811] mb-2">
            Recent Stock Receipts
          </h3>
          {recentReceipts.length === 0 ? (
            <p className="text-xs text-[#5c685c]">No receipts recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#eef2ee] text-xs">
              {recentReceipts.map((m) => (
                <div key={m.id} className="py-2 flex justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111811] truncate">{m.materialNameSnapshot}</div>
                    <div className="text-[10px] text-[#5c685c]">{m.transactionDate}</div>
                  </div>
                  <span className="font-bold text-[#1b5e20] tabular-nums whitespace-nowrap">
                    +{formatPackagingQuantity(m.quantityIn, m.unitSnapshot)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#111811] mb-2">
            Recent Adjustments
          </h3>
          {recentAdjustments.length === 0 ? (
            <p className="text-xs text-[#5c685c]">No adjustments recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#eef2ee] text-xs">
              {recentAdjustments.map((m) => (
                <div key={m.id} className="py-2 flex justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111811] truncate">{m.materialNameSnapshot}</div>
                    <div className="text-[10px] text-[#5c685c]">{m.transactionDate}</div>
                  </div>
                  <span
                    className={`font-bold tabular-nums whitespace-nowrap ${
                      m.quantityIn > 0 ? 'text-[#1b5e20]' : 'text-[#991b1b]'
                    }`}
                  >
                    {m.quantityIn > 0
                      ? `+${formatPackagingQuantity(m.quantityIn, m.unitSnapshot)}`
                      : `-${formatPackagingQuantity(m.quantityOut, m.unitSnapshot)}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#111811]">
              Consumption Trend (LKR)
            </h3>
            <button
              type="button"
              onClick={() => onOpenTab('reports')}
              className="text-[11px] font-semibold text-[#1b5e20] hover:underline"
            >
              Full Analysis &rarr;
            </button>
          </div>
          {trendByDay.length === 0 ? (
            <p className="text-xs text-[#5c685c]">No confirmed consumptions recorded yet.</p>
          ) : (
            <div className="space-y-1.5">
              {trendByDay.map((d) => {
                const pct = Math.min(100, Math.round((d.valueLkr / maxTrendVal) * 100));
                return (
                  <div key={d.date} className="space-y-0.5 text-[11px]">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-mono text-[#5c685c]">{d.date}</span>
                      <span className="font-semibold text-[#111811]">
                        {formatLkr(d.valueLkr, currencySymbol)} ({d.count})
                      </span>
                    </div>
                    <div className="h-1.5 rounded bg-[#eef2ee] overflow-hidden">
                      <div className="h-full bg-[#1b5e20] rounded" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
