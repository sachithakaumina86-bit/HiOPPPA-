'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DATA_PROTECTION_MODULE_LIST,
  DATA_PROTECTION_MODULES,
  IMMUTABLE_PROTECTED_LEDGERS,
} from '@/lib/data-protection-config';
import {
  DataProtectionOverviewPayload,
  exportBackupApi,
  fetchDataProtectionOverview,
  triggerBrowserDownload,
} from '@/lib/data-protection-service';
import { DataProtectionModuleKey, DataProtectionRecord } from '@/lib/types';
import {
  ArchivePickerModal,
  PermanentDeleteWizardModal,
  RecordDetailModal,
  RestoreConfirmModal,
  StatusPill,
} from './DataProtectionModals';

type TabKey = 'overview' | 'archive' | 'restore' | 'deletion' | 'history' | 'backup';

const PAGE_SIZE = 12;

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function DataProtectionModule() {
  const { role, hasPermission } = useAdminAuth();
  const isOwner = role === 'owner';

  const [tab, setTab] = useState<TabKey>('overview');
  const [data, setData] = useState<DataProtectionOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [detailRecord, setDetailRecord] = useState<DataProtectionRecord | null>(null);
  const [restoreRecord, setRestoreRecord] = useState<DataProtectionRecord | null>(null);
  const [deleteRecord, setDeleteRecord] = useState<DataProtectionRecord | null>(null);

  // Backup export state
  const [exportModule, setExportModule] = useState<DataProtectionModuleKey>('products');
  const [exportFormat, setExportFormat] = useState<'json' | 'csv'>('json');
  const [exportIncludeArchived, setExportIncludeArchived] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchDataProtectionOverview();
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Data Protection data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchDataProtectionOverview()
      .then((payload) => {
        if (active) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load Data Protection data.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
    void loadOverview();
  };

  const allowedArchiveModules = useMemo<DataProtectionModuleKey[]>(() => {
    if (isOwner) return DATA_PROTECTION_MODULE_LIST.map((m) => m.key);
    return DATA_PROTECTION_MODULE_LIST.filter(
      (m) =>
        hasPermission(m.permissionModuleKey, 'edit') ||
        hasPermission(m.permissionModuleKey, 'delete')
    ).map((m) => m.key);
  }, [hasPermission, isOwner]);

  const allowedExportModules = useMemo<DataProtectionModuleKey[]>(() => {
    if (isOwner) return DATA_PROTECTION_MODULE_LIST.map((m) => m.key);
    if (!hasPermission('dataProtection', 'export')) return [];
    return DATA_PROTECTION_MODULE_LIST.filter(
      (m) => m.allowDirectorExport && hasPermission(m.permissionModuleKey, 'view')
    ).map((m) => m.key);
  }, [hasPermission, isOwner]);

  const canRestore = useCallback(
    (rec: DataProtectionRecord) => {
      if (isOwner) return true;
      const policy = DATA_PROTECTION_MODULES[rec.moduleKey];
      if (!policy) return false;
      return (
        hasPermission(policy.permissionModuleKey, 'edit') ||
        hasPermission(policy.permissionModuleKey, 'create')
      );
    },
    [hasPermission, isOwner]
  );

  const records = useMemo(() => data?.records || [], [data]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const actorQ = actorFilter.trim().toLowerCase();
    return records.filter((r) => {
      if (tab === 'restore' && r.status !== 'archived') return false;
      if (tab === 'deletion' && r.status !== 'archived' && r.status !== 'permanently_deleted') {
        return false;
      }
      if (moduleFilter !== 'all' && r.moduleKey !== moduleFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (dateFilter && !(r.archivedAt || '').startsWith(dateFilter)) return false;
      if (actorQ && !(r.archivedByEmail || '').toLowerCase().includes(actorQ)) return false;
      if (q) {
        const hay = `${r.displayName} ${r.recordId} ${r.recordCode || ''} ${r.archiveReason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [actorFilter, dateFilter, moduleFilter, records, search, statusFilter, tab]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const filteredAudits = useMemo(() => {
    const list = data?.auditEntries || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((entry) =>
      `${entry.action || ''} ${entry.entityType || ''} ${entry.entityId || ''} ${entry.actorEmail || ''} ${entry.summary || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [data?.auditEntries, search]);

  const handleRunExport = async () => {
    setExportBusy(true);
    setError(null);
    setLastExportMsg(null);
    try {
      const res = await exportBackupApi({
        moduleKey: exportModule,
        format: exportFormat,
        includeArchived: exportIncludeArchived,
        purpose: 'scheduled_backup',
      });
      triggerBrowserDownload(res.content, res.filename, res.mimeType);
      setLastExportMsg(
        `Verified ${exportFormat.toUpperCase()} export downloaded (${res.exportRecord.recordCount} records · SHA-256: ${res.exportRecord.checksumSha256.slice(0, 12)}…).`
      );
      void loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; ownerOnly?: boolean }> = [
    { key: 'overview', label: 'Overview', icon: ShieldCheck },
    { key: 'archive', label: 'Archive Management', icon: Archive },
    { key: 'restore', label: 'Restore Management', icon: RotateCcw },
    { key: 'deletion', label: 'Permanent Deletion', icon: Trash2, ownerOnly: true },
    { key: 'history', label: 'Activity / Audit History', icon: Activity },
    { key: 'backup', label: 'Backup & Export', icon: Download },
  ];

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl bg-[#e8f5e9] border border-[#81c784] px-4 py-3 text-xs font-bold text-[#1b5e20] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 px-4 py-3 text-xs font-bold text-[#ba1a1a] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-3 py-1 rounded bg-white text-[#ba1a1a] border border-[#ba1a1a]/20"
          >
            Retry
          </button>
        </div>
      )}

      {/* Header Action Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs
            .filter((t) => !t.ownerOnly || isOwner)
            .map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setTab(t.key);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? t.key === 'deletion'
                        ? 'bg-[#ba1a1a] text-white'
                        : 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] text-[#171c18] hover:bg-[#e8f5e9]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
        </div>

        <div className="flex items-center gap-2">
          {allowedArchiveModules.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchiveModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Archive Record</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-xs font-bold text-[#171c18]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Status Banner */}
          <div className="rounded-2xl bg-[#1b5e20] text-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-8 h-8 text-[#94f990] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-extrabold">
                  Data Protection Status: Active Safeguards Enforced
                </h2>
                <p className="text-xs text-white/85 mt-1 leading-relaxed max-w-3xl">
                  Archive-before-delete protection, immutable audit trails, dependency validation,
                  and strict Owner-only permanent deletion are enabled across HI OPPA ERP. Automated
                  managed Firestore PITR/scheduled backups require Firebase Blaze/Cloud IAM tooling;
                  use the verified JSON/CSV Backup &amp; Export center below for point-in-time
                  module copies.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold uppercase shrink-0">
              {isOwner ? 'Owner Full Control' : 'Director Scoped Access'}
            </span>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            {[
              { label: 'Active Records', val: stats?.totalActiveRecords ?? 0, icon: Database },
              { label: 'Archived Records', val: stats?.archivedRecords ?? 0, icon: Archive },
              {
                label: 'Pending Deletion',
                val: stats?.pendingPermanentDeletion ?? 0,
                icon: ShieldAlert,
              },
              { label: 'Recently Restored', val: stats?.recentlyRestored ?? 0, icon: RotateCcw },
              { label: 'Permanently Deleted', val: stats?.permanentlyDeleted ?? 0, icon: Trash2 },
              { label: 'Verified Exports', val: stats?.verifiedExports ?? 0, icon: Download },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div
                  key={k.label}
                  className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[#388e3c]">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#4a554a]">
                      {k.label}
                    </span>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#171c18] tabular-nums">
                    {loading ? '—' : k.val.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Module Counts & Protected Ledgers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#e6ebe6] bg-[#f5f7f5]">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Managed Modules (Live Firestore Counts)
                </h3>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#e6ebe6]">
                {(data?.moduleCounts || []).map((m) => (
                  <div
                    key={m.moduleKey}
                    className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#171c18]">{m.label}</div>
                      <div className="text-[10px] text-[#717a6d]">
                        {m.allowPermanentDelete
                          ? 'Archive + Owner Delete (when dependency-free)'
                          : 'Deletion Restricted / Protected'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] font-bold text-[10px]">
                        {m.activeCount} active
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                        {m.archivedCount} archived
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#e6ebe6] bg-[#f5f7f5]">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Immutable Protected Ledgers
                </h3>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#e6ebe6]">
                {IMMUTABLE_PROTECTED_LEDGERS.map((l) => (
                  <div key={l.collectionName} className="px-5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#171c18]">{l.label}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-bold uppercase">
                        <Lock className="w-3 h-3" />
                        Protected
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4a554a] mt-0.5">{l.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Activity Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {[
              {
                title: 'Recent Archive Activities',
                items: records.filter((r) => r.status === 'archived').slice(0, 5),
                empty: 'No archived records yet.',
                dateOf: (r: DataProtectionRecord) => r.archivedAt,
              },
              {
                title: 'Recent Restore Activities',
                items: records.filter((r) => r.status === 'restored').slice(0, 5),
                empty: 'No restored records yet.',
                dateOf: (r: DataProtectionRecord) => r.restoredAt,
              },
              {
                title: 'Permanent Deletion History',
                items: records.filter((r) => r.status === 'permanently_deleted').slice(0, 5),
                empty: 'No permanent deletions recorded.',
                dateOf: (r: DataProtectionRecord) => r.deletedAt,
              },
            ].map((panel) => (
              <div
                key={panel.title}
                className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[#e6ebe6] bg-[#f5f7f5]">
                  <h3 className="text-xs font-extrabold text-[#171c18]">{panel.title}</h3>
                </div>
                {panel.items.length === 0 ? (
                  <p className="p-5 text-xs text-[#4a554a] italic text-center">{panel.empty}</p>
                ) : (
                  <ul className="divide-y divide-[#e6ebe6]">
                    {panel.items.map((r) => (
                      <li key={r.id} className="px-4 py-2.5 text-xs">
                        <div className="font-bold text-[#171c18] truncate">{r.displayName}</div>
                        <div className="text-[10px] text-[#4a554a] flex justify-between gap-2 mt-0.5">
                          <span>{r.moduleLabel}</span>
                          <span>{fmtDate(panel.dateOf(r))}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ARCHIVE / RESTORE / DELETION TABLE TABS */}
      {(tab === 'archive' || tab === 'restore' || tab === 'deletion') && (
        <div className="space-y-4">
          {tab === 'deletion' && (
            <div className="rounded-xl bg-[#ffdad6]/45 border border-[#ba1a1a]/30 p-4 text-xs text-[#ba1a1a] flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <strong>Owner-Only Permanent Deletion Zone:</strong> Only eligible archived records
                without unresolved dependencies may be permanently deleted. Active records must be
                archived first. Bulk permanent deletion is intentionally disabled.
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, ID, code, or reason..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] text-xs"
              />
            </div>
            <select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs font-semibold"
            >
              <option value="all">All Modules</option>
              {DATA_PROTECTION_MODULE_LIST.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            {tab === 'archive' ? (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="archived">Archived</option>
                <option value="restored">Restored</option>
                <option value="permanently_deleted">Permanently Deleted</option>
              </select>
            ) : (
              <input
                type="text"
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Archived by email..."
                className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs"
              />
            )}
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs"
            />
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase tracking-wider text-[#4a554a]">
                  <tr>
                    <th className="px-4 py-3">Record</th>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Archive Reason</th>
                    <th className="px-4 py-3">Archived By / Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#4a554a]">
                        Loading records…
                      </td>
                    </tr>
                  ) : pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#4a554a] italic">
                        No records match the current filter.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((rec) => (
                      <tr key={rec.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#171c18]">{rec.displayName}</div>
                          <div className="text-[10px] font-mono text-[#717a6d]">
                            {rec.recordId}
                            {rec.recordCode ? ` · ${rec.recordCode}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#4a554a]">{rec.moduleLabel}</td>
                        <td className="px-4 py-3">
                          <StatusPill status={rec.status} tier={rec.protectionTier} />
                        </td>
                        <td className="px-4 py-3 max-w-[220px] truncate text-[#4a554a]">
                          {rec.archiveReason}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[#4a554a]">
                          <div>{rec.archivedByEmail}</div>
                          <div className="text-[10px] text-[#717a6d]">{fmtDate(rec.archivedAt)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailRecord(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] font-bold text-[#171c18]"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </button>
                            {rec.status === 'archived' && canRestore(rec) && tab !== 'deletion' && (
                              <button
                                type="button"
                                onClick={() => setRestoreRecord(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#e8f5e9] hover:bg-[#c8e6c9] font-bold text-[#1b5e20]"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restore
                              </button>
                            )}
                            {isOwner &&
                              tab === 'deletion' &&
                              rec.status === 'archived' && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteRecord(rec)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ba1a1a] hover:bg-red-800 font-bold text-white"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete…
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-[#e6ebe6] flex items-center justify-between text-xs">
                <span className="text-[#4a554a]">
                  Showing page {safePage} of {totalPages} ({filteredRecords.length} total)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-[#e6ebe6] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded border border-[#e6ebe6] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AUDIT HISTORY TAB */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search audit action, module, record ID, or actor email..."
              className="w-full max-w-md px-3 py-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] text-xs"
            />
          </div>
          <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase tracking-wider text-[#4a554a]">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Module / ID</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {filteredAudits.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-[#4a554a] italic">
                        No Data Protection audit entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredAudits.map((entry) => (
                      <tr key={String(entry.id)}>
                        <td className="px-4 py-3 text-[11px] whitespace-nowrap text-[#4a554a]">
                          {fmtDate(String(entry.createdAt || ''))}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-[#1b5e20]">
                          {String(entry.action || '')}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {String(entry.entityType || '')} / {String(entry.entityId || '')}
                        </td>
                        <td className="px-4 py-3 text-[11px]">
                          {String(entry.actorEmail || '')}{' '}
                          <span className="text-[#717a6d]">({String(entry.actorRole || '')})</span>
                        </td>
                        <td className="px-4 py-3 text-[#4a554a]">{String(entry.summary || '')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* BACKUP & EXPORT TAB */}
      {tab === 'backup' && (
        <div className="space-y-6">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1">
            <div className="font-extrabold">Backup Copy &amp; Security Notice</div>
            <p>
              Exported JSON and CSV files are point-in-time <strong>module backup copies</strong>,
              not a full automated Cloud Firestore database snapshot or one-click restore image.
              Store downloaded files securely and restrict access. Automated scheduled database
              backups require Firebase Blaze/Google Cloud backup configuration.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-4">
            <h3 className="text-sm font-extrabold text-[#171c18]">Create Verified Backup Export</h3>
            {allowedExportModules.length === 0 ? (
              <p className="text-xs text-[#4a554a]">
                You do not have export permission for Data Protection backups.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end text-xs">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#4a554a] mb-1">
                    Module
                  </label>
                  <select
                    value={exportModule}
                    onChange={(e) => setExportModule(e.target.value as DataProtectionModuleKey)}
                    className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 font-semibold"
                  >
                    {DATA_PROTECTION_MODULE_LIST.filter((m) =>
                      allowedExportModules.includes(m.key)
                    ).map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#4a554a] mb-1">
                    Format
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setExportFormat('json')}
                      className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg border font-bold ${
                        exportFormat === 'json'
                          ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                          : 'bg-[#f5f7f5] text-[#171c18] border-[#e6ebe6]'
                      }`}
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportFormat('csv')}
                      className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg border font-bold ${
                        exportFormat === 'csv'
                          ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                          : 'bg-[#f5f7f5] text-[#171c18] border-[#e6ebe6]'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      CSV
                    </button>
                  </div>
                </div>
                <label className="flex items-center gap-2 py-2 cursor-pointer font-semibold text-[#171c18]">
                  <input
                    type="checkbox"
                    checked={exportIncludeArchived}
                    onChange={(e) => setExportIncludeArchived(e.target.checked)}
                    className="accent-[#1b5e20]"
                  />
                  Include archived records
                </label>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => void handleRunExport()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  {exportBusy ? 'Generating…' : 'Export & Download'}
                </button>
              </div>
            )}

            {lastExportMsg && (
              <div className="rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] px-3 py-2 text-xs text-[#1b5e20] font-semibold">
                {lastExportMsg}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e6ebe6] bg-[#f5f7f5]">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Verified Export History
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase text-[#4a554a]">
                  <tr>
                    <th className="px-4 py-3">Export Date</th>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Format / Purpose</th>
                    <th className="px-4 py-3">Records</th>
                    <th className="px-4 py-3">Checksum</th>
                    <th className="px-4 py-3">Exported By</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {(data?.exports || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#4a554a] italic">
                        No backup exports recorded yet.
                      </td>
                    </tr>
                  ) : (
                    (data?.exports || []).map((exp) => (
                      <tr key={exp.id}>
                        <td className="px-4 py-2.5 text-[11px] whitespace-nowrap">
                          {fmtDate(exp.createdAt)}
                        </td>
                        <td className="px-4 py-2.5 font-bold">{exp.moduleLabel}</td>
                        <td className="px-4 py-2.5 uppercase text-[10px]">
                          {exp.format} · {exp.purpose.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{exp.recordCount}</td>
                        <td className="px-4 py-2.5 font-mono text-[10px]">
                          {exp.checksumSha256.slice(0, 16)}…
                        </td>
                        <td className="px-4 py-2.5 text-[11px]">{exp.exportedByEmail}</td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                            {exp.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showArchiveModal && (
        <ArchivePickerModal
          allowedModules={allowedArchiveModules}
          onClose={() => setShowArchiveModal(false)}
          onSuccess={showToast}
        />
      )}
      {detailRecord && (
        <RecordDetailModal
          record={detailRecord}
          auditEntries={data?.auditEntries || []}
          onClose={() => setDetailRecord(null)}
        />
      )}
      {restoreRecord && (
        <RestoreConfirmModal
          record={restoreRecord}
          onClose={() => setRestoreRecord(null)}
          onSuccess={showToast}
        />
      )}
      {isOwner && deleteRecord && (
        <PermanentDeleteWizardModal
          record={deleteRecord}
          onClose={() => setDeleteRecord(null)}
          onSuccess={showToast}
        />
      )}
    </div>
  );
}
