'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  BarChart3,
  Boxes,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Printer,
  RotateCcw,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  buildPackagingReports,
  computePackagingReconciliation,
  DEFAULT_PACKAGING_REPORT_FILTERS,
  formatPackagingReportTableSpec,
  PackagingDatePreset,
  PackagingReportFilters,
  PackagingReportType,
} from '@/lib/packaging-phase4-reports';
import {
  exportPackagingReportCsv,
  exportPackagingReportPdf,
} from '@/lib/packaging-report-export';
import {
  formatPackagingQuantity,
  PACKAGING_MOVEMENT_LABELS,
} from '@/lib/packaging-validation';
import {
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingMovementType,
} from '@/lib/types';
import { formatLkr } from './PackagingShared';

type ReportTabKey = PackagingReportType | 'reconciliation';

const REPORT_TABS: Array<{
  id: ReportTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'stock_summary', label: 'Stock Summary', icon: Boxes },
  { id: 'stock_movement', label: 'Movements', icon: ArrowDownUp },
  { id: 'stock_receiving', label: 'Receiving', icon: PackageCheck },
  { id: 'stock_adjustment', label: 'Adjustments', icon: AlertTriangle },
  { id: 'consumption', label: 'Consumptions', icon: Truck },
  { id: 'reversal', label: 'Reversals', icon: RotateCcw },
  { id: 'usage_analysis', label: 'Usage Analysis', icon: BarChart3 },
  { id: 'reconciliation', label: 'Ledger Reconciliation', icon: ShieldCheck },
];

export function PackagingReportsPanel({
  materials,
  categories,
  movements,
  consumptions,
  reversals,
  currencySymbol = 'Rs.',
  canExport,
}: {
  materials: PackagingMaterialRecord[];
  categories: PackagingCategoryRecord[];
  movements: PackagingMovementRecord[];
  consumptions: PackagingConsumptionRecord[];
  reversals: PackagingConsumptionReversalRecord[];
  currencySymbol?: string;
  canExport: boolean;
}) {
  const [activeReport, setActiveReport] = useState<ReportTabKey>('stock_summary');
  const [filters, setFilters] = useState<PackagingReportFilters>(DEFAULT_PACKAGING_REPORT_FILTERS);

  const reports = useMemo(
    () =>
      buildPackagingReports({
        materials,
        categories,
        movements,
        consumptions,
        reversals,
        filters,
      }),
    [categories, consumptions, filters, materials, movements, reversals]
  );

  const reconciliation = useMemo(
    () => computePackagingReconciliation({ materials, movements }),
    [materials, movements]
  );

  const activeSpec = useMemo(() => {
    if (activeReport === 'reconciliation') {
      return {
        title: 'Packaging Ledger Reconciliation Report',
        subtitle: `Balanced: ${reconciliation.balancedCount} · Discrepancies: ${reconciliation.discrepancyCount} · Negative Flags: ${reconciliation.negativeFlagCount}`,
        headers: [
          'Material',
          'SKU',
          'Unit',
          'Recorded Stock',
          'Total In',
          'Total Out',
          'Ledger Net',
          'Difference',
          'Movements',
          'Status',
        ],
        rows: reconciliation.rows.map((r) => [
          r.name,
          r.sku,
          r.unit,
          formatPackagingQuantity(r.recordedStock, r.unit),
          formatPackagingQuantity(r.ledgerTotalIn, r.unit),
          formatPackagingQuantity(r.ledgerTotalOut, r.unit),
          formatPackagingQuantity(r.ledgerNetBalance, r.unit),
          formatPackagingQuantity(r.difference, r.unit),
          r.movementCount,
          r.isBalanced ? 'BALANCED' : 'DISCREPANCY',
        ]),
        totalsNote: `${reconciliation.rows.length} material(s) checked against append-only movement ledger`,
      };
    }
    return formatPackagingReportTableSpec(activeReport, reports, currencySymbol);
  }, [activeReport, currencySymbol, reconciliation, reports]);

  const maxTrendVal = useMemo(
    () => Math.max(1, ...reports.dailyTrendRows.map((d) => Math.max(d.grossValueLkr, d.recoveredValueLkr))),
    [reports.dailyTrendRows]
  );

  const hasCustomFilters =
    filters.datePreset !== DEFAULT_PACKAGING_REPORT_FILTERS.datePreset ||
    filters.materialId !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.movementType !== 'all' ||
    filters.sourceType !== 'all' ||
    filters.stockStatus !== 'all';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-3 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111811] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1b5e20]" />
              Packaging Inventory Reports &amp; Reconciliation
            </h3>
            <p className="text-xs text-[#5c685c] mt-0.5">
              Generated directly from authoritative Firestore materials, immutable movements, consumptions, and reversals.
            </p>
          </div>

          {canExport && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                disabled={activeSpec.rows.length === 0}
                onClick={() => exportPackagingReportCsv(activeSpec)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#cfd8cf] bg-white hover:bg-[#f5f7f5] disabled:opacity-45 text-xs font-semibold text-[#111811]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1b5e20]" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={activeSpec.rows.length === 0}
                onClick={() => exportPackagingReportPdf(activeSpec)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#144718] disabled:opacity-45 text-xs font-semibold text-white"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#cfd8cf] bg-white hover:bg-[#f5f7f5] text-xs font-semibold text-[#111811]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#eef2ee] print:hidden">
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeReport === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveReport(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#1b5e20] text-white'
                    : 'bg-[#f5f7f5] text-[#4a564a] hover:bg-[#e8f5e9]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'reconciliation' && reconciliation.discrepancyCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-100 text-red-800 font-bold">
                    {reconciliation.discrepancyCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeReport !== 'reconciliation' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2 border-t border-[#eef2ee] text-xs print:hidden">
            <select
              value={filters.datePreset}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  datePreset: e.target.value as PackagingDatePreset,
                }))
              }
              aria-label="Date preset"
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="previous_month">Previous Month</option>
              <option value="custom">Custom Range</option>
            </select>

            <select
              value={filters.categoryId}
              onChange={(e) => setFilters((prev) => ({ ...prev, categoryId: e.target.value }))}
              aria-label="Category filter"
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={filters.materialId}
              onChange={(e) => setFilters((prev) => ({ ...prev, materialId: e.target.value }))}
              aria-label="Material filter"
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
            >
              <option value="all">All Materials</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.sku})
                </option>
              ))}
            </select>

            <select
              value={filters.movementType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  movementType: e.target.value as 'all' | PackagingMovementType,
                }))
              }
              aria-label="Movement type filter"
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
            >
              <option value="all">All Movement Types</option>
              {Object.entries(PACKAGING_MOVEMENT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={filters.sourceType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  sourceType: e.target.value as PackagingReportFilters['sourceType'],
                }))
              }
              aria-label="Source filter"
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
            >
              <option value="all">All Sources</option>
              <option value="website_order">Website Order</option>
              <option value="manual_order">Manual / WhatsApp Order</option>
              <option value="walkin_pos_sale">POS / Walk-in Sale</option>
              <option value="consumption_reversal">Consumption Reversal</option>
              <option value="stock_receiving">Stock Receiving</option>
              <option value="stock_adjustment">Stock Adjustment</option>
              <option value="material_opening">Opening Stock</option>
            </select>

            <div className="flex items-center gap-1.5">
              <select
                value={filters.stockStatus}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    stockStatus: e.target.value as PackagingReportFilters['stockStatus'],
                  }))
                }
                aria-label="Stock status filter"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
              >
                <option value="all">All Statuses</option>
                <option value="healthy">Healthy</option>
                <option value="low">Low Stock</option>
                <option value="critical">Below Minimum</option>
                <option value="out_of_stock">Out of Stock</option>
                <option value="inactive">Inactive</option>
              </select>
              {hasCustomFilters && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_PACKAGING_REPORT_FILTERS)}
                  title="Reset filters"
                  className="p-1.5 rounded-lg border border-[#d6ddd6] text-[#5c685c] hover:bg-[#f5f7f5]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {filters.datePreset === 'custom' && (
              <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5c685c]">
                  <span>From</span>
                  <input
                    type="date"
                    value={filters.fromDate}
                    onChange={(e) => setFilters((prev) => ({ ...prev, fromDate: e.target.value }))}
                    className="px-2 py-1 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5c685c]">
                  <span>To</span>
                  <input
                    type="date"
                    value={filters.toDate}
                    onChange={(e) => setFilters((prev) => ({ ...prev, toDate: e.target.value }))}
                    className="px-2 py-1 rounded-lg border border-[#d6ddd6] bg-white text-[#111811]"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      {activeReport === 'usage_analysis' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-[#1b5e20]">
              Gross vs Recovered vs Net
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Gross Recorded Consumption</span>
                <span className="font-bold tabular-nums text-[#111811]">
                  {formatLkr(reports.totals.totalGrossValueLkr, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Recovered via Reversals</span>
                <span className="font-bold tabular-nums text-[#1b5e20]">
                  -{formatLkr(reports.totals.totalRecoveredValueLkr, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#eef2ee]">
                <span className="font-semibold text-[#111811]">Net Recorded Consumption</span>
                <span className="font-bold tabular-nums text-[#991b1b]">
                  {formatLkr(reports.totals.totalNetValueLkr, currencySymbol)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-[#111811]">
              Consumption by Category (Net LKR)
            </div>
            {reports.categoryUsageRows.length === 0 ? (
              <p className="text-xs text-[#5c685c]">No consumption data in selected period.</p>
            ) : (
              <div className="space-y-1.5 text-xs max-h-36 overflow-y-auto">
                {reports.categoryUsageRows.map((c) => (
                  <div key={c.categoryName} className="flex justify-between gap-2">
                    <span className="text-[#3f4b3f] truncate">{c.categoryName}</span>
                    <span className="font-semibold tabular-nums whitespace-nowrap">
                      {formatLkr(c.netValueLkr, currencySymbol)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-[#111811]">
              Daily Consumption Trend (LKR)
            </div>
            {reports.dailyTrendRows.length === 0 ? (
              <p className="text-xs text-[#5c685c]">No trend data in selected period.</p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {reports.dailyTrendRows.slice(-10).map((d) => {
                  const pct = Math.min(100, Math.round((Math.max(0, d.netValueLkr) / maxTrendVal) * 100));
                  return (
                    <div key={d.date} className="space-y-0.5 text-[11px]">
                      <div className="flex justify-between tabular-nums">
                        <span className="font-mono text-[#5c685c]">{d.date}</span>
                        <span className="font-semibold text-[#111811]">
                          {formatLkr(d.netValueLkr, currencySymbol)} ({d.consumptionCount})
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
      )}

      {activeReport === 'reconciliation' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#cfe0cf] bg-[#f7faf7] p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase text-[#1b5e20]">Balanced SKUs</div>
              <div className="text-2xl font-bold text-[#1b5e20] tabular-nums mt-1">
                {reconciliation.balancedCount}
              </div>
            </div>
            <CheckCircle2 className="w-6 h-6 text-[#1b5e20]" />
          </div>
          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase text-[#5c685c]">Discrepancies</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-1 ${
                  reconciliation.discrepancyCount > 0 ? 'text-red-700' : 'text-[#111811]'
                }`}
              >
                {reconciliation.discrepancyCount}
              </div>
            </div>
            <AlertTriangle
              className={`w-6 h-6 ${
                reconciliation.discrepancyCount > 0 ? 'text-red-700' : 'text-[#9aa59a]'
              }`}
            />
          </div>
          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase text-[#5c685c]">Negative Flags</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-1 ${
                  reconciliation.negativeFlagCount > 0 ? 'text-red-700' : 'text-[#111811]'
                }`}
              >
                {reconciliation.negativeFlagCount}
              </div>
            </div>
            <ShieldCheck className="w-6 h-6 text-[#5c685c]" />
          </div>
        </div>
      )}

      <div className="rounded-xl border border-[#e6ebe6] bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e6ebe6] bg-[#f7faf7] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[#111811]">{activeSpec.title}</h4>
            <p className="text-[11px] text-[#5c685c]">{activeSpec.subtitle}</p>
          </div>
          <span className="text-[11px] font-semibold text-[#1b5e20] tabular-nums">
            {activeSpec.totalsNote}
          </span>
        </div>

        {activeSpec.rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[#5c685c]">
            No records match the currently selected report filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#5c685c]">
                <tr>
                  {activeSpec.headers.map((h) => (
                    <th key={h} className="text-left font-semibold px-3.5 py-2.5 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ed]">
                {activeSpec.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#fafcfa]">
                    {row.map((cell, ci) => {
                      const text = String(cell ?? '');
                      const isBad =
                        text === 'DISCREPANCY' || text === 'OUT OF STOCK' || text === 'CRITICAL';
                      const isGood = text === 'BALANCED' || text === 'HEALTHY' || text === 'CONSUMED';
                      return (
                        <td
                          key={ci}
                          className={`px-3.5 py-2.5 tabular-nums whitespace-nowrap ${
                            isBad
                              ? 'text-red-700 font-bold'
                              : isGood
                                ? 'text-[#1b5e20] font-semibold'
                                : 'text-[#111811]'
                          }`}
                        >
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
