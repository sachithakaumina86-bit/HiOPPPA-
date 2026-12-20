'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ARCHIVE_REASON_OPTIONS,
  DATA_PROTECTION_MODULE_LIST,
  DATA_PROTECTION_MODULES,
  PERMANENT_DELETION_REASON_OPTIONS,
} from '@/lib/data-protection-config';
import {
  archiveRecordApi,
  checkRecordDependenciesApi,
  exportBackupApi,
  listModuleRecordsForProtection,
  ModuleRecordSummary,
  permanentDeleteRecordApi,
  restoreRecordApi,
  triggerBrowserDownload,
} from '@/lib/data-protection-service';
import {
  DataProtectionDependencyCheckResult,
  DataProtectionModuleKey,
  DataProtectionRecord,
} from '@/lib/types';

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function StatusPill({ status, tier }: { status: string; tier?: string }) {
  if (status === 'permanently_deleted') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ffdad6]/70 text-[#ba1a1a] text-[10px] font-bold uppercase">
        <Trash2 className="w-3 h-3" />
        Permanently Deleted
      </span>
    );
  }
  if (status === 'archived') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
        <Archive className="w-3 h-3" />
        Archived
      </span>
    );
  }
  if (status === 'restored') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
        <RotateCcw className="w-3 h-3" />
        Restored
      </span>
    );
  }
  if (tier === 'protected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-bold uppercase">
        <Lock className="w-3 h-3" />
        Protected
      </span>
    );
  }
  if (tier === 'deletion_restricted') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-100 text-orange-900 text-[10px] font-bold uppercase">
        <ShieldAlert className="w-3 h-3" />
        Deletion Restricted
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
      <CheckCircle2 className="w-3 h-3" />
      Active
    </span>
  );
}

export function ArchivePickerModal({
  allowedModules,
  onClose,
  onSuccess,
}: {
  allowedModules: DataProtectionModuleKey[];
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [moduleKey, setModuleKey] = useState<DataProtectionModuleKey>(
    allowedModules[0] || 'products'
  );
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ModuleRecordSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ModuleRecordSummary | null>(null);
  const [reasonPreset, setReasonPreset] = useState<string>(ARCHIVE_REASON_OPTIONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      setError(null);
      listModuleRecordsForProtection(moduleKey, search, 80)
        .then((res) => {
          if (active) setRows(res.records.filter((r) => !r.archived));
        })
        .catch((err: Error) => {
          if (active) setError(err.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [moduleKey, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const finalReason =
      reasonPreset === 'Other (specify in notes)'
        ? customReason.trim()
        : customReason.trim()
        ? `${reasonPreset} — ${customReason.trim()}`
        : reasonPreset;
    if (finalReason.length < 3) {
      setError('Please enter a valid archive reason.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await archiveRecordApi(moduleKey, selected.id, finalReason);
      onSuccess(
        res.alreadyArchived
          ? `"${selected.displayName}" was already archived.`
          : `Archived "${selected.displayName}" (${selected.id}). Original ID and history preserved.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between bg-[#f5f7f5]">
          <div className="flex items-center gap-2">
            <Archive className="w-5 h-5 text-[#1b5e20]" />
            <div>
              <h3 className="text-sm font-extrabold text-[#171c18]">Archive an Active Record</h3>
              <p className="text-[11px] text-[#4a554a]">
                Eligible records are hidden from active lists without deleting history.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white">
            <X className="w-4 h-4 text-[#4a554a]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#4a554a] uppercase mb-1">
                Module
              </label>
              <select
                value={moduleKey}
                onChange={(e) => {
                  setModuleKey(e.target.value as DataProtectionModuleKey);
                  setSelected(null);
                }}
                className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs font-semibold"
              >
                {DATA_PROTECTION_MODULE_LIST.filter((m) => allowedModules.includes(m.key)).map(
                  (m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#4a554a] uppercase mb-1">
                Search Active Records
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, SKU, code, or ID..."
                className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-lg bg-[#e8f5e9]/60 border border-[#a5d6a7]/60 px-3 py-2 text-[11px] text-[#1b5e20]">
            <strong>Policy:</strong> {DATA_PROTECTION_MODULES[moduleKey].policyNote}
          </div>

          <div className="border border-[#e6ebe6] rounded-xl overflow-hidden max-h-56 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#4a554a]">Loading records…</div>
            ) : rows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#4a554a]">
                No matching active records found.
              </div>
            ) : (
              <ul className="divide-y divide-[#e6ebe6]">
                {rows.map((row) => {
                  const isSel = selected?.id === row.id;
                  return (
                    <li
                      key={row.id}
                      onClick={() => row.eligibleForArchive && setSelected(row)}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                        !row.eligibleForArchive
                          ? 'bg-slate-50 opacity-75 cursor-not-allowed'
                          : isSel
                          ? 'bg-[#e8f5e9] cursor-pointer'
                          : 'hover:bg-[#f5f7f5] cursor-pointer'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#171c18] truncate">{row.displayName}</div>
                        <div className="text-[11px] text-[#4a554a] font-mono truncate">
                          {row.id}
                          {row.recordCode ? ` · ${row.recordCode}` : ''} · {row.status}
                        </div>
                        {!row.eligibleForArchive && row.protectionReason && (
                          <div className="text-[10px] text-[#ba1a1a] mt-0.5">
                            {row.protectionReason}
                          </div>
                        )}
                      </div>
                      <StatusPill status="active" tier={row.protectionTier} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selected && (
            <div className="space-y-3 pt-2 border-t border-[#e6ebe6]">
              <div className="text-xs font-bold text-[#1b5e20]">
                Selected: {selected.displayName} ({selected.id})
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4a554a] uppercase mb-1">
                  Archive Reason *
                </label>
                <select
                  value={reasonPreset}
                  onChange={(e) => setReasonPreset(e.target.value)}
                  className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs font-semibold mb-2"
                >
                  {ARCHIVE_REASON_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder="Optional additional context (required if 'Other')..."
                  className="w-full rounded-lg border border-[#e6ebe6] bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-3 py-2 text-xs text-[#ba1a1a]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#e6ebe6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selected || busy}
              className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
            >
              {busy ? 'Archiving…' : 'Archive Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RecordDetailModal({
  record,
  auditEntries,
  onClose,
}: {
  record: DataProtectionRecord;
  auditEntries: Array<Record<string, unknown>>;
  onClose: () => void;
}) {
  const relatedAudits = auditEntries.filter(
    (a) => a.entityId === record.recordId && a.entityType === record.moduleKey
  );

  let parsedSnapshot: Record<string, unknown> | null = null;
  if (record.recordSnapshotJson) {
    try {
      parsedSnapshot = JSON.parse(record.recordSnapshotJson) as Record<string, unknown>;
    } catch {
      parsedSnapshot = null;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between bg-[#f5f7f5]">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#171c18] truncate">{record.displayName}</h3>
            <p className="text-[11px] text-[#4a554a] font-mono truncate">
              {record.moduleLabel} · {record.collectionName}/{record.recordId}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white">
            <X className="w-4 h-4 text-[#4a554a]" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={record.status} tier={record.protectionTier} />
            <span className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[10px]">
              Original Status: {record.originalStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#f5f7f5] rounded-xl p-4 border border-[#e6ebe6]">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Archived By</div>
              <div className="font-semibold text-[#171c18]">
                {record.archivedByEmail} ({record.archivedByRole})
              </div>
              <div className="text-[11px] text-[#4a554a]">{formatDateTime(record.archivedAt)}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Archive Reason</div>
              <div className="font-semibold text-[#171c18]">{record.archiveReason}</div>
            </div>
            {record.restoredAt && (
              <div>
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Restored By</div>
                <div className="font-semibold text-[#171c18]">
                  {record.restoredByEmail} ({record.restoredByRole})
                </div>
                <div className="text-[11px] text-[#4a554a]">{formatDateTime(record.restoredAt)}</div>
              </div>
            )}
            {record.deletedAt && (
              <div>
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">
                  Permanently Deleted By
                </div>
                <div className="font-semibold text-[#ba1a1a]">{record.deletedByEmail}</div>
                <div className="text-[11px] text-[#4a554a]">{formatDateTime(record.deletedAt)}</div>
                <div className="text-[11px] text-[#4a554a]">Reason: {record.deletionReason}</div>
              </div>
            )}
          </div>

          {parsedSnapshot && (
            <div>
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] mb-2">
                Archived Record Snapshot (Sanitized)
              </h4>
              <pre className="bg-[#0f1712] text-[#e8f5e9] rounded-xl p-3 text-[11px] overflow-x-auto max-h-56">
                {JSON.stringify(parsedSnapshot, null, 2)}
              </pre>
            </div>
          )}

          <div>
            <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] mb-2 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Activity History ({relatedAudits.length})
            </h4>
            {relatedAudits.length === 0 ? (
              <p className="text-[#4a554a] italic">No linked audit entries loaded.</p>
            ) : (
              <ul className="space-y-2">
                {relatedAudits.map((entry) => (
                  <li
                    key={String(entry.id)}
                    className="p-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <div className="flex justify-between gap-2 font-bold text-[#171c18]">
                      <span>{String(entry.action)}</span>
                      <span className="text-[10px] text-[#717a6d]">
                        {formatDateTime(String(entry.createdAt || ''))}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4a554a] mt-0.5">{String(entry.summary || '')}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RestoreConfirmModal({
  record,
  onClose,
  onSuccess,
}: {
  record: DataProtectionRecord;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await restoreRecordApi(record.moduleKey, record.recordId, notes);
      onSuccess(
        res.alreadyRestored
          ? `"${record.displayName}" was already restored.`
          : `Restored "${record.displayName}" (${record.recordId}) back to "${record.originalStatus}".`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6ebe6] bg-[#e8f5e9]/60 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#1b5e20]">
            <RotateCcw className="w-5 h-5" />
            <h3 className="text-sm font-extrabold">Confirm Record Restoration</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white">
            <X className="w-4 h-4 text-[#4a554a]" />
          </button>
        </div>
        <form onSubmit={handleRestore} className="p-6 space-y-4 text-xs">
          <div className="bg-[#f5f7f5] rounded-xl p-3.5 border border-[#e6ebe6] space-y-1">
            <div className="font-bold text-[#171c18]">{record.displayName}</div>
            <div className="text-[11px] font-mono text-[#4a554a]">
              {record.moduleLabel} · ID: {record.recordId}
            </div>
            <div className="text-[11px] text-[#4a554a]">
              Restores original document to status <strong>{record.originalStatus}</strong>. Stock
              movements, payments, and consumption ledgers are never reversed.
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-[#4a554a] mb-1">
              Restore Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Explain why this record is being restored..."
              className="w-full rounded-lg border border-[#e6ebe6] px-3 py-2 text-xs"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-3 py-2 text-[#ba1a1a]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold text-[#4a554a]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold disabled:opacity-50"
            >
              {busy ? 'Restoring…' : 'Restore Original Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PermanentDeleteWizardModal({
  record,
  onClose,
  onSuccess,
}: {
  record: DataProtectionRecord;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [depResult, setDepResult] = useState<DataProtectionDependencyCheckResult | null>(null);
  const [depLoading, setDepLoading] = useState(true);
  const [backupExportId, setBackupExportId] = useState<string>('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [reasonPreset, setReasonPreset] = useState<string>(PERMANENT_DELETION_REASON_OPTIONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [finalAck, setFinalAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setDepLoading(true);
      checkRecordDependenciesApi(record.moduleKey, record.recordId)
        .then((res) => {
          if (active) setDepResult(res.result);
        })
        .catch((err: Error) => {
          if (active) setError(err.message);
        })
        .finally(() => {
          if (active) setDepLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [record.moduleKey, record.recordId]);

  const blocked =
    depLoading ||
    !depResult ||
    !depResult.eligibleForPermanentDelete ||
    depResult.dependencies.length > 0;

  const finalReason =
    reasonPreset === 'Other (must explain clearly)'
      ? customReason.trim()
      : customReason.trim()
      ? `${reasonPreset} — ${customReason.trim()}`
      : reasonPreset;

  const handleSafeguardExport = async () => {
    setBackupBusy(true);
    setError(null);
    try {
      const res = await exportBackupApi({
        moduleKey: record.moduleKey,
        format: 'json',
        includeArchived: true,
        purpose: 'pre_deletion_safeguard',
        targetRecordId: record.recordId,
      });
      triggerBrowserDownload(res.content, res.filename, res.mimeType);
      setBackupExportId(res.exportRecord.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Safeguard export failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePermanentDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await permanentDeleteRecordApi({
        moduleKey: record.moduleKey,
        recordId: record.recordId,
        deletionReason: finalReason,
        confirmationRecordId: confirmText.trim(),
        finalConfirm: finalAck,
        backupExportId: backupExportId || undefined,
      });
      onSuccess(
        res.alreadyDeleted
          ? `"${record.displayName}" was already permanently deleted.`
          : `Permanently deleted "${record.displayName}" (${record.recordId}). Audit history retained.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permanent deletion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border-2 border-[#ba1a1a]/40 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#ffdad6]/50 border-b border-[#ba1a1a]/25 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#ba1a1a]">
            <ShieldAlert className="w-5 h-5" />
            <div>
              <h3 className="text-sm font-extrabold">Owner Permanent Deletion Control</h3>
              <p className="text-[11px] font-semibold">Step {step} of 4 — Irreversible Action</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white">
            <X className="w-4 h-4 text-[#ba1a1a]" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs">
          {/* Step indicators */}
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((s) => (
              <div
                key={s}
                className={`h-1.5 rounded-full ${
                  s <= step ? 'bg-[#ba1a1a]' : 'bg-[#e6ebe6]'
                }`}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-4 space-y-1.5">
                <div className="font-extrabold text-[#171c18] text-sm">{record.displayName}</div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-[#717a6d]">Module:</span>{' '}
                    <strong>{record.moduleLabel}</strong>
                  </div>
                  <div>
                    <span className="text-[#717a6d]">Record ID:</span>{' '}
                    <strong className="font-mono">{record.recordId}</strong>
                  </div>
                  <div>
                    <span className="text-[#717a6d]">Created:</span>{' '}
                    {formatDateTime(record.recordCreatedAt)}
                  </div>
                  <div>
                    <span className="text-[#717a6d]">Archived:</span>{' '}
                    {formatDateTime(record.archivedAt)}
                  </div>
                </div>
                <div className="text-[11px] text-[#4a554a] pt-1">
                  <span className="text-[#717a6d]">Archive Reason:</span> {record.archiveReason}
                </div>
              </div>

              {depLoading ? (
                <div className="p-4 text-center text-[#4a554a]">
                  Checking live Firestore dependencies…
                </div>
              ) : blocked ? (
                <div className="rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 p-4 space-y-2 text-[#ba1a1a]">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Permanent Deletion Blocked
                  </div>
                  {depResult?.protectionReason && <p>{depResult.protectionReason}</p>}
                  {depResult?.dependencies && depResult.dependencies.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-[11px]">
                      {depResult.dependencies.map((d) => (
                        <li key={d.collection}>
                          <strong>{d.label}:</strong> {d.count} record(s) — {d.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                  {depResult?.safeAlternative && (
                    <p className="text-[11px] text-[#171c18]">
                      <strong>Safe alternative:</strong> {depResult.safeAlternative}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] p-3.5 text-[#1b5e20] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Zero blocking dependencies detected. You may proceed to backup safeguard.
                  </span>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-4 space-y-2">
                <h4 className="font-extrabold text-[#171c18]">
                  Pre-Deletion Safeguard Export (Required)
                </h4>
                <p className="text-[#4a554a]">
                  Download a verified JSON copy of this exact record before deleting it. This
                  creates an immutable record in <code>dataProtectionExports</code>. Store the
                  downloaded file securely.
                </p>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleSafeguardExport()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  {backupBusy ? 'Creating Verified Export…' : 'Download Verified JSON Safeguard'}
                </button>
                {backupExportId && (
                  <div className="text-[11px] text-[#1b5e20] font-semibold flex items-center gap-1.5 pt-1">
                    <CheckCircle2 className="w-4 h-4" />
                    Verified export logged: <span className="font-mono">{backupExportId}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <label className="block text-[11px] font-bold uppercase text-[#4a554a]">
                Select Mandatory Deletion Reason *
              </label>
              <select
                value={reasonPreset}
                onChange={(e) => setReasonPreset(e.target.value)}
                className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs font-semibold"
              >
                {PERMANENT_DELETION_REASON_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Provide clear context for the permanent audit log..."
                className="w-full rounded-lg border border-[#e6ebe6] px-3 py-2 text-xs"
              />
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#ffdad6]/40 border border-[#ba1a1a]/30 p-3.5 text-[#ba1a1a]">
                This permanently removes document{' '}
                <strong className="font-mono">
                  {record.collectionName}/{record.recordId}
                </strong>
                . The permanent audit entry and deletion history remain immutable.
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#171c18] mb-1">
                  Type the exact Record ID to confirm:{' '}
                  <span className="font-mono text-[#ba1a1a]">{record.recordId}</span>
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder={record.recordId}
                  className="w-full rounded-lg border border-[#ba1a1a]/40 px-3 py-2 font-mono text-xs"
                />
              </div>
              <label className="flex items-start gap-2 cursor-pointer text-[11px] text-[#171c18]">
                <input
                  type="checkbox"
                  checked={finalAck}
                  onChange={(e) => setFinalAck(e.target.checked)}
                  className="mt-0.5 accent-[#ba1a1a]"
                />
                <span>
                  I confirm I am the HI OPPA Owner, I have reviewed the record and dependency check,
                  and I want to permanently delete this archived record.
                </span>
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-3 py-2 text-[#ba1a1a]">
              {error}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-[#f5f7f5] border-t border-[#e6ebe6] flex justify-between gap-2">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep((s) => (s - 1) as 1 | 2 | 3 | 4))}
            className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-xs font-bold text-[#4a554a]"
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </button>
          {step < 4 ? (
            <button
              type="button"
              disabled={
                (step === 1 && blocked) ||
                (step === 2 && !backupExportId) ||
                (step === 3 && finalReason.length < 5)
              }
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
              className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !backupExportId || confirmText.trim() !== record.recordId || !finalAck}
              onClick={() => void handlePermanentDelete()}
              className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-red-800 text-white text-xs font-bold disabled:opacity-50"
            >
              {busy ? 'Deleting…' : 'Permanently Delete Record'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
