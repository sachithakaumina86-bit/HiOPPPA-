'use client';

import React, { useMemo, useState } from 'react';
import { Activity, Boxes, Clock, Search } from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { AuditLogRecord, StockMovement } from '@/lib/types';

export function DirectorActivityView({
  ownAuditLogs,
  movements,
}: {
  ownAuditLogs: AuditLogRecord[];
  movements: StockMovement[];
}) {
  const { user } = useAdminAuth();
  const [moduleFilter, setModuleFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const actorUid = user?.uid ?? null;

  const ownStockMovements = useMemo(() => {
    if (!actorUid) return [];
    return movements.filter((m) => m.actorUid === actorUid);
  }, [actorUid, movements]);

  const moduleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of ownAuditLogs) {
      if (a.module) set.add(a.module);
    }
    return ['all', ...Array.from(set).sort()];
  }, [ownAuditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ownAuditLogs.filter((entry) => {
      if (moduleFilter !== 'all' && entry.module !== moduleFilter) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.entityId.toLowerCase().includes(q) ||
        entry.module.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q)
      );
    });
  }, [moduleFilter, ownAuditLogs, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#4a554a]">
            My Logged Actions
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] tabular-nums">
            {ownAuditLogs.length}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Scoped strictly to your Director account
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#4a554a]">
            Stock Movements Executed
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] tabular-nums">
            {ownStockMovements.length}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Immutable warehouse ledger records
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#4a554a]">
            Governance Policy
          </div>
          <div className="text-sm font-extrabold text-[#1b5e20] pt-1">
            Immutable Personal Trail
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Cannot be altered or deleted; Owner finance/settings excluded
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-[#1b5e20]" />
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Director Operational Activity History
            </h2>
            <p className="text-xs text-[#4a554a]">
              Read-only trail of your order updates, inventory adjustments, purchases, and content requests.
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
              placeholder="Search action or entity ID..."
              className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-56"
            />
          </div>
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
          >
            {moduleOptions.map((mod) => (
              <option key={mod} value={mod}>
                {mod === 'all' ? 'All Modules' : mod}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Personal Audit Log Table */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="py-14 text-center text-xs text-[#4a554a] space-y-1">
            <Clock className="w-7 h-7 text-[#81c784] mx-auto" />
            <p className="font-bold text-[#171c18]">No Director activity entries match</p>
            <p>Actions performed in orders, inventory, purchases, or returns appear here automatically.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Timestamp</th>
                  <th className="py-3 px-4 font-extrabold">Module</th>
                  <th className="py-3 px-4 font-extrabold">Action</th>
                  <th className="py-3 px-4 font-extrabold">Target ID</th>
                  <th className="py-3 px-4 font-extrabold">Operational Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4 text-[11px] text-[#717a6d] whitespace-nowrap">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'Recorded'}
                    </td>
                    <td className="py-3 px-4 font-bold uppercase text-[10px] text-[#1b5e20]">
                      {entry.module}
                    </td>
                    <td className="py-3 px-4 uppercase text-[10px] font-extrabold text-[#171c18]">
                      {entry.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#4a554a]">
                      {entry.entityId}
                    </td>
                    <td className="py-3 px-4 text-[#171c18]">
                      <div>{entry.summary}</div>
                      {(entry.previousValues || entry.updatedValues) && (
                        <div className="text-[10px] font-mono text-[#717a6d] mt-0.5">
                          {entry.previousValues ? `Before: ${entry.previousValues}` : ''}
                          {entry.previousValues && entry.updatedValues ? ' -> ' : ''}
                          {entry.updatedValues ? `After: ${entry.updatedValues}` : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Own Stock Movements */}
      {ownStockMovements.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e6ebe6] flex items-center gap-2">
            <Boxes className="w-4 h-4 text-[#1b5e20]" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
              Recent Warehouse Stock Movements by You ({ownStockMovements.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-4 font-extrabold">Timestamp</th>
                  <th className="py-2.5 px-4 font-extrabold">Product</th>
                  <th className="py-2.5 px-4 font-extrabold">Type</th>
                  <th className="py-2.5 px-4 font-extrabold">Delta</th>
                  <th className="py-2.5 px-4 font-extrabold">Stock Change</th>
                  <th className="py-2.5 px-4 font-extrabold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {ownStockMovements.slice(0, 25).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 text-[11px] text-[#717a6d] whitespace-nowrap">
                      {m.createdAt ? new Date(m.createdAt).toLocaleString() : 'Recorded'}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-[#171c18]">{m.productName}</td>
                    <td className="py-2.5 px-4 uppercase text-[10px] font-bold text-[#1b5e20]">
                      {m.movementType.replace(/_/g, ' ')}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-extrabold tabular-nums ${
                        m.quantityDelta >= 0 ? 'text-[#1b5e20]' : 'text-[#ba1a1a]'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#4a554a]">
                      {m.previousStock} &rarr; <strong className="text-[#171c18]">{m.newStock}</strong>
                    </td>
                    <td className="py-2.5 px-4 text-[#4a554a]">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
