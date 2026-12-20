import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import {
  buildCompactSnapshotJson,
  DATA_PROTECTION_MODULE_LIST,
  DATA_PROTECTION_MODULES,
  deriveDataProtectionKey,
  evaluateRecordProtection,
  isValidDataProtectionModuleKey,
  recordsToSafeCsv,
  resolveOriginalStatus,
  resolveRecordCode,
  resolveRecordDisplayName,
  sanitizeSnapshotData,
} from './data-protection-config';
import {
  beginFirestoreTransaction,
  commitFirestoreTransaction,
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  getFirestoreRestDoc,
  isRetryableTransactionError,
  rawTimestamp,
  rollbackFirestoreTransaction,
  runFirestoreRestQuery,
  SERVER_TIMESTAMP_SENTINEL,
} from './firestore-rest';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  DataProtectionDependencyCheckResult,
  DataProtectionDependencyItem,
  DataProtectionExportRecord,
  DataProtectionModuleKey,
  DataProtectionRecord,
  DirectorPermissions,
  PermissionAction,
  WorkspaceRole,
} from './types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from './verify-owner-token';

export const VALID_DP_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface VerifiedDataProtectionActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
  idToken: string;
  permissions: DirectorPermissions | null;
}

export type DataProtectionAuthOutcome =
  | { ok: true; actor: VerifiedDataProtectionActor }
  | { ok: false; status: number; error: string };

export interface DataProtectionRestStore {
  beginTransaction: (idToken: string) => Promise<string>;
  getDoc: typeof getFirestoreRestDoc;
  commitTransaction: typeof commitFirestoreTransaction;
  rollbackTransaction: typeof rollbackFirestoreTransaction;
  runQuery: typeof runFirestoreRestQuery;
}

export const defaultDataProtectionRestStore: DataProtectionRestStore = {
  beginTransaction: beginFirestoreTransaction,
  getDoc: getFirestoreRestDoc,
  commitTransaction: commitFirestoreTransaction,
  rollbackTransaction: rollbackFirestoreTransaction,
  runQuery: runFirestoreRestQuery,
};

export interface DataProtectionOperationError {
  ok: false;
  status: number;
  error: string;
  code?: string;
  details?: unknown;
}

function makeAuditId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

function preserveTimestamps(
  data: Record<string, unknown>,
  fields: string[] = ['createdAt', 'updatedAt', 'archivedAt', 'restoredAt', 'deletedAt', 'lastPaymentAt', 'sentAt', 'cancelledAt']
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  for (const field of fields) {
    const v = out[field];
    if (typeof v === 'string' && v) {
      const parsed = new Date(v);
      if (!Number.isNaN(parsed.getTime())) {
        out[field] = rawTimestamp(v);
      }
    }
  }
  return out;
}

export function actorHasModulePermission(
  actor: VerifiedDataProtectionActor,
  moduleKey: keyof DirectorPermissions,
  action: PermissionAction
): boolean {
  if (actor.role === 'owner') return true;
  if (!actor.permissions) return false;
  if (moduleKey === 'users' || moduleKey === 'newsletterSubscribers' || moduleKey === 'promotionalCampaigns') {
    return false;
  }
  const set = actor.permissions[moduleKey];
  if (!set) return false;
  if (action !== 'view' && !set.view) return false;
  return Boolean(set[action]);
}

export function canActorArchiveModule(
  actor: VerifiedDataProtectionActor,
  moduleKey: DataProtectionModuleKey
): boolean {
  if (actor.role === 'owner') return true;
  if (!actorHasModulePermission(actor, 'dataProtection', 'view')) return false;
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  if (moduleKey === 'companyLetters') {
    return actorHasModulePermission(actor, 'dashboard', 'view');
  }
  return (
    actorHasModulePermission(actor, policy.permissionModuleKey, 'edit') ||
    actorHasModulePermission(actor, policy.permissionModuleKey, 'delete')
  );
}

export function canActorRestoreModule(
  actor: VerifiedDataProtectionActor,
  moduleKey: DataProtectionModuleKey
): boolean {
  if (actor.role === 'owner') return true;
  if (!actorHasModulePermission(actor, 'dataProtection', 'view')) return false;
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  if (moduleKey === 'companyLetters') {
    return actorHasModulePermission(actor, 'dashboard', 'view');
  }
  return (
    actorHasModulePermission(actor, policy.permissionModuleKey, 'edit') ||
    actorHasModulePermission(actor, policy.permissionModuleKey, 'create')
  );
}

export function canActorExportModule(
  actor: VerifiedDataProtectionActor,
  moduleKey: DataProtectionModuleKey
): boolean {
  if (actor.role === 'owner') return true;
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  if (!policy.allowDirectorExport) return false;
  if (!actorHasModulePermission(actor, 'dataProtection', 'export')) return false;
  return actorHasModulePermission(actor, policy.permissionModuleKey, 'view');
}

export async function authenticateDataProtectionActor(
  req: NextRequest
): Promise<DataProtectionAuthOutcome> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access Data Protection & Deletion Control.',
    };
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status === 'invalid') {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired authentication session. Please sign in again.',
    };
  }
  if (verification.status === 'error') {
    return {
      ok: false,
      status: 503,
      error: 'Authentication service is temporarily unavailable.',
    };
  }

  const claims = verification.user;
  if (isVerifiedOwner(claims)) {
    return {
      ok: true,
      actor: {
        uid: claims.uid,
        email: claims.email || 'hioppa.lk@gmail.com',
        role: 'owner',
        idToken,
        permissions: null,
      },
    };
  }

  const dirAccess = await resolveDirectorProfile(idToken, claims.uid, claims.email);
  if (!dirAccess.authorized || !dirAccess.permissions) {
    return {
      ok: false,
      status: 403,
      error: 'Your account is not authorized for Data Protection operations.',
    };
  }

  return {
    ok: true,
    actor: {
      uid: claims.uid,
      email: claims.email || '',
      role: 'director',
      idToken,
      permissions: dirAccess.permissions,
    },
  };
}

function buildAuditWrite(
  actor: VerifiedDataProtectionActor,
  action: 'ARCHIVE' | 'RESTORE' | 'PERMANENT_DELETE' | 'BACKUP_EXPORT',
  moduleName: string,
  entityType: string,
  entityId: string,
  summary: string,
  previousValues?: string,
  updatedValues?: string
): FirestoreCommitWrite {
  const auditId = makeAuditId('dp_aud');
  const payload: Record<string, unknown> = {
    id: auditId,
    actorUid: actor.uid,
    actorEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
    actorRole: actor.role,
    module: moduleName.slice(0, 60),
    action,
    entityType: entityType.slice(0, 60),
    entityId: entityId.slice(0, 128),
    summary: sanitizeSingleLine(summary, 480) || action,
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };
  if (previousValues) {
    payload.previousValues = previousValues.slice(0, 500);
  }
  if (updatedValues) {
    payload.updatedValues = updatedValues.slice(0, 500);
  }
  const encoded = encodeFirestorePayloadWithTransforms(payload);
  return {
    update: {
      name: getDocumentResourceName(`auditLogs/${auditId}`),
      fields: encoded.fields,
    },
    currentDocument: { exists: false },
    updateTransforms: encoded.updateTransforms,
  };
}

async function queryFieldEquals(
  store: DataProtectionRestStore,
  idToken: string,
  collectionId: string,
  fieldPath: string,
  value: string,
  limit = 5,
  strict = false
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  try {
    const rows = await store.runQuery(idToken, {
      from: [{ collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath },
          op: 'EQUAL',
          value: { stringValue: value },
        },
      },
      limit,
    });
    return rows.map((r) => ({ id: r.id, data: r.data }));
  } catch (err) {
    if (!strict && err instanceof FirestoreRestError && (err.status === 403 || err.status === 404)) {
      return [];
    }
    throw err;
  }
}

async function scanCollectionMatches(
  store: DataProtectionRestStore,
  idToken: string,
  collectionId: string,
  predicate: (doc: { id: string; data: Record<string, unknown> }) => boolean,
  maxScan = 200,
  strict = false
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  try {
    const rows = await store.runQuery(idToken, {
      from: [{ collectionId }],
      limit: maxScan,
    });
    return rows.filter(predicate).map((r) => ({ id: r.id, data: r.data }));
  } catch (err) {
    if (!strict && err instanceof FirestoreRestError && (err.status === 403 || err.status === 404)) {
      return [];
    }
    throw err;
  }
}

export async function checkRecordDependencies(
  actor: VerifiedDataProtectionActor,
  moduleKey: DataProtectionModuleKey,
  recordId: string,
  recordData: Record<string, unknown>,
  store: DataProtectionRestStore = defaultDataProtectionRestStore,
  strict = false
): Promise<DataProtectionDependencyCheckResult> {
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  const evalResult = evaluateRecordProtection(moduleKey, recordData);
  const dependencies: DataProtectionDependencyItem[] = [];

  if (moduleKey === 'products') {
    const [invRows, ruleDoc, assignDoc, orderMatches, walkInMatches, poMatches] = await Promise.all([
      queryFieldEquals(store, actor.idToken, 'inventory', 'productId', recordId, 5, strict),
      strict
        ? store.getDoc(actor.idToken, `productPackagingRules/${recordId}`)
        : store.getDoc(actor.idToken, `productPackagingRules/${recordId}`).catch(() => ({ exists: false, data: null })),
      strict
        ? store.getDoc(actor.idToken, `productPackagingAssignments/${recordId}`)
        : store.getDoc(actor.idToken, `productPackagingAssignments/${recordId}`).catch(() => ({ exists: false, data: null })),
      scanCollectionMatches(
        store,
        actor.idToken,
        'orders',
        (d) =>
          Array.isArray(d.data.items) &&
          d.data.items.some((item) => item && typeof item === 'object' && (item as Record<string, unknown>).productId === recordId),
        200,
        strict
      ),
      scanCollectionMatches(
        store,
        actor.idToken,
        'walkInSales',
        (d) =>
          Array.isArray(d.data.items) &&
          d.data.items.some((item) => item && typeof item === 'object' && (item as Record<string, unknown>).productId === recordId),
        200,
        strict
      ),
      scanCollectionMatches(
        store,
        actor.idToken,
        'purchaseOrders',
        (d) =>
          Array.isArray(d.data.items) &&
          d.data.items.some((item) => item && typeof item === 'object' && (item as Record<string, unknown>).productId === recordId),
        150,
        strict
      ),
    ]);

    if (invRows.length > 0) {
      dependencies.push({
        collection: 'inventory',
        label: 'Inventory & Stock Records',
        count: invRows.length,
        sampleIds: invRows.slice(0, 5).map((r) => r.id),
        reason: 'Product has active warehouse inventory records.',
      });
    }
    if (orderMatches.length > 0) {
      dependencies.push({
        collection: 'orders',
        label: 'Customer Orders',
        count: orderMatches.length,
        sampleIds: orderMatches.slice(0, 5).map((r) => r.id),
        reason: 'Product appears in historical customer orders.',
      });
    }
    if (walkInMatches.length > 0) {
      dependencies.push({
        collection: 'walkInSales',
        label: 'Walk-in POS Sales',
        count: walkInMatches.length,
        sampleIds: walkInMatches.slice(0, 5).map((r) => r.id),
        reason: 'Product appears in POS sales history.',
      });
    }
    if (poMatches.length > 0) {
      dependencies.push({
        collection: 'purchaseOrders',
        label: 'Purchase Orders',
        count: poMatches.length,
        sampleIds: poMatches.slice(0, 5).map((r) => r.id),
        reason: 'Product is linked to supplier purchase orders.',
      });
    }
    if (ruleDoc.exists || assignDoc.exists) {
      dependencies.push({
        collection: 'productPackagingRules',
        label: 'Packaging Rules / Assignments',
        count: (ruleDoc.exists ? 1 : 0) + (assignDoc.exists ? 1 : 0),
        sampleIds: [recordId],
        reason: 'Product has configured packaging requirements or profile assignments.',
      });
    }
  } else if (moduleKey === 'categories') {
    const slug = String(recordData.slug || recordId);
    const linked = await queryFieldEquals(store, actor.idToken, 'products', 'mainCategory', slug, 5, strict);
    if (linked.length > 0) {
      dependencies.push({
        collection: 'products',
        label: 'Products in Category',
        count: linked.length,
        sampleIds: linked.map((r) => r.id),
        reason: 'Products still belong to this category.',
      });
    }
  } else if (moduleKey === 'brands') {
    const slug = String(recordData.slug || recordId);
    const linked = await queryFieldEquals(store, actor.idToken, 'products', 'brandSlug', slug, 5, strict);
    if (linked.length > 0) {
      dependencies.push({
        collection: 'products',
        label: 'Products for Brand',
        count: linked.length,
        sampleIds: linked.map((r) => r.id),
        reason: 'Products still reference this brand.',
      });
    }
  } else if (moduleKey === 'suppliers') {
    const [poRows, matRows, invRows] = await Promise.all([
      queryFieldEquals(store, actor.idToken, 'purchaseOrders', 'supplierId', recordId, 5, strict),
      queryFieldEquals(store, actor.idToken, 'packagingMaterials', 'supplierId', recordId, 5, strict),
      queryFieldEquals(store, actor.idToken, 'inventory', 'supplierId', recordId, 5, strict),
    ]);
    if (poRows.length > 0) {
      dependencies.push({
        collection: 'purchaseOrders',
        label: 'Purchase Orders',
        count: poRows.length,
        sampleIds: poRows.map((r) => r.id),
        reason: 'Supplier is linked to purchase orders.',
      });
    }
    if (matRows.length > 0) {
      dependencies.push({
        collection: 'packagingMaterials',
        label: 'Packaging Materials',
        count: matRows.length,
        sampleIds: matRows.map((r) => r.id),
        reason: 'Supplier is referenced by packaging materials.',
      });
    }
    if (invRows.length > 0) {
      dependencies.push({
        collection: 'inventory',
        label: 'Inventory Items',
        count: invRows.length,
        sampleIds: invRows.map((r) => r.id),
        reason: 'Supplier is linked to inventory items.',
      });
    }
  } else if (moduleKey === 'customers') {
    const [orderRows, walkInRows, invRows, quoteRows] = await Promise.all([
      queryFieldEquals(store, actor.idToken, 'orders', 'customerId', recordId, 5, strict),
      queryFieldEquals(store, actor.idToken, 'walkInSales', 'customerId', recordId, 5, strict),
      queryFieldEquals(store, actor.idToken, 'invoices', 'customerId', recordId, 5, strict),
      queryFieldEquals(store, actor.idToken, 'specialQuotations', 'customerId', recordId, 5, strict),
    ]);
    if (orderRows.length > 0) {
      dependencies.push({
        collection: 'orders',
        label: 'Customer Orders',
        count: orderRows.length,
        sampleIds: orderRows.map((r) => r.id),
        reason: 'Customer has order history.',
      });
    }
    if (walkInRows.length > 0) {
      dependencies.push({
        collection: 'walkInSales',
        label: 'Walk-in POS Sales',
        count: walkInRows.length,
        sampleIds: walkInRows.map((r) => r.id),
        reason: 'Customer has walk-in POS sales history.',
      });
    }
    if (invRows.length > 0) {
      dependencies.push({
        collection: 'invoices',
        label: 'Invoices',
        count: invRows.length,
        sampleIds: invRows.map((r) => r.id),
        reason: 'Customer has issued or draft invoices.',
      });
    }
    if (quoteRows.length > 0) {
      dependencies.push({
        collection: 'specialQuotations',
        label: 'Special Quotations',
        count: quoteRows.length,
        sampleIds: quoteRows.map((r) => r.id),
        reason: 'Customer has special pricing quotations.',
      });
    }
  } else if (moduleKey === 'coupons') {
    const code = String(recordData.code || recordId);
    const orderRows = await queryFieldEquals(store, actor.idToken, 'orders', 'couponCode', code, 5, strict);
    if (orderRows.length > 0) {
      dependencies.push({
        collection: 'orders',
        label: 'Orders Using Coupon',
        count: orderRows.length,
        sampleIds: orderRows.map((r) => r.id),
        reason: 'Coupon was redeemed on historical orders.',
      });
    }
  } else if (moduleKey === 'packagingCategories') {
    const matRows = await queryFieldEquals(store, actor.idToken, 'packagingMaterials', 'categoryId', recordId, 5, strict);
    if (matRows.length > 0) {
      dependencies.push({
        collection: 'packagingMaterials',
        label: 'Packaging Materials',
        count: matRows.length,
        sampleIds: matRows.map((r) => r.id),
        reason: 'Packaging category contains materials.',
      });
    }
  } else if (moduleKey === 'packagingMaterials') {
    const [movRows, consRows] = await Promise.all([
      queryFieldEquals(store, actor.idToken, 'packagingMovements', 'materialId', recordId, 5, strict),
      scanCollectionMatches(
        store,
        actor.idToken,
        'packagingConsumptions',
        (d) =>
          Array.isArray(d.data.consumedMaterials) &&
          d.data.consumedMaterials.some((m) => m && typeof m === 'object' && (m as Record<string, unknown>).materialId === recordId),
        100,
        strict
      ),
    ]);
    if (movRows.length > 0) {
      dependencies.push({
        collection: 'packagingMovements',
        label: 'Packaging Stock Movements',
        count: movRows.length,
        sampleIds: movRows.map((r) => r.id),
        reason: 'Material has immutable stock movement history.',
      });
    }
    if (consRows.length > 0) {
      dependencies.push({
        collection: 'packagingConsumptions',
        label: 'Packaging Consumptions',
        count: consRows.length,
        sampleIds: consRows.slice(0, 5).map((r) => r.id),
        reason: 'Material has immutable consumption history.',
      });
    }
  } else if (moduleKey === 'packagingProfiles') {
    const assignRows = await queryFieldEquals(
      store,
      actor.idToken,
      'productPackagingAssignments',
      'profileId',
      recordId,
      5,
      strict
    );
    if (assignRows.length > 0) {
      dependencies.push({
        collection: 'productPackagingAssignments',
        label: 'Assigned Products',
        count: assignRows.length,
        sampleIds: assignRows.map((r) => r.id),
        reason: 'Packaging profile is still assigned to products.',
      });
    }
  } else if (moduleKey === 'expenses') {
    const payRows = await queryFieldEquals(store, actor.idToken, 'expensePayments', 'expenseId', recordId, 5, strict);
    if (payRows.length > 0) {
      dependencies.push({
        collection: 'expensePayments',
        label: 'Expense Payment Records',
        count: payRows.length,
        sampleIds: payRows.map((r) => r.id),
        reason: 'Expense has linked payment settlement records.',
      });
    }
  } else if (moduleKey === 'invoices') {
    const payRows = await queryFieldEquals(store, actor.idToken, 'payments', 'invoiceId', recordId, 5, strict);
    if (payRows.length > 0) {
      dependencies.push({
        collection: 'payments',
        label: 'Invoice Payments',
        count: payRows.length,
        sampleIds: payRows.map((r) => r.id),
        reason: 'Invoice has linked payment transactions.',
      });
    }
  } else if (moduleKey === 'specialQuotations') {
    const walkInMatches = await scanCollectionMatches(
      store,
      actor.idToken,
      'walkInSales',
      (d) =>
        Array.isArray(d.data.items) &&
        d.data.items.some(
          (i) => i && typeof i === 'object' && (i as Record<string, unknown>).specialQuotationId === recordId
        ),
      150,
      strict
    );
    if (walkInMatches.length > 0) {
      dependencies.push({
        collection: 'walkInSales',
        label: 'Walk-in Sales',
        count: walkInMatches.length,
        sampleIds: walkInMatches.slice(0, 5).map((r) => r.id),
        reason: 'Special quotation was used on historical walk-in sales.',
      });
    }
  } else if (moduleKey === 'purchaseOrders') {
    const movRows = await queryFieldEquals(store, actor.idToken, 'stockMovements', 'referenceId', recordId, 5, strict);
    if (movRows.length > 0) {
      dependencies.push({
        collection: 'stockMovements',
        label: 'Stock Movements',
        count: movRows.length,
        sampleIds: movRows.map((r) => r.id),
        reason: 'Purchase order has linked stock movement records.',
      });
    }
  }

  return {
    moduleKey,
    recordId,
    eligibleForArchive: evalResult.eligibleForArchive,
    eligibleForPermanentDelete:
      evalResult.eligibleForPermanentDeleteBase && dependencies.length === 0,
    protectionTier: evalResult.protectionTier,
    protectionReason: evalResult.protectionReason,
    safeAlternative: policy.safeAlternative,
    dependencies,
  };
}

export interface ArchiveRecordInput {
  moduleKey: unknown;
  recordId: unknown;
  reason: unknown;
}

export async function executeArchiveRecord(
  actor: VerifiedDataProtectionActor,
  input: ArchiveRecordInput,
  store: DataProtectionRestStore = defaultDataProtectionRestStore
): Promise<
  | { ok: true; alreadyArchived: boolean; record: DataProtectionRecord }
  | DataProtectionOperationError
> {
  if (!isValidDataProtectionModuleKey(input.moduleKey)) {
    return { ok: false, status: 400, error: 'Invalid module selected for archiving.' };
  }
  const moduleKey = input.moduleKey;
  const policy = DATA_PROTECTION_MODULES[moduleKey];

  const recordId = sanitizeSingleLine(String(input.recordId || ''), 128);
  if (!VALID_DP_DOC_ID_RE.test(recordId)) {
    return { ok: false, status: 400, error: 'Invalid record identifier.' };
  }

  const reason = sanitizePlainText(String(input.reason || ''), 400);
  if (reason.length < 3) {
    return { ok: false, status: 400, error: 'Please provide a clear archive reason (at least 3 characters).' };
  }

  if (!canActorArchiveModule(actor, moduleKey)) {
    return {
      ok: false,
      status: 403,
      error: `You do not have permission to archive records in ${policy.label}.`,
    };
  }

  const dpKey = deriveDataProtectionKey(policy.collectionName, recordId);

  for (let attempt = 0; attempt < 2; attempt++) {
    let txId = '';
    try {
      txId = await store.beginTransaction(actor.idToken);
      const [sourceSnap, dpSnap] = await Promise.all([
        store.getDoc(actor.idToken, `${policy.collectionName}/${recordId}`, txId),
        store.getDoc(actor.idToken, `dataProtectionRecords/${dpKey}`, txId),
      ]);

      if (!sourceSnap.exists || !sourceSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'The requested record was not found.' };
      }

      if (dpSnap.exists && dpSnap.data?.status === 'permanently_deleted') {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 409, error: 'This record has already been permanently deleted.' };
      }

      if (dpSnap.exists && dpSnap.data?.status === 'archived' && dpSnap.data?.archived === true) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: true,
          alreadyArchived: true,
          record: dpSnap.data as unknown as DataProtectionRecord,
        };
      }

      const sourceData = sourceSnap.data;
      const evalResult = evaluateRecordProtection(moduleKey, sourceData);
      if (!evalResult.eligibleForArchive) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: evalResult.protectionReason || `${policy.label} record is protected and cannot be archived.`,
          code: 'PROTECTED_RECORD',
        };
      }

      const originalStatus = resolveOriginalStatus(moduleKey, sourceData);
      const displayName = resolveRecordDisplayName(moduleKey, recordId, sourceData);
      const recordCode = resolveRecordCode(moduleKey, sourceData);
      const nowIso = new Date().toISOString();

      // Update source doc in place without changing doc ID or deleting history
      const updatedSource: Record<string, unknown> = preserveTimestamps({ ...sourceData });
      if (!policy.hasStrictSourceKeys) {
        updatedSource.archived = true;
        updatedSource.archivedAt = SERVER_TIMESTAMP_SENTINEL;
        updatedSource.archivedBy = actor.email || actor.uid;
        updatedSource.archiveReason = reason;
        updatedSource.originalStatus = originalStatus;
        updatedSource.lastUpdatedAt = SERVER_TIMESTAMP_SENTINEL;
      }
      if (policy.statusField) {
        if (moduleKey === 'products' || moduleKey === 'categories' || moduleKey === 'brands' || moduleKey === 'collections' || moduleKey === 'offers') {
          updatedSource[policy.statusField] = 'archived';
        } else if (moduleKey === 'suppliers') {
          updatedSource[policy.statusField] = 'paused';
        } else if (moduleKey === 'packagingMaterials') {
          updatedSource[policy.statusField] = 'inactive';
        }
      }
      if (policy.activeBooleanField) {
        updatedSource[policy.activeBooleanField] = false;
      }
      if ('updatedAt' in updatedSource) {
        updatedSource.updatedAt = SERVER_TIMESTAMP_SENTINEL;
      }
      if (moduleKey === 'packagingMaterials' || moduleKey === 'packagingCategories' || moduleKey === 'packagingProfiles' || moduleKey === 'specialQuotations') {
        updatedSource.updatedByUid = actor.uid;
        updatedSource.updatedByEmail = actor.email;
      }

      const dpPayload: Record<string, unknown> = {
        id: dpKey,
        moduleKey,
        moduleLabel: policy.label,
        collectionName: policy.collectionName,
        recordId,
        displayName,
        ...(recordCode ? { recordCode } : {}),
        status: 'archived',
        protectionTier: evalResult.protectionTier,
        archived: true,
        originalStatus,
        archiveReason: reason,
        archivedAt: SERVER_TIMESTAMP_SENTINEL,
        archivedByUid: actor.uid,
        archivedByEmail: actor.email || 'unknown@hioppa.lk',
        archivedByRole: actor.role,
        recordCreatedAt: typeof sourceData.createdAt === 'string' ? sourceData.createdAt : '',
        recordSnapshotJson: buildCompactSnapshotJson(sourceData),
        createdAt: dpSnap.exists && typeof dpSnap.data?.createdAt === 'string'
          ? rawTimestamp(dpSnap.data.createdAt)
          : SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedSource = encodeFirestorePayloadWithTransforms(updatedSource);
      const encodedDp = encodeFirestorePayloadWithTransforms(dpPayload);

      const writes: FirestoreCommitWrite[] = [
        {
          update: {
            name: getDocumentResourceName(`${policy.collectionName}/${recordId}`),
            fields: encodedSource.fields,
          },
          currentDocument: sourceSnap.updateTime ? { updateTime: sourceSnap.updateTime } : { exists: true },
          updateTransforms: encodedSource.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`dataProtectionRecords/${dpKey}`),
            fields: encodedDp.fields,
          },
          currentDocument: dpSnap.exists ? { exists: true } : { exists: false },
          updateTransforms: encodedDp.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'ARCHIVE',
          'dataProtection',
          moduleKey,
          recordId,
          `Archived ${policy.label} record "${displayName}" (${recordId}). Reason: ${reason}`,
          JSON.stringify({ status: originalStatus, archived: false }),
          JSON.stringify({ status: 'archived', archived: true, reason })
        ),
      ];

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        alreadyArchived: false,
        record: {
          id: dpKey,
          moduleKey,
          moduleLabel: policy.label,
          collectionName: policy.collectionName,
          recordId,
          displayName,
          recordCode,
          status: 'archived',
          protectionTier: evalResult.protectionTier,
          archived: true,
          originalStatus,
          archiveReason: reason,
          archivedAt: nowIso,
          archivedByUid: actor.uid,
          archivedByEmail: actor.email || 'unknown@hioppa.lk',
          archivedByRole: actor.role,
          recordCreatedAt: typeof sourceData.createdAt === 'string' ? sourceData.createdAt : '',
          updatedAt: nowIso,
        },
      };
    } catch (err) {
      if (txId) await store.rollbackTransaction(actor.idToken, txId);
      if (attempt === 0 && isRetryableTransactionError(err)) continue;
      return {
        ok: false,
        status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
        error: toSafeUserMessage(err, 'Failed to archive the record. No changes were saved.'),
      };
    }
  }
  return { ok: false, status: 409, error: 'Archive request conflicted with another update. Please retry.' };
}

async function checkRestoreConflicts(
  actor: VerifiedDataProtectionActor,
  moduleKey: DataProtectionModuleKey,
  recordId: string,
  sourceData: Record<string, unknown>,
  store: DataProtectionRestStore
): Promise<string | null> {
  if (moduleKey === 'products' && typeof sourceData.sku === 'string' && sourceData.sku.trim()) {
    const matches = await queryFieldEquals(store, actor.idToken, 'products', 'sku', sourceData.sku.trim(), 5);
    const conflict = matches.find((m) => m.id !== recordId && m.data.archived !== true && m.data.status !== 'archived');
    if (conflict) {
      return `Cannot restore: another active product (${conflict.id}) already uses SKU "${sourceData.sku}".`;
    }
  }
  if ((moduleKey === 'categories' || moduleKey === 'brands' || moduleKey === 'collections' || moduleKey === 'offers') && typeof sourceData.slug === 'string' && sourceData.slug.trim()) {
    const col = DATA_PROTECTION_MODULES[moduleKey].collectionName;
    const matches = await queryFieldEquals(store, actor.idToken, col, 'slug', sourceData.slug.trim(), 5);
    const conflict = matches.find((m) => m.id !== recordId && m.data.archived !== true && m.data.status !== 'archived');
    if (conflict) {
      return `Cannot restore: another active record (${conflict.id}) already uses slug "${sourceData.slug}".`;
    }
  }
  if (moduleKey === 'customers' && typeof sourceData.normalizedMobile === 'string' && sourceData.normalizedMobile.trim()) {
    const matches = await queryFieldEquals(store, actor.idToken, 'customers', 'normalizedMobile', sourceData.normalizedMobile.trim(), 5);
    const conflict = matches.find((m) => m.id !== recordId && m.data.archived !== true);
    if (conflict) {
      return `Cannot restore: another active customer (${conflict.id}) shares mobile "${sourceData.normalizedMobile}".`;
    }
  }
  if (moduleKey === 'packagingProfiles' && typeof sourceData.normalizedCode === 'string' && sourceData.normalizedCode.trim()) {
    const matches = await queryFieldEquals(store, actor.idToken, 'packagingProfiles', 'normalizedCode', sourceData.normalizedCode.trim(), 5);
    const conflict = matches.find((m) => m.id !== recordId && m.data.active !== false);
    if (conflict) {
      return `Cannot restore: another active packaging profile (${conflict.id}) already uses code "${sourceData.normalizedCode}".`;
    }
  }
  return null;
}

export interface RestoreRecordInput {
  moduleKey: unknown;
  recordId: unknown;
  notes?: unknown;
}

export async function executeRestoreRecord(
  actor: VerifiedDataProtectionActor,
  input: RestoreRecordInput,
  store: DataProtectionRestStore = defaultDataProtectionRestStore
): Promise<
  | { ok: true; alreadyRestored: boolean; record: DataProtectionRecord }
  | DataProtectionOperationError
> {
  if (!isValidDataProtectionModuleKey(input.moduleKey)) {
    return { ok: false, status: 400, error: 'Invalid module selected for restoration.' };
  }
  const moduleKey = input.moduleKey;
  const policy = DATA_PROTECTION_MODULES[moduleKey];

  const recordId = sanitizeSingleLine(String(input.recordId || ''), 128);
  if (!VALID_DP_DOC_ID_RE.test(recordId)) {
    return { ok: false, status: 400, error: 'Invalid record identifier.' };
  }

  const restoreNotes = sanitizePlainText(String(input.notes || ''), 400);

  if (!canActorRestoreModule(actor, moduleKey)) {
    return {
      ok: false,
      status: 403,
      error: `You do not have permission to restore records in ${policy.label}.`,
    };
  }

  const dpKey = deriveDataProtectionKey(policy.collectionName, recordId);

  for (let attempt = 0; attempt < 2; attempt++) {
    let txId = '';
    try {
      txId = await store.beginTransaction(actor.idToken);
      const [sourceSnap, dpSnap] = await Promise.all([
        store.getDoc(actor.idToken, `${policy.collectionName}/${recordId}`, txId),
        store.getDoc(actor.idToken, `dataProtectionRecords/${dpKey}`, txId),
      ]);

      if (dpSnap.exists && dpSnap.data?.status === 'permanently_deleted') {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 409, error: 'Permanently deleted records cannot be restored.' };
      }

      if (!sourceSnap.exists || !sourceSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Original record document was not found in Firestore.' };
      }

      if (dpSnap.exists && dpSnap.data?.status === 'restored' && dpSnap.data?.archived === false) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: true,
          alreadyRestored: true,
          record: dpSnap.data as unknown as DataProtectionRecord,
        };
      }

      if (!dpSnap.exists || dpSnap.data?.status !== 'archived') {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 409, error: 'Only archived records can be restored.' };
      }

      const sourceData = sourceSnap.data;
      const conflictError = await checkRestoreConflicts(actor, moduleKey, recordId, sourceData, store);
      if (conflictError) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 409, error: conflictError, code: 'RESTORE_CONFLICT' };
      }

      const originalStatus =
        typeof dpSnap.data.originalStatus === 'string' && dpSnap.data.originalStatus
          ? dpSnap.data.originalStatus
          : policy.defaultRestoreStatus || 'active';
      const displayName = String(dpSnap.data.displayName || resolveRecordDisplayName(moduleKey, recordId, sourceData));
      const nowIso = new Date().toISOString();

      // Restore original document in place; NEVER reverse stock/financial/payment/packaging ledgers
      const updatedSource: Record<string, unknown> = preserveTimestamps({ ...sourceData });
      if (!policy.hasStrictSourceKeys) {
        updatedSource.archived = false;
        updatedSource.lastUpdatedAt = SERVER_TIMESTAMP_SENTINEL;
      }
      if (policy.statusField) {
        if (moduleKey === 'products' || moduleKey === 'categories' || moduleKey === 'brands' || moduleKey === 'collections' || moduleKey === 'offers') {
          updatedSource[policy.statusField] = ['draft', 'published'].includes(originalStatus)
            ? originalStatus
            : policy.defaultRestoreStatus || 'published';
        } else if (moduleKey === 'suppliers') {
          updatedSource[policy.statusField] = originalStatus === 'paused' ? 'active' : originalStatus;
        } else if (moduleKey === 'packagingMaterials') {
          updatedSource[policy.statusField] = originalStatus === 'inactive' ? 'active' : originalStatus;
        }
      }
      if (policy.activeBooleanField) {
        updatedSource[policy.activeBooleanField] = true;
      }
      if ('updatedAt' in updatedSource) {
        updatedSource.updatedAt = SERVER_TIMESTAMP_SENTINEL;
      }
      if (moduleKey === 'packagingMaterials' || moduleKey === 'packagingCategories' || moduleKey === 'packagingProfiles' || moduleKey === 'specialQuotations') {
        updatedSource.updatedByUid = actor.uid;
        updatedSource.updatedByEmail = actor.email;
      }

      const updatedDp: Record<string, unknown> = preserveTimestamps({
        ...dpSnap.data,
        status: 'restored',
        archived: false,
        restoredAt: SERVER_TIMESTAMP_SENTINEL,
        restoredByUid: actor.uid,
        restoredByEmail: actor.email || 'unknown@hioppa.lk',
        restoredByRole: actor.role,
        ...(restoreNotes ? { restoreNotes } : {}),
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });

      const encodedSource = encodeFirestorePayloadWithTransforms(updatedSource);
      const encodedDp = encodeFirestorePayloadWithTransforms(updatedDp);

      const writes: FirestoreCommitWrite[] = [
        {
          update: {
            name: getDocumentResourceName(`${policy.collectionName}/${recordId}`),
            fields: encodedSource.fields,
          },
          currentDocument: sourceSnap.updateTime ? { updateTime: sourceSnap.updateTime } : { exists: true },
          updateTransforms: encodedSource.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`dataProtectionRecords/${dpKey}`),
            fields: encodedDp.fields,
          },
          currentDocument: { exists: true },
          updateTransforms: encodedDp.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'RESTORE',
          'dataProtection',
          moduleKey,
          recordId,
          `Restored ${policy.label} record "${displayName}" (${recordId}) to status "${originalStatus}".`,
          JSON.stringify({ status: 'archived', archived: true }),
          JSON.stringify({ status: originalStatus, archived: false, notes: restoreNotes })
        ),
      ];

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        alreadyRestored: false,
        record: {
          ...(dpSnap.data as unknown as DataProtectionRecord),
          status: 'restored',
          archived: false,
          restoredAt: nowIso,
          restoredByUid: actor.uid,
          restoredByEmail: actor.email || 'unknown@hioppa.lk',
          restoredByRole: actor.role,
          restoreNotes: restoreNotes || undefined,
          updatedAt: nowIso,
        },
      };
    } catch (err) {
      if (txId) await store.rollbackTransaction(actor.idToken, txId);
      if (attempt === 0 && isRetryableTransactionError(err)) continue;
      return {
        ok: false,
        status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
        error: toSafeUserMessage(err, 'Failed to restore the record. No changes were saved.'),
      };
    }
  }
  return { ok: false, status: 409, error: 'Restore request conflicted with another update. Please retry.' };
}

export interface PermanentDeleteInput {
  moduleKey: unknown;
  recordId: unknown;
  deletionReason: unknown;
  confirmationRecordId: unknown;
  finalConfirm: unknown;
  backupExportId?: unknown;
}

export async function executePermanentDeleteRecord(
  actor: VerifiedDataProtectionActor,
  input: PermanentDeleteInput,
  store: DataProtectionRestStore = defaultDataProtectionRestStore
): Promise<
  | { ok: true; alreadyDeleted: boolean; record: DataProtectionRecord }
  | DataProtectionOperationError
> {
  // STRICT OWNER-ONLY ENFORCEMENT
  if (actor.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      error: 'Permanent deletion is strictly restricted to the Owner account.',
      code: 'OWNER_ONLY',
    };
  }

  if (!isValidDataProtectionModuleKey(input.moduleKey)) {
    return { ok: false, status: 400, error: 'Invalid module selected.' };
  }
  const moduleKey = input.moduleKey;
  const policy = DATA_PROTECTION_MODULES[moduleKey];

  const recordId = sanitizeSingleLine(String(input.recordId || ''), 128);
  if (!VALID_DP_DOC_ID_RE.test(recordId)) {
    return { ok: false, status: 400, error: 'Invalid record identifier.' };
  }

  const deletionReason = sanitizePlainText(String(input.deletionReason || ''), 400);
  if (deletionReason.length < 5) {
    return { ok: false, status: 400, error: 'A mandatory permanent deletion reason (at least 5 characters) is required.' };
  }

  const confirmationRecordId = sanitizeSingleLine(String(input.confirmationRecordId || ''), 128);
  if (confirmationRecordId !== recordId || input.finalConfirm !== true) {
    return {
      ok: false,
      status: 400,
      error: 'Confirmation mismatch. Please type the exact Record ID and complete the final confirmation step.',
    };
  }

  if (!policy.allowPermanentDelete) {
    return {
      ok: false,
      status: 403,
      error: policy.policyNote,
      code: 'PROTECTED_MODULE',
    };
  }

  const dpKey = deriveDataProtectionKey(policy.collectionName, recordId);
  const backupExportId = sanitizeSingleLine(String(input.backupExportId || ''), 128);

  // Require a verified pre-deletion safeguard export matching this exact record
  if (!backupExportId || !VALID_DP_DOC_ID_RE.test(backupExportId)) {
    return {
      ok: false,
      status: 409,
      error: 'A verified pre-deletion safeguard export for this exact record is required before permanent deletion.',
      code: 'BACKUP_EXPORT_REQUIRED',
    };
  }

  let backupVerified = false;
  try {
    const exportSnap = await store.getDoc(actor.idToken, `dataProtectionExports/${backupExportId}`);
    if (
      exportSnap.exists &&
      exportSnap.data?.targetRecordKey === dpKey &&
      exportSnap.data?.status === 'verified' &&
      exportSnap.data?.purpose === 'pre_deletion_safeguard'
    ) {
      backupVerified = true;
    }
  } catch (err) {
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Unable to verify the pre-deletion safeguard export. Permanent deletion aborted.'),
    };
  }

  if (!backupVerified) {
    return {
      ok: false,
      status: 409,
      error: 'The provided safeguard export could not be verified for this record. Generate a fresh pre-deletion safeguard export and retry.',
      code: 'BACKUP_EXPORT_REQUIRED',
    };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    let txId = '';
    try {
      txId = await store.beginTransaction(actor.idToken);
      const [sourceSnap, dpSnap] = await Promise.all([
        store.getDoc(actor.idToken, `${policy.collectionName}/${recordId}`, txId),
        store.getDoc(actor.idToken, `dataProtectionRecords/${dpKey}`, txId),
      ]);

      // Idempotency: already permanently deleted
      if (dpSnap.exists && dpSnap.data?.status === 'permanently_deleted') {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: true,
          alreadyDeleted: true,
          record: dpSnap.data as unknown as DataProtectionRecord,
        };
      }

      // Active records MUST be archived first
      if (!dpSnap.exists || dpSnap.data?.status !== 'archived' || dpSnap.data?.archived !== true) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: 'Active records cannot be permanently deleted. Archive the record first.',
          code: 'ARCHIVE_REQUIRED',
        };
      }

      if (!sourceSnap.exists || !sourceSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Original record no longer exists in Firestore.' };
      }

      const sourceData = sourceSnap.data;
      const depCheck = await checkRecordDependencies(actor, moduleKey, recordId, sourceData, store, true);
      if (depCheck.protectionTier === 'protected' || depCheck.protectionTier === 'deletion_restricted') {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error: depCheck.protectionReason || 'This record is protected and cannot be permanently deleted.',
          code: 'PROTECTED_RECORD',
        };
      }

      if (depCheck.dependencies.length > 0) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: `Deletion blocked: ${depCheck.dependencies.length} dependent record group(s) still reference this item.`,
          code: 'HAS_DEPENDENCIES',
          details: depCheck.dependencies,
        };
      }

      const displayName = String(dpSnap.data.displayName || resolveRecordDisplayName(moduleKey, recordId, sourceData));
      const nowIso = new Date().toISOString();

      const updatedDp: Record<string, unknown> = preserveTimestamps({
        ...dpSnap.data,
        status: 'permanently_deleted',
        archived: false,
        deletedAt: SERVER_TIMESTAMP_SENTINEL,
        deletedByUid: actor.uid,
        deletedByEmail: actor.email || 'hioppa.lk@gmail.com',
        deletionReason,
        backupExportVerified: backupVerified,
        ...(backupVerified ? { backupExportId } : {}),
        recordSnapshotJson: buildCompactSnapshotJson(sourceData),
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });
      const encodedDp = encodeFirestorePayloadWithTransforms(updatedDp);

      const writes: FirestoreCommitWrite[] = [
        {
          delete: getDocumentResourceName(`${policy.collectionName}/${recordId}`),
          currentDocument: sourceSnap.updateTime ? { updateTime: sourceSnap.updateTime } : { exists: true },
        },
        {
          update: {
            name: getDocumentResourceName(`dataProtectionRecords/${dpKey}`),
            fields: encodedDp.fields,
          },
          currentDocument: { exists: true },
          updateTransforms: encodedDp.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'PERMANENT_DELETE',
          'dataProtection',
          moduleKey,
          recordId,
          `Permanently deleted archived ${policy.label} record "${displayName}" (${recordId}). Reason: ${deletionReason}`,
          JSON.stringify({ status: 'archived', recordId, backupVerified }),
          JSON.stringify({ status: 'permanently_deleted', reason: deletionReason })
        ),
      ];

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        alreadyDeleted: false,
        record: {
          ...(dpSnap.data as unknown as DataProtectionRecord),
          status: 'permanently_deleted',
          archived: false,
          deletedAt: nowIso,
          deletedByUid: actor.uid,
          deletedByEmail: actor.email || 'hioppa.lk@gmail.com',
          deletionReason,
          backupExportVerified: backupVerified,
          backupExportId: backupVerified ? backupExportId : undefined,
          updatedAt: nowIso,
        },
      };
    } catch (err) {
      if (txId) await store.rollbackTransaction(actor.idToken, txId);
      if (attempt === 0 && isRetryableTransactionError(err)) continue;
      return {
        ok: false,
        status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
        error: toSafeUserMessage(err, 'Permanent deletion failed. No records were removed.'),
      };
    }
  }
  return { ok: false, status: 409, error: 'Deletion request conflicted with another update. Please retry.' };
}

export interface CreateBackupExportInput {
  moduleKey: unknown;
  format: unknown;
  includeArchived?: unknown;
  purpose?: unknown;
  targetRecordId?: unknown;
}

export async function executeCreateBackupExport(
  actor: VerifiedDataProtectionActor,
  input: CreateBackupExportInput,
  store: DataProtectionRestStore = defaultDataProtectionRestStore
): Promise<
  | {
      ok: true;
      exportRecord: DataProtectionExportRecord;
      filename: string;
      mimeType: string;
      content: string;
    }
  | DataProtectionOperationError
> {
  if (!isValidDataProtectionModuleKey(input.moduleKey)) {
    return { ok: false, status: 400, error: 'Invalid module selected for backup export.' };
  }
  const moduleKey = input.moduleKey;
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  const format: 'json' | 'csv' = input.format === 'csv' ? 'csv' : 'json';
  const includeArchived = Boolean(input.includeArchived);
  const purpose: 'scheduled_backup' | 'pre_deletion_safeguard' =
    input.purpose === 'pre_deletion_safeguard' ? 'pre_deletion_safeguard' : 'scheduled_backup';
  const targetRecordId = sanitizeSingleLine(String(input.targetRecordId || ''), 128);

  if (!canActorExportModule(actor, moduleKey)) {
    return {
      ok: false,
      status: 403,
      error: `You do not have permission to export ${policy.label} records.`,
    };
  }

  let rows: Array<{ id: string; data: Record<string, unknown> }> = [];
  let targetRecordKey: string | undefined;

  if (purpose === 'pre_deletion_safeguard' && targetRecordId) {
    if (!VALID_DP_DOC_ID_RE.test(targetRecordId)) {
      return { ok: false, status: 400, error: 'Invalid target record ID for safeguard export.' };
    }
    const snap = await store.getDoc(actor.idToken, `${policy.collectionName}/${targetRecordId}`);
    if (!snap.exists || !snap.data) {
      return { ok: false, status: 404, error: 'Target record not found for backup export.' };
    }
    rows = [{ id: targetRecordId, data: snap.data }];
    targetRecordKey = deriveDataProtectionKey(policy.collectionName, targetRecordId);
  } else {
    const queried = await store.runQuery(actor.idToken, {
      from: [{ collectionId: policy.collectionName }],
      limit: 500,
    });
    rows = queried
      .filter((r) => {
        if (includeArchived) return true;
        return r.data.archived !== true && r.data.status !== 'archived';
      })
      .map((r) => ({ id: r.id, data: r.data }));
  }

  const sanitizedRows = rows.map((r) => ({
    id: r.id,
    ...sanitizeSnapshotData(r.data),
  }));

  const exportedAt = new Date().toISOString();
  const content =
    format === 'csv'
      ? recordsToSafeCsv(sanitizedRows)
      : JSON.stringify(
          {
            brand: 'HI OPPA',
            company: 'HANGUK ECO TRADE LANKA PRIVATE LIMITED',
            notice: 'Point-in-time module export copy. Not an automated full Firestore database backup. Store securely.',
            moduleKey,
            moduleLabel: policy.label,
            collectionName: policy.collectionName,
            includeArchived,
            exportedAt,
            recordCount: sanitizedRows.length,
            records: sanitizedRows,
          },
          null,
          2
        );

  const checksumSha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
  const exportId = makeAuditId('dp_exp');

  const exportPayload: Record<string, unknown> = {
    id: exportId,
    moduleKey,
    moduleLabel: policy.label,
    format,
    includeArchived,
    recordCount: sanitizedRows.length,
    checksumSha256,
    purpose,
    ...(targetRecordKey ? { targetRecordKey } : {}),
    exportedByUid: actor.uid,
    exportedByEmail: actor.email || 'unknown@hioppa.lk',
    exportedByRole: actor.role,
    status: 'verified',
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };

  const encodedExport = encodeFirestorePayloadWithTransforms(exportPayload);

  await store.commitTransaction(actor.idToken, [
    {
      update: {
        name: getDocumentResourceName(`dataProtectionExports/${exportId}`),
        fields: encodedExport.fields,
      },
      currentDocument: { exists: false },
      updateTransforms: encodedExport.updateTransforms,
    },
    buildAuditWrite(
      actor,
      'BACKUP_EXPORT',
      'dataProtection',
      moduleKey,
      targetRecordId || moduleKey,
      `Created verified ${format.toUpperCase()} export (${sanitizedRows.length} records) for ${policy.label}.`,
      undefined,
      JSON.stringify({ exportId, format, recordCount: sanitizedRows.length, checksumSha256: checksumSha256.slice(0, 16) })
    ),
  ]);

  const dateStamp = exportedAt.slice(0, 10);
  const filename =
    purpose === 'pre_deletion_safeguard' && targetRecordId
      ? `hi-oppa-safeguard-${moduleKey}-${targetRecordId}-${dateStamp}.${format}`
      : `hi-oppa-backup-${moduleKey}-${dateStamp}.${format}`;

  return {
    ok: true,
    exportRecord: {
      id: exportId,
      moduleKey,
      moduleLabel: policy.label,
      format,
      includeArchived,
      recordCount: sanitizedRows.length,
      checksumSha256,
      purpose,
      targetRecordKey,
      exportedByUid: actor.uid,
      exportedByEmail: actor.email || 'unknown@hioppa.lk',
      exportedByRole: actor.role,
      status: 'verified',
      createdAt: exportedAt,
    },
    filename,
    mimeType: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    content,
  };
}

export async function queryDataProtectionOverview(
  actor: VerifiedDataProtectionActor,
  store: DataProtectionRestStore = defaultDataProtectionRestStore
): Promise<{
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
}> {
  const [dpRows, exportRows, auditRows] = await Promise.all([
    store
      .runQuery(actor.idToken, {
        from: [{ collectionId: 'dataProtectionRecords' }],
        limit: 500,
      })
      .catch(() => []),
    store
      .runQuery(actor.idToken, {
        from: [{ collectionId: 'dataProtectionExports' }],
        limit: 100,
      })
      .catch(() => []),
    store
      .runQuery(actor.idToken, {
        from: [{ collectionId: 'auditLogs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'module' },
            op: 'EQUAL',
            value: { stringValue: 'dataProtection' },
          },
        },
        limit: 150,
      })
      .catch(() => []),
  ]);

  const records = dpRows
    .map((r) => ({ id: r.id, ...r.data }) as DataProtectionRecord)
    .filter((rec) => {
      if (actor.role === 'owner') return true;
      const policy = DATA_PROTECTION_MODULES[rec.moduleKey];
      return Boolean(policy && actorHasModulePermission(actor, policy.permissionModuleKey, 'view'));
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const exports = exportRows
    .map((r) => ({ id: r.id, ...r.data }) as DataProtectionExportRecord)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const auditEntries: Array<Record<string, unknown>> = auditRows
    .map((r) => ({ id: r.id, ...r.data } as Record<string, unknown>))
    .filter((entry) => actor.role === 'owner' || entry.actorUid === actor.uid || actorHasModulePermission(actor, 'auditLogs', 'view'))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const archivedCountByModule = new Map<string, number>();
  for (const rec of records) {
    if (rec.status === 'archived') {
      archivedCountByModule.set(rec.moduleKey, (archivedCountByModule.get(rec.moduleKey) || 0) + 1);
    }
  }

  const permittedModules = DATA_PROTECTION_MODULE_LIST.filter(
    (m) => actor.role === 'owner' || actorHasModulePermission(actor, m.permissionModuleKey, 'view')
  );

  const moduleCounts = await Promise.all(
    permittedModules.map(async (m) => {
      try {
        const docs = await store.runQuery(actor.idToken, {
          from: [{ collectionId: m.collectionName }],
          select: { fields: [{ fieldPath: 'status' }, { fieldPath: 'archived' }] },
          limit: 500,
        });
        const activeCount = docs.filter(
          (d) => d.data.archived !== true && d.data.status !== 'archived'
        ).length;
        return {
          moduleKey: m.key,
          label: m.label,
          activeCount,
          archivedCount: archivedCountByModule.get(m.key) || 0,
          allowPermanentDelete: m.allowPermanentDelete,
        };
      } catch {
        return {
          moduleKey: m.key,
          label: m.label,
          activeCount: 0,
          archivedCount: archivedCountByModule.get(m.key) || 0,
          allowPermanentDelete: m.allowPermanentDelete,
        };
      }
    })
  );

  const totalActiveRecords = moduleCounts.reduce((acc, m) => acc + m.activeCount, 0);
  const archivedRecords = records.filter((r) => r.status === 'archived').length;
  const pendingPermanentDeletion = records.filter(
    (r) => r.status === 'archived' && r.protectionTier === 'eligible'
  ).length;
  const recentlyRestored = records.filter((r) => r.status === 'restored').length;
  const permanentlyDeleted = records.filter((r) => r.status === 'permanently_deleted').length;

  return {
    stats: {
      totalActiveRecords,
      archivedRecords,
      pendingPermanentDeletion,
      recentlyRestored,
      permanentlyDeleted,
      verifiedExports: exports.length,
    },
    moduleCounts,
    records,
    exports,
    auditEntries,
  };
}
