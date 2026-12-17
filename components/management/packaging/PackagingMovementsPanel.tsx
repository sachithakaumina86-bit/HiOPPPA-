'use client';

import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { downloadPackagingCsv } from '@/lib/packaging-service';
import {
  formatPackagingQuantity,
  PACKAGING_MOVEMENT_LABELS,
} from '@/lib/packaging-validation';
import {
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingMovementType,
} from '@/lib/types';
import { formatLkr, MovementTypeTag } from './PackagingShared';

export function PackagingMovementsPanel({
  movements,
  materials,
  currencySymbol,
  canExport,
}: {
  movements: PackagingMovementRecord[];
  materials: PackagingMaterialRecord[];
  currencySymbol: string;
  canExport: boolean;
}) {
  const [materialFilter, setMaterialFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PackagingMovementType>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const filtered = useMemo(() => {
    const userQ = userSearch.trim().toLowerCase();
    return movements.filter((mov) => {
      if (materialFilter !== 'all' && mov.materialId !== materialFilter) return false;
      if (typeFilter !== 'all' && mov.movementType !== typeFilter) return false;
      const d = (mov.transactionDate || mov.createdAt || '').slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (userQ) {
        const matchesUser =
          mov.performedByEmail.toLowerCase().includes(userQ) ||
          mov.materialSkuSnapshot.toLowerCase().includes(userQ) ||
          mov.materialNameSnapshot.toLowerCase().includes(userQ) ||
          (mov.referenceNumber || '').toLowerCase().includes(userQ) ||
          mov.reason.toLowerCase().includes(userQ);
        if (!matchesUser) return false;
      }
      return true;
    });
  }, [movements, materialFilter, typeFilter, dateFrom, dateTo, userSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleExportCsv = () => {
    const headers = [
      'Movement Number',
      'Date',
      'SKU',
      'Material Name',
      'Movement Type',
      'Quantity In',
      'Quantity Out',
      'Unit',
      'Previous Balance',
      'New Balance',
      'Unit Cost (LKR)',
      'Total Value (LKR)',
      'Reference',
      'Reason',
      'Performed By',
      'Role',
    ];
    const dataRows = filtered.map((m) => [
      m.movementNumber,
      m.transactionDate,
      m.materialSkuSnapshot,
      m.materialNameSnapshot,
      PACKAGING_MOVEMENT_LABELS[m.movementType] || m.movementType,
      m.quantityIn,
      m.quantityOut,
      m.unitSnapshot,
      m.previousBalance,
      m.newBalance,
      m.unitCostLkr.toFixed(2),
      m.totalValueLkr.toFixed(2),
      m.referenceNumber || '',
      m.reason,
      m.performedByEmail,
      m.performedByRole,
    ]);
    downloadPackagingCsv(
      `hi-oppa-packaging-movements-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      dataRows
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111811]">
              Immutable Packaging Stock Movement Ledger
            </h3>
            <p className="text-xs text-[#5c685c]">
              Permanent append-only audit trail of opening balances, stock receipts, and adjustments ({filtered.length} records).
            </p>
          </div>
          {canExport && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#cfd8cf] text-xs font-semibold text-[#111811] hover:bg-[#f5f7f5]"
            >
              <Download className="w-3.5 h-3.5" />
              Export Ledger CSV
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5c685c] absolute left-3 top-2.5" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => {
                setUserSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter user, SKU, ref, reason..."
              className="w-full rounded-lg border border-[#cfd8cf] pl-8 pr-3 py-2 text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <select
            value={materialFilter}
            onChange={(e) => {
              setMaterialFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-xs text-[#111811]"
          >
            <option value="all">All Materials</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.sku} — {m.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as typeof typeFilter);
              setPage(1);
            }}
            className="rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-xs text-[#111811]"
          >
            <option value="all">All Movement Types</option>
            {(Object.keys(PACKAGING_MOVEMENT_LABELS) as PackagingMovementType[]).map((key) => (
              <option key={key} value={key}>
                {PACKAGING_MOVEMENT_LABELS[key]}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            className="rounded-lg border border-[#cfd8cf] px-3 py-2 text-xs text-[#111811]"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="rounded-lg border border-[#cfd8cf] px-3 py-2 text-xs text-[#111811]"
          />
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f8faf8] border-b border-[#e6ebe6] text-[#5c685c] font-semibold">
                <th className="py-3 px-4">Date &amp; Movement #</th>
                <th className="py-3 px-3">Material</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3 text-right">In</th>
                <th className="py-3 px-3 text-right">Out</th>
                <th className="py-3 px-3 text-right">Balance</th>
                <th className="py-3 px-3 text-right">Value</th>
                <th className="py-3 px-3">Reason / Reference</th>
                <th className="py-3 px-4">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2ee]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#5c685c]">
                    No stock movements match the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((mov) => (
                  <tr key={mov.id} className="hover:bg-[#fafcfa]">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-[#111811]">{mov.transactionDate}</div>
                      <div className="font-mono text-[11px] text-[#5c685c]">
                        {mov.movementNumber}
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[200px]">
                      <div className="font-semibold text-[#111811] truncate">
                        {mov.materialNameSnapshot}
                      </div>
                      <div className="font-mono text-[11px] text-[#1b5e20]">
                        {mov.materialSkuSnapshot}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <MovementTypeTag type={mov.movementType} />
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#1b5e20] tabular-nums whitespace-nowrap">
                      {mov.quantityIn > 0
                        ? `+${formatPackagingQuantity(mov.quantityIn, mov.unitSnapshot)}`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#991b1b] tabular-nums whitespace-nowrap">
                      {mov.quantityOut > 0
                        ? `-${formatPackagingQuantity(mov.quantityOut, mov.unitSnapshot)}`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#111811]">
                      {mov.previousBalance} &rarr;{' '}
                      <span className="font-bold">{mov.newBalance}</span> {mov.unitSnapshot}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#111811]">
                      {formatLkr(mov.totalValueLkr, currencySymbol)}
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      <div className="text-[#111811] line-clamp-2">{mov.reason}</div>
                      {mov.referenceNumber && (
                        <div className="text-[11px] text-[#5c685c]">
                          Ref: {mov.referenceNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-[#111811]">{mov.performedByEmail}</div>
                      <div className="text-[11px] uppercase text-[#5c685c]">
                        {mov.performedByRole}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > pageSize && (
          <div className="px-4 py-3 border-t border-[#e6ebe6] bg-[#fafbfa] flex items-center justify-between text-xs text-[#5c685c]">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[#cfd8cf] bg-white text-[#111811] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[#cfd8cf] bg-white text-[#111811] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
