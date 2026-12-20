import { auth } from './firebase';
import {
  DataProtectionDependencyCheckResult,
  DataProtectionExportRecord,
  DataProtectionModuleKey,
  DataProtectionRecord,
} from './types';

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again to continue.');
  }
  return user.getIdToken();
}

export interface DataProtectionOverviewPayload {
  role: 'owner' | 'director';
  stats: {
    totalActiveRecords: number;
    archivedRecords: number;
    pendingPermanentDeletion: number;
    recentlyRestored: number;
    permanentlyDeleted: number;
    verifiedExports: number;
  };
  moduleCounts: Array<{
    moduleKey: DataProtectionModuleKey;
    label: string;
    activeCount: number;
    archivedCount: number;
    allowPermanentDelete: boolean;
  }>;
  records: DataProtectionRecord[];
  exports: DataProtectionExportRecord[];
  auditEntries: Array<Record<string, unknown>>;
}

export interface ModuleRecordSummary {
  id: string;
  displayName: string;
  recordCode?: string;
  status: string;
  archived: boolean;
  protectionTier: 'eligible' | 'protected' | 'deletion_restricted';
  eligibleForArchive: boolean;
  protectionReason?: string;
  createdAt?: string;
}

async function callApi<T>(method: 'GET' | 'POST', body?: Record<string, unknown>): Promise<T> {
  const token = await getBearerToken();
  const res = await fetch('/api/data-protection', {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status}).`);
  }
  return json;
}

export async function fetchDataProtectionOverview(): Promise<DataProtectionOverviewPayload> {
  return callApi<DataProtectionOverviewPayload>('GET');
}

export async function listModuleRecordsForProtection(
  moduleKey: DataProtectionModuleKey,
  search = '',
  pageLimit = 50
): Promise<{ records: ModuleRecordSummary[]; totalScanned: number }> {
  return callApi('POST', {
    action: 'list_module_records',
    moduleKey,
    search,
    limit: pageLimit,
  });
}

export async function archiveRecordApi(
  moduleKey: DataProtectionModuleKey,
  recordId: string,
  reason: string
): Promise<{ ok: true; alreadyArchived: boolean; record: DataProtectionRecord }> {
  return callApi('POST', {
    action: 'archive',
    moduleKey,
    recordId,
    reason,
  });
}

export async function restoreRecordApi(
  moduleKey: DataProtectionModuleKey,
  recordId: string,
  notes?: string
): Promise<{ ok: true; alreadyRestored: boolean; record: DataProtectionRecord }> {
  return callApi('POST', {
    action: 'restore',
    moduleKey,
    recordId,
    notes: notes || '',
  });
}

export async function checkRecordDependenciesApi(
  moduleKey: DataProtectionModuleKey,
  recordId: string
): Promise<{ result: DataProtectionDependencyCheckResult }> {
  return callApi('POST', {
    action: 'check_dependencies',
    moduleKey,
    recordId,
  });
}

export async function permanentDeleteRecordApi(input: {
  moduleKey: DataProtectionModuleKey;
  recordId: string;
  deletionReason: string;
  confirmationRecordId: string;
  finalConfirm: boolean;
  backupExportId?: string;
}): Promise<{ ok: true; alreadyDeleted: boolean; record: DataProtectionRecord }> {
  return callApi('POST', {
    action: 'permanent_delete',
    ...input,
  });
}

export async function exportBackupApi(input: {
  moduleKey: DataProtectionModuleKey;
  format: 'json' | 'csv';
  includeArchived: boolean;
  purpose?: 'scheduled_backup' | 'pre_deletion_safeguard';
  targetRecordId?: string;
}): Promise<{
  ok: true;
  exportRecord: DataProtectionExportRecord;
  filename: string;
  mimeType: string;
  content: string;
}> {
  return callApi('POST', {
    action: 'export_backup',
    ...input,
  });
}

export function triggerBrowserDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
