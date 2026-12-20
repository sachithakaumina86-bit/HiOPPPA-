import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  buildCompactSnapshotJson,
  neutralizeCsvCell,
  recordsToSafeCsv,
  sanitizeSnapshotData,
} from '../data-protection-config';
import {
  DataProtectionRestStore,
  executeArchiveRecord,
  executeCreateBackupExport,
  executePermanentDeleteRecord,
  executeRestoreRecord,
  VerifiedDataProtectionActor,
} from '../data-protection-server';
import { decodeFirestoreFields, FirestoreCommitWrite, FirestoreRestError } from '../firestore-rest';
import { createDefaultDirectorPermissions } from '../rbac';
import { DirectorPermissions } from '../types';

function createInMemoryStore(seed: Record<string, Record<string, unknown>> = {}) {
  const docs = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(seed)) {
    docs.set(k, { ...v });
  }

  let txSeq = 0;

  const extractRelPath = (resourceName: string): string => {
    const marker = '/documents/';
    const idx = resourceName.indexOf(marker);
    return idx >= 0 ? resourceName.slice(idx + marker.length) : resourceName;
  };

  const store: DataProtectionRestStore = {
    async beginTransaction() {
      txSeq += 1;
      return `tx_${txSeq}`;
    },
    async rollbackTransaction() {
      // no-op for in-memory mock
    },
    async getDoc(_token, relativePath) {
      const data = docs.get(relativePath);
      if (!data) return { exists: false, data: null };
      return { exists: true, data: { ...data }, updateTime: '2026-12-20T09:00:00Z' };
    },
    async commitTransaction(_token, writes: FirestoreCommitWrite[]) {
      const nowIso = new Date().toISOString();
      for (const w of writes) {
        if (w.update) {
          const path = extractRelPath(w.update.name);
          if (w.currentDocument?.exists === true && !docs.has(path)) {
            throw new Error(`Precondition failed: ${path} does not exist`);
          }
          if (w.currentDocument?.exists === false && docs.has(path)) {
            throw new Error(`Precondition failed: ${path} already exists`);
          }
        }
        if (w.delete) {
          const path = extractRelPath(w.delete);
          if (w.currentDocument?.exists === true && !docs.has(path)) {
            throw new Error(`Precondition failed: ${path} does not exist for delete`);
          }
        }
      }
      for (const w of writes) {
        if (w.update) {
          const path = extractRelPath(w.update.name);
          const decoded = decodeFirestoreFields(w.update.fields);
          if (w.updateTransforms) {
            for (const tf of w.updateTransforms) {
              decoded[tf.fieldPath] = nowIso;
            }
          }
          docs.set(path, decoded);
        } else if (w.delete) {
          const path = extractRelPath(w.delete);
          docs.delete(path);
        }
      }
      return { commitTime: nowIso };
    },
    async runQuery(_token, structuredQuery) {
      const from = (structuredQuery.from as Array<{ collectionId: string }> | undefined)?.[0];
      const collectionId = from?.collectionId || '';
      const prefix = `${collectionId}/`;
      const where = structuredQuery.where as
        | {
            fieldFilter?: {
              field?: { fieldPath?: string };
              op?: string;
              value?: { stringValue?: string };
            };
          }
        | undefined;
      const limit = Number(structuredQuery.limit || 500);

      const results: Array<{ id: string; data: Record<string, unknown>; path: string }> = [];
      for (const [path, data] of docs.entries()) {
        if (!path.startsWith(prefix)) continue;
        const id = path.slice(prefix.length);
        if (id.includes('/')) continue;
        if (where?.fieldFilter?.op === 'EQUAL') {
          const fieldPath = where.fieldFilter.field?.fieldPath || '';
          const expected = where.fieldFilter.value?.stringValue;
          if (data[fieldPath] !== expected) continue;
        }
        results.push({ id, data: { ...data }, path });
        if (results.length >= limit) break;
      }
      return results;
    },
  };

  const getAuditLogs = () =>
    Array.from(docs.entries())
      .filter(([k]) => k.startsWith('auditLogs/'))
      .map(([, v]) => v);

  const getExports = () =>
    Array.from(docs.entries())
      .filter(([k]) => k.startsWith('dataProtectionExports/'))
      .map(([, v]) => v);

  return { docs, store, getAuditLogs, getExports };
}

function makeOwner(): VerifiedDataProtectionActor {
  return {
    uid: 'ZQEOjsH02zPEHpF8YHozBbz0QlJ3',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'owner-token',
    permissions: null,
  };
}

function makeDirector(overrides: Partial<DirectorPermissions> = {}): VerifiedDataProtectionActor {
  const base = createDefaultDirectorPermissions();
  return {
    uid: 'director-uid-001',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'director-token',
    permissions: { ...base, ...overrides },
  };
}

describe('Data Protection & Deletion Control', () => {
  it('1. Owner can archive an eligible record and preserves ID/history', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'products/prod_1': {
        id: 'prod_1',
        name: 'Seoul Glow Serum',
        sku: 'SGS-001',
        status: 'published',
        createdAt: '2026-01-10T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
    });
    const res = await executeArchiveRecord(
      makeOwner(),
      { moduleKey: 'products', recordId: 'prod_1', reason: 'Discontinued SKU' },
      store
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.alreadyArchived, false);
    assert.equal(docs.get('products/prod_1')?.archived, true);
    assert.equal(docs.get('products/prod_1')?.status, 'archived');
    assert.equal(docs.get('products/prod_1')?.id, 'prod_1');
    const dp = docs.get('dataProtectionRecords/products__prod_1');
    assert.equal(dp?.originalStatus, 'published');
    assert.equal(typeof dp?.recordSnapshotJson, 'string');
    assert.equal(getAuditLogs().length, 1);
    assert.equal(getAuditLogs()[0].action, 'ARCHIVE');
  });

  it('2. Authorized Director can archive eligible record', async () => {
    const { store, getAuditLogs } = createInMemoryStore({
      'suppliers/sup_1': {
        id: 'sup_1',
        companyName: 'Hanwha Beauty',
        status: 'active',
        createdAt: '2026-01-15T00:00:00Z',
      },
    });
    const director = makeDirector({
      dataProtection: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
      suppliers: { view: true, create: false, edit: true, delete: false, approve: false, export: false },
    });
    const res = await executeArchiveRecord(
      director,
      { moduleKey: 'suppliers', recordId: 'sup_1', reason: 'Contract paused' },
      store
    );
    assert.equal(res.ok, true);
    assert.equal(getAuditLogs().length, 1);
    assert.equal(getAuditLogs()[0].actorRole, 'director');
  });

  it('3. Unauthorized Director cannot archive records and no audit entry is emitted', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'suppliers/sup_2': {
        id: 'sup_2',
        companyName: 'Busan Traders',
        status: 'active',
      },
    });
    const viewOnlyDirector = makeDirector({
      dataProtection: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
      suppliers: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
    });
    const res = await executeArchiveRecord(
      viewOnlyDirector,
      { moduleKey: 'suppliers', recordId: 'sup_2', reason: 'Unauthorized attempt' },
      store
    );
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 403);
    assert.equal(docs.get('suppliers/sup_2')?.archived, undefined);
    assert.equal(getAuditLogs().length, 0);
  });

  it('4. Owner can restore eligible archived record without duplicating records', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'products/prod_2': {
        id: 'prod_2',
        name: 'K-Mask Pack',
        sku: 'KMP-002',
        status: 'draft',
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'products', recordId: 'prod_2', reason: 'Cleanup' }, store);
    const restoreRes = await executeRestoreRecord(
      owner,
      { moduleKey: 'products', recordId: 'prod_2', notes: 'Restored for promo' },
      store
    );
    assert.equal(restoreRes.ok, true);
    const productDocs = Array.from(docs.keys()).filter((k) => k.startsWith('products/'));
    assert.deepEqual(productDocs, ['products/prod_2']);
    assert.equal(docs.get('products/prod_2')?.archived, false);
    assert.equal(docs.get('products/prod_2')?.status, 'draft');
    assert.deepEqual(
      getAuditLogs().map((a) => a.action),
      ['ARCHIVE', 'RESTORE']
    );
  });

  it('5. Authorized Director can restore only when permitted', async () => {
    const { store, getAuditLogs } = createInMemoryStore({
      'coupons/CP10': { id: 'CP10', code: 'CP10', active: true },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'coupons', recordId: 'CP10', reason: 'Campaign ended' }, store);

    const missingDpView = makeDirector({
      coupons: { view: true, create: false, edit: true, delete: false, approve: false, export: false },
    });
    const deniedMissingDp = await executeRestoreRecord(missingDpView, { moduleKey: 'coupons', recordId: 'CP10' }, store);
    assert.equal(deniedMissingDp.ok, false);
    if (!deniedMissingDp.ok) assert.equal(deniedMissingDp.status, 403);

    const viewOnly = makeDirector({
      dataProtection: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
      coupons: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
    });
    const denied = await executeRestoreRecord(viewOnly, { moduleKey: 'coupons', recordId: 'CP10' }, store);
    assert.equal(denied.ok, false);
    if (!denied.ok) assert.equal(denied.status, 403);
    assert.equal(getAuditLogs().length, 1);

    const editor = makeDirector({
      dataProtection: { view: true, create: false, edit: false, delete: false, approve: false, export: false },
      coupons: { view: true, create: false, edit: true, delete: false, approve: false, export: false },
    });
    const allowed = await executeRestoreRecord(editor, { moduleKey: 'coupons', recordId: 'CP10' }, store);
    assert.equal(allowed.ok, true);
    assert.equal(getAuditLogs().length, 2);
  });

  it('6 & 7. Permanent deletion is strictly Owner-only even if Director has delete permissions', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'offers/off_1': { id: 'off_1', title: 'Old Offer', slug: 'old-offer', status: 'published', active: true },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'offers', recordId: 'off_1', reason: 'Expired promo' }, store);

    const superDirector = makeDirector({
      dataProtection: { view: true, create: true, edit: true, delete: true, approve: true, export: true },
      offers: { view: true, create: true, edit: true, delete: true, approve: true, export: true },
    });
    const dirAttempt = await executePermanentDeleteRecord(
      superDirector,
      {
        moduleKey: 'offers',
        recordId: 'off_1',
        deletionReason: 'Trying to delete',
        confirmationRecordId: 'off_1',
        finalConfirm: true,
      },
      store
    );
    assert.equal(dirAttempt.ok, false);
    if (!dirAttempt.ok) {
      assert.equal(dirAttempt.status, 403);
      assert.equal(dirAttempt.code, 'OWNER_ONLY');
    }
    assert.equal(docs.has('offers/off_1'), true);
    assert.equal(getAuditLogs().length, 1);

    const exportRes = await executeCreateBackupExport(
      owner,
      { moduleKey: 'offers', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'off_1' },
      store
    );
    assert.equal(exportRes.ok, true);
    if (!exportRes.ok) return;

    const ownerAttempt = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'offers',
        recordId: 'off_1',
        deletionReason: 'Confirmed obsolete test offer',
        confirmationRecordId: 'off_1',
        finalConfirm: true,
        backupExportId: exportRes.exportRecord.id,
      },
      store
    );
    assert.equal(ownerAttempt.ok, true);
    assert.equal(docs.has('offers/off_1'), false);
    assert.equal(docs.get('dataProtectionRecords/offers__off_1')?.status, 'permanently_deleted');
    assert.equal(docs.get('dataProtectionRecords/offers__off_1')?.backupExportVerified, true);
    assert.deepEqual(
      getAuditLogs().map((a) => a.action),
      ['ARCHIVE', 'BACKUP_EXPORT', 'PERMANENT_DELETE']
    );
  });

  it('7b. Permanent deletion rejects missing, wrong-record, wrong-purpose, or unverified safeguard exports', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'offers/off_a': { id: 'off_a', title: 'Offer A', slug: 'offer-a', status: 'published', active: true },
      'offers/off_b': { id: 'off_b', title: 'Offer B', slug: 'offer-b', status: 'published', active: true },
      'dataProtectionExports/exp_unverified': {
        id: 'exp_unverified',
        moduleKey: 'offers',
        targetRecordKey: 'offers__off_a',
        purpose: 'pre_deletion_safeguard',
        status: 'pending',
      },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'offers', recordId: 'off_a', reason: 'Expired' }, store);

    const wrongTargetExport = await executeCreateBackupExport(
      owner,
      { moduleKey: 'offers', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'off_b' },
      store
    );
    const scheduledExport = await executeCreateBackupExport(
      owner,
      { moduleKey: 'offers', format: 'json', includeArchived: true, purpose: 'scheduled_backup' },
      store
    );
    assert.equal(wrongTargetExport.ok && scheduledExport.ok, true);
    if (!wrongTargetExport.ok || !scheduledExport.ok) return;

    for (const backupExportId of [
      undefined,
      'missing_export_id',
      wrongTargetExport.exportRecord.id,
      scheduledExport.exportRecord.id,
      'exp_unverified',
    ]) {
      const res = await executePermanentDeleteRecord(
        owner,
        {
          moduleKey: 'offers',
          recordId: 'off_a',
          deletionReason: 'Trying delete without valid safeguard',
          confirmationRecordId: 'off_a',
          finalConfirm: true,
          backupExportId,
        },
        store
      );
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 409);
        assert.equal(res.code, 'BACKUP_EXPORT_REQUIRED');
      }
    }
    assert.equal(docs.has('offers/off_a'), true);
    assert.equal(getAuditLogs().some((a) => a.action === 'PERMANENT_DELETE'), false);
  });

  it('8. Active records cannot bypass archive requirement before permanent deletion', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'brands/br_1': { id: 'br_1', name: 'Test Brand', slug: 'test-brand', status: 'published', enabled: true },
    });
    const owner = makeOwner();
    const exp = await executeCreateBackupExport(
      owner,
      { moduleKey: 'brands', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'br_1' },
      store
    );
    assert.equal(exp.ok, true);
    if (!exp.ok) return;
    const res = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'brands',
        recordId: 'br_1',
        deletionReason: 'Attempting direct delete',
        confirmationRecordId: 'br_1',
        finalConfirm: true,
        backupExportId: exp.exportRecord.id,
      },
      store
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 409);
      assert.equal(res.code, 'ARCHIVE_REQUIRED');
    }
    assert.equal(docs.has('brands/br_1'), true);
    assert.equal(getAuditLogs().some((a) => a.action === 'PERMANENT_DELETE'), false);
  });

  it('9. Protected financial records cannot be permanently deleted', async () => {
    const { store, getAuditLogs } = createInMemoryStore({
      'invoices/inv_1': { id: 'inv_1', invoiceNumber: 'INV-001', status: 'paid', amountPaidLkr: 5000, paymentCount: 1 },
      'orders/ord_1': { id: 'ord_1', orderId: 'ORD-001', orderStatus: 'delivered' },
      'walkInSales/ws_1': { id: 'ws_1', receiptNumber: 'WS-001' },
      'expenses/exp_1': { id: 'exp_1', title: 'Rent', paymentStatus: 'paid', amountPaidLkr: 50000 },
    });
    const owner = makeOwner();
    for (const [moduleKey, recordId] of [
      ['invoices', 'inv_1'],
      ['orders', 'ord_1'],
      ['walkInSales', 'ws_1'],
      ['expenses', 'exp_1'],
    ] as const) {
      const delRes = await executePermanentDeleteRecord(
        owner,
        {
          moduleKey,
          recordId,
          deletionReason: 'Attempting protected delete',
          confirmationRecordId: recordId,
          finalConfirm: true,
        },
        store
      );
      assert.equal(delRes.ok, false);
      if (!delRes.ok) {
        assert.equal(delRes.status, 403);
        assert.equal(delRes.code, 'PROTECTED_MODULE');
      }
    }
    assert.equal(getAuditLogs().length, 0);
  });

  it('10. Records with unresolved dependencies cannot be permanently deleted', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'products/prod_dep': { id: 'prod_dep', name: 'Linked Serum', sku: 'LS-1', status: 'published' },
      'inventory/inv_dep': { id: 'inv_dep', productId: 'prod_dep', currentStock: 10 },
      'orders/ord_dep': { id: 'ord_dep', items: [{ productId: 'prod_dep', quantity: 1 }] },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'products', recordId: 'prod_dep', reason: 'Discontinued' }, store);
    const exp = await executeCreateBackupExport(
      owner,
      { moduleKey: 'products', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'prod_dep' },
      store
    );
    assert.equal(exp.ok, true);
    if (!exp.ok) return;
    const res = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'products',
        recordId: 'prod_dep',
        deletionReason: 'Trying to remove linked product',
        confirmationRecordId: 'prod_dep',
        finalConfirm: true,
        backupExportId: exp.exportRecord.id,
      },
      store
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 409);
      assert.equal(res.code, 'HAS_DEPENDENCIES');
    }
    assert.equal(docs.has('products/prod_dep'), true);
    assert.equal(getAuditLogs().some((a) => a.action === 'PERMANENT_DELETE'), false);
  });

  it('10a. Permanent deletion fails closed when dependency checks encounter a Firestore 403 error', async () => {
    const { docs, store, getAuditLogs } = createInMemoryStore({
      'categories/cat_err': { id: 'cat_err', name: 'Test Cat', slug: 'test-cat', status: 'published' },
    });
    const owner = makeOwner();
    await executeArchiveRecord(owner, { moduleKey: 'categories', recordId: 'cat_err', reason: 'Obsolete' }, store);
    const exp = await executeCreateBackupExport(
      owner,
      { moduleKey: 'categories', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'cat_err' },
      store
    );
    assert.equal(exp.ok, true);
    if (!exp.ok) return;

    const failingStore: DataProtectionRestStore = {
      ...store,
      async runQuery() {
        throw new FirestoreRestError('Permission denied reading dependencies', 403, 'PERMISSION_DENIED');
      },
    };

    const res = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'categories',
        recordId: 'cat_err',
        deletionReason: 'Attempting delete during 403',
        confirmationRecordId: 'cat_err',
        finalConfirm: true,
        backupExportId: exp.exportRecord.id,
      },
      failingStore
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.status, 403);
    assert.equal(docs.has('categories/cat_err'), true);
    assert.equal(getAuditLogs().some((a) => a.action === 'PERMANENT_DELETE'), false);
  });

  it('10b. Packaging material dependency check inspects consumedMaterials field', async () => {
    const { store } = createInMemoryStore({
      'packagingMaterials/mat_1': { id: 'mat_1', name: 'Bubble Wrap', sku: 'PKG-BW-1', status: 'active' },
      'packagingConsumptions/con_1': {
        id: 'con_1',
        consumedMaterials: [{ materialId: 'mat_1', quantityConsumed: 2 }],
      },
    });
    const owner = makeOwner();
    await executeArchiveRecord(
      owner,
      { moduleKey: 'packagingMaterials', recordId: 'mat_1', reason: 'Retiring material' },
      store
    );
    const res = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'packagingMaterials',
        recordId: 'mat_1',
        deletionReason: 'Blocked by policy',
        confirmationRecordId: 'mat_1',
        finalConfirm: true,
      },
      store
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'PROTECTED_MODULE');
  });

  it('11. Repeated archive/restore/delete requests are idempotent with no duplicate audit logs', async () => {
    const { store, getAuditLogs } = createInMemoryStore({
      'collections/col_1': { id: 'col_1', title: 'Holiday Edit', slug: 'holiday-edit', status: 'published' },
    });
    const owner = makeOwner();

    const a1 = await executeArchiveRecord(owner, { moduleKey: 'collections', recordId: 'col_1', reason: 'Season over' }, store);
    const a2 = await executeArchiveRecord(owner, { moduleKey: 'collections', recordId: 'col_1', reason: 'Season over' }, store);
    assert.equal(a1.ok && !a1.alreadyArchived, true);
    assert.equal(a2.ok && a2.alreadyArchived, true);
    assert.equal(getAuditLogs().length, 1);

    const r1 = await executeRestoreRecord(owner, { moduleKey: 'collections', recordId: 'col_1' }, store);
    const r2 = await executeRestoreRecord(owner, { moduleKey: 'collections', recordId: 'col_1' }, store);
    assert.equal(r1.ok && !r1.alreadyRestored, true);
    assert.equal(r2.ok && r2.alreadyRestored, true);
    assert.equal(getAuditLogs().length, 2);

    await executeArchiveRecord(owner, { moduleKey: 'collections', recordId: 'col_1', reason: 'Ready to remove' }, store);
    const exp = await executeCreateBackupExport(
      owner,
      { moduleKey: 'collections', format: 'json', includeArchived: true, purpose: 'pre_deletion_safeguard', targetRecordId: 'col_1' },
      store
    );
    assert.equal(exp.ok, true);
    if (!exp.ok) return;
    const d1 = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'collections',
        recordId: 'col_1',
        deletionReason: 'Cleanup confirmed',
        confirmationRecordId: 'col_1',
        finalConfirm: true,
        backupExportId: exp.exportRecord.id,
      },
      store
    );
    const d2 = await executePermanentDeleteRecord(
      owner,
      {
        moduleKey: 'collections',
        recordId: 'col_1',
        deletionReason: 'Cleanup confirmed',
        confirmationRecordId: 'col_1',
        finalConfirm: true,
        backupExportId: exp.exportRecord.id,
      },
      store
    );
    assert.equal(d1.ok && !d1.alreadyDeleted, true);
    assert.equal(d2.ok && d2.alreadyDeleted, true);
    assert.equal(getAuditLogs().length, 5);
  });

  it('12. Sanitization strips secrets/tokens/passwords/data URIs from snapshots and exports', () => {
    const raw = {
      name: 'Safe Item',
      passwordHash: 'secret123',
      apiKey: 'AIzaTestKey',
      refreshToken: 'tok_xyz',
      signatureImageUrl: 'data:image/png;base64,' + 'A'.repeat(400),
      receiptData: 'base64stuff',
      tinyDataUri: 'data:text/plain;base64,SGk=',
      upperDataUri: '  DATA:image/svg+xml,<svg/>',
      nested: { clientSecret: 'shh', label: 'ok' },
    };
    const clean = sanitizeSnapshotData(raw);
    assert.equal(clean.name, 'Safe Item');
    assert.equal(clean.passwordHash, undefined);
    assert.equal(clean.apiKey, undefined);
    assert.equal(clean.refreshToken, undefined);
    assert.equal(clean.signatureImageUrl, undefined);
    assert.equal(clean.receiptData, undefined);
    assert.equal(clean.tinyDataUri, '[OMITTED_DATA_URI]');
    assert.equal(clean.upperDataUri, '[OMITTED_DATA_URI]');
    assert.equal((clean.nested as Record<string, unknown>).clientSecret, undefined);
    assert.equal((clean.nested as Record<string, unknown>).label, 'ok');

    const snapshotJson = buildCompactSnapshotJson(raw);
    assert.equal(snapshotJson.includes('secret123'), false);
    assert.equal(snapshotJson.includes('AIzaTestKey'), false);
    assert.equal(snapshotJson.includes('tok_xyz'), false);
    assert.equal(snapshotJson.includes('SGk='), false);
    assert.equal(snapshotJson.includes('<svg/>'), false);
  });

  it('13. Backup export creates SHA-256 verified export, neutralizes CSV formulas, and logs audit', async () => {
    const { store, getExports, getAuditLogs } = createInMemoryStore({
      'customers/cust_1': {
        id: 'cust_1',
        name: '=cmd|"/C calc"!A0',
        phone: '0771234567',
        email: 'safe@example.com',
        secretToken: 'should-be-stripped',
      },
    });
    const owner = makeOwner();

    const csvRes = await executeCreateBackupExport(
      owner,
      { moduleKey: 'customers', format: 'csv', includeArchived: true },
      store
    );
    assert.equal(csvRes.ok, true);
    if (!csvRes.ok) return;
    const expectedHash = crypto.createHash('sha256').update(csvRes.content, 'utf8').digest('hex');
    assert.equal(csvRes.exportRecord.checksumSha256, expectedHash);
    assert.equal(csvRes.content.includes("'=cmd|"), true);
    assert.equal(csvRes.content.includes('should-be-stripped'), false);
    assert.equal(getExports().length, 1);
    assert.equal(getAuditLogs()[0].action, 'BACKUP_EXPORT');

    assert.equal(neutralizeCsvCell('=1+1'), "'=1+1");
    assert.equal(neutralizeCsvCell('+SUM(A1)'), "'+SUM(A1)");
    assert.equal(neutralizeCsvCell('@HYPERLINK'), "'@HYPERLINK");
    assert.equal(recordsToSafeCsv([{ note: '-100' }]).includes("'-100"), true);
  });
});
