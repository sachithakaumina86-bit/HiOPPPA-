'use client';

import React, { useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { computeSmartPackagingAlerts } from '@/lib/packaging-phase4-reports';
import { formatPackagingQuantity } from '@/lib/packaging-validation';
import {
  OrderRecord,
  PackagingConsumptionRecord,
  PackagingMaterialRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  WalkInSaleRecord,
} from '@/lib/types';

export function PackagingAlertsPanel({
  materials,
  orders,
  walkInSales,
  consumptions,
  profiles,
  rules,
  assignments,
  canReceive,
  onReceiveStock,
}: {
  materials: PackagingMaterialRecord[];
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  consumptions: PackagingConsumptionRecord[];
  profiles: PackagingProfileRecord[];
  rules: ProductPackagingRuleRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  canReceive: boolean;
  onReceiveStock: (material: PackagingMaterialRecord) => void;
}) {
  const smart = useMemo(
    () =>
      computeSmartPackagingAlerts({
        materials,
        orders,
        walkInSales,
        consumptions,
        profiles,
        rules,
        assignments,
      }),
    [assignments, consumptions, materials, orders, profiles, rules, walkInSales]
  );

  const materialsMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const shortageAlerts = smart.alerts.filter((a) => a.kind === 'pending_shortage');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-red-800">Out of Stock</span>
            <AlertOctagon className="w-4 h-4 text-red-700" />
          </div>
          <p className="text-2xl font-bold text-red-800 tabular-nums mt-1">
            {smart.outOfStockCount}
          </p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-amber-900">Below Minimum</span>
            <ShieldAlert className="w-4 h-4 text-amber-800" />
          </div>
          <p className="text-2xl font-bold text-amber-900 tabular-nums mt-1">
            {smart.minimumStockCount}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-[#5c685c]">Reorder Level</span>
            <AlertTriangle className="w-4 h-4 text-[#ca8a04]" />
          </div>
          <p className="text-2xl font-bold text-[#111811] tabular-nums mt-1">
            {smart.lowStockCount}
          </p>
        </div>

        <div className="rounded-xl border border-red-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-red-800">Pending Shortages</span>
            <Truck className="w-4 h-4 text-red-700" />
          </div>
          <p className="text-2xl font-bold text-red-700 tabular-nums mt-1">
            {smart.pendingShortageCount}
          </p>
        </div>
      </div>

      {shortageAlerts.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-red-100 bg-red-50/60">
            <h4 className="text-xs font-bold text-red-900">
              Pending Packaging Shortage Alerts (From Unconfirmed Orders &amp; POS Sales)
            </h4>
            <p className="text-[11px] text-red-800">
              Based on live Phase 03 requirement calculations across {smart.pendingOrdersCount} pending order(s) and {smart.pendingSalesCount} pending POS sale(s).
            </p>
          </div>
          <div className="divide-y divide-[#edf1ed]">
            {shortageAlerts.map((alert) => {
              const mat = materialsMap.get(alert.materialId);
              return (
                <div
                  key={alert.dedupeKey}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111811]">
                      {alert.materialName}{' '}
                      <span className="font-mono text-[11px] text-[#5c685c]">({alert.sku})</span>
                    </div>
                    <p className="text-[11px] text-red-800 mt-0.5">{alert.message}</p>
                  </div>
                  {canReceive && mat && mat.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onReceiveStock(mat)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] text-white font-semibold hover:bg-[#144718]"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Receive Stock
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-[#e6ebe6] bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e6ebe6] bg-[#f7faf7]">
          <h4 className="text-xs font-bold text-[#111811]">Reorder Recommendations</h4>
          <p className="text-[11px] text-[#5c685c]">
            Suggested quantities are calculated from Target Max Stock (if set) or 2&times; Reorder Level / Minimum buffer. No purchase orders are created automatically.
          </p>
        </div>

        {smart.reorderRecommendations.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#1b5e20] flex flex-col items-center gap-1.5">
            <CheckCircle2 className="w-5 h-5" />
            <span>All active packaging materials are healthy and above reorder thresholds.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#5c685c]">
                <tr>
                  <th className="text-left font-semibold px-3.5 py-2.5">Material</th>
                  <th className="text-left font-semibold px-3.5 py-2.5">Category</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">Current Stock</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">Min Stock</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">Reorder Level</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">Suggested Reorder</th>
                  <th className="text-left font-semibold px-3.5 py-2.5">Alert</th>
                  {canReceive && (
                    <th className="text-right font-semibold px-3.5 py-2.5">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ed]">
                {smart.reorderRecommendations.map((rec) => {
                  const mat = materialsMap.get(rec.materialId);
                  return (
                    <tr key={rec.materialId} className="hover:bg-[#fafcfa]">
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[#111811]">{rec.materialName}</div>
                        <div className="font-mono text-[10px] text-[#5c685c]">{rec.sku}</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-[#5c685c]">{rec.categoryName}</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold">
                        {formatPackagingQuantity(rec.currentStock, rec.unit)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-[#5c685c]">
                        {formatPackagingQuantity(rec.minimumStock, rec.unit)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-[#5c685c]">
                        {formatPackagingQuantity(rec.reorderLevel, rec.unit)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-[#1b5e20]">
                        {rec.suggestedReorderQty > 0
                          ? formatPackagingQuantity(rec.suggestedReorderQty, rec.unit)
                          : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {rec.health === 'out_of_stock' ? (
                          <span className="text-[11px] font-bold text-red-700">Out of Stock</span>
                        ) : rec.health === 'critical' ? (
                          <span className="text-[11px] font-bold text-amber-800">Below Min</span>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#ca8a04]">Low Stock</span>
                        )}
                      </td>
                      {canReceive && (
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          {mat && (
                            <button
                              type="button"
                              onClick={() => onReceiveStock(mat)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#e8f5e9]"
                            >
                              Receive
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
