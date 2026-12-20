import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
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
import {
  calculateLandedCostSnapshot,
  isValidCurrencyCode,
  sanitizeDocumentRefs,
  sanitizeShippingMethod,
  VALID_ALLOCATION_METHODS,
  VALID_EDITABLE_SHIPMENT_STATUSES,
  VALID_EXPENSE_GROUPS,
} from './landed-cost-engine';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  DirectorPermissions,
  LandedCostAllocationMethod,
  LandedCostCalculationSnapshot,
  LandedCostCustomCategory,
  LandedCostExpenseGroup,
  LandedCostShipment,
  LandedCostShipmentItem,
  LandedCostShipmentStatus,
  PermissionAction,
  WorkspaceRole,
} from './types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from './verify-owner-token';

export const VALID_LC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface VerifiedLandedCostActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
  idToken: string;
  permissions: DirectorPermissions | null;
}

export type LandedCostAuthOutcome =
  | { ok: true; actor: VerifiedLandedCostActor }
  | { ok: false; status: number; error: string };

export interface LandedCostRestStore {
  beginTransaction: (idToken: string) => Promise<string>;
  getDoc: typeof getFirestoreRestDoc;
  commitTransaction: typeof commitFirestoreTransaction;
  rollbackTransaction: typeof rollbackFirestoreTransaction;
  runQuery: typeof runFirestoreRestQuery;
}

export const defaultLandedCostRestStore: LandedCostRestStore = {
  beginTransaction: beginFirestoreTransaction,
  getDoc: getFirestoreRestDoc,
  commitTransaction: commitFirestoreTransaction,
  rollbackTransaction: rollbackFirestoreTransaction,
  runQuery: runFirestoreRestQuery,
};

export interface LandedCostOperationError {
  ok: false;
  status: number;
  error: string;
  code?: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function preserveTimestamps(
  data: Record<string, unknown>,
  fields: string[] = ['createdAt', 'updatedAt', 'finalizedAt', 'cancelledAt']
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

export function actorHasLandedCostPermission(
  actor: VerifiedLandedCostActor,
  action: PermissionAction
): boolean {
  if (actor.role === 'owner') return true;
  if (!actor.permissions) return false;
  const set = actor.permissions.landedCosts;
  if (!set) return false;
  if (action !== 'view' && !set.view) return false;
  return Boolean(set[action]);
}

export async function authenticateLandedCostActor(
  req: NextRequest
): Promise<LandedCostAuthOutcome> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access Landed Cost & Shipments.',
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
      error: 'Your account is not authorized for Landed Cost & Shipments.',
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
  actor: VerifiedLandedCostActor,
  action: 'CREATE' | 'UPDATE' | 'FINALIZE' | 'CANCEL' | 'CREATE_CATEGORY' | 'TOGGLE_CATEGORY' | 'EXPORT',
  entityType: string,
  entityId: string,
  summary: string,
  previousValues?: string,
  updatedValues?: string
): FirestoreCommitWrite {
  const auditId = makeId('lc_aud');
  const payload: Record<string, unknown> = {
    id: auditId,
    actorUid: actor.uid,
    actorEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
    actorRole: actor.role,
    module: 'landedCosts',
    action,
    entityType: entityType.slice(0, 60),
    entityId: entityId.slice(0, 128),
    summary: sanitizeSingleLine(summary, 480) || action,
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };
  if (previousValues) payload.previousValues = previousValues.slice(0, 500);
  if (updatedValues) payload.updatedValues = updatedValues.slice(0, 500);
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

function sanitizeShipmentItems(raw: unknown): LandedCostShipmentItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('At least one product line is required.');
  }
  if (raw.length > 200) {
    throw new Error('Maximum 200 product lines allowed per shipment.');
  }
  return raw.map((entry, idx) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const productId = sanitizeSingleLine(String(obj.productId || ''), 128);
    if (!productId || !VALID_LC_ID_RE.test(productId)) {
      throw new Error(`Invalid product selected on line ${idx + 1}.`);
    }
    const lineId = sanitizeSingleLine(String(obj.lineId || `line_${idx + 1}`), 64).replace(/[^a-zA-Z0-9_-]/g, '_');
    const productName = sanitizeSingleLine(String(obj.productName || ''), 180);
    const sku = sanitizeSingleLine(String(obj.sku || ''), 64);
    if (!productName) {
      throw new Error(`Product name is required on line ${idx + 1}.`);
    }
    const variantId = sanitizeSingleLine(String(obj.variantId || ''), 80);
    const variantLabel = sanitizeSingleLine(String(obj.variantLabel || ''), 100);
    const quantity = Number(obj.quantity);
    const unitPriceForeign = Number(obj.unitPriceForeign);

    const hasWeight = obj.unitWeightKg !== undefined && obj.unitWeightKg !== null && obj.unitWeightKg !== '';
    const hasVolume = obj.unitVolumeCbm !== undefined && obj.unitVolumeCbm !== null && obj.unitVolumeCbm !== '';
    const unitWeightKg = hasWeight ? Number(obj.unitWeightKg) : undefined;
    const unitVolumeCbm = hasVolume ? Number(obj.unitVolumeCbm) : undefined;

    return {
      lineId,
      productId,
      productName,
      sku: sku || productId,
      ...(variantId ? { variantId } : {}),
      ...(variantLabel ? { variantLabel } : {}),
      quantity,
      unitPriceForeign,
      ...(unitWeightKg !== undefined ? { unitWeightKg } : {}),
      ...(unitVolumeCbm !== undefined ? { unitVolumeCbm } : {}),
    };
  });
}

function sanitizeExpenseInputs(
  raw: unknown,
  defaultCurrency: string,
  defaultRate: number
) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 100) {
    throw new Error('Maximum 100 expense lines allowed per shipment.');
  }
  return raw.map((entry, idx) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const expenseId = sanitizeSingleLine(String(obj.expenseId || `exp_${idx + 1}`), 64).replace(/[^a-zA-Z0-9_-]/g, '_');
    const groupRaw = String(obj.group || 'international');
    if (!VALID_EXPENSE_GROUPS.has(groupRaw)) {
      throw new Error(`Invalid expense group on expense line ${idx + 1}.`);
    }
    const methodRaw = String(obj.allocationMethod || 'value');
    if (!VALID_ALLOCATION_METHODS.has(methodRaw)) {
      throw new Error(`Invalid allocation method on expense line ${idx + 1}.`);
    }
    const currency = sanitizeSingleLine(String(obj.currency || defaultCurrency), 10).toUpperCase();
    if (!isValidCurrencyCode(currency)) {
      throw new Error(`Invalid currency code on expense line ${idx + 1}.`);
    }
    const exchangeRateToLkr =
      currency === 'LKR'
        ? 1
        : obj.exchangeRateToLkr !== undefined && obj.exchangeRateToLkr !== ''
          ? Number(obj.exchangeRateToLkr)
          : currency === defaultCurrency
            ? defaultRate
            : 0;
    const referenceNo = sanitizeSingleLine(String(obj.referenceNo || ''), 80);

    return {
      expenseId,
      group: groupRaw as LandedCostExpenseGroup,
      categoryId: sanitizeSingleLine(String(obj.categoryId || 'loc_other'), 80) || 'loc_other',
      categoryLabel: sanitizeSingleLine(String(obj.categoryLabel || 'Other Expense'), 100) || 'Other Expense',
      description: sanitizeSingleLine(String(obj.description || ''), 240),
      currency,
      exchangeRateToLkr,
      amountForeign: Number(obj.amountForeign),
      allocationMethod: methodRaw as LandedCostAllocationMethod,
      ...(referenceNo ? { referenceNo } : {}),
    };
  });
}

function sanitizeIsoDate(raw: unknown, fieldName: string, required = false): string | undefined {
  const val = sanitizeSingleLine(String(raw || ''), 20);
  if (!val) {
    if (required) throw new Error(`${fieldName} is required.`);
    return undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    throw new Error(`${fieldName} must use YYYY-MM-DD format.`);
  }
  return val;
}

export async function listLandedCostData(
  actor: VerifiedLandedCostActor,
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<
  | {
      ok: true;
      shipments: LandedCostShipment[];
      categories: LandedCostCustomCategory[];
    }
  | LandedCostOperationError
> {
  if (!actorHasLandedCostPermission(actor, 'view')) {
    return { ok: false, status: 403, error: 'You do not have permission to view Landed Cost & Shipments.' };
  }
  try {
    const [shipmentRows, categoryRows] = await Promise.all([
      store.runQuery(actor.idToken, {
        from: [{ collectionId: 'landedCostShipments' }],
        limit: 200,
      }),
      store.runQuery(actor.idToken, {
        from: [{ collectionId: 'landedCostCategories' }],
        limit: 100,
      }),
    ]);

    const shipments = shipmentRows
      .map((r) => ({ id: r.id, ...r.data }) as LandedCostShipment)
      .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

    const categories = categoryRows
      .map((r) => ({ id: r.id, ...r.data }) as LandedCostCustomCategory)
      .sort((a, b) => a.label.localeCompare(b.label));

    return { ok: true, shipments, categories };
  } catch (err) {
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Unable to load landed cost records.'),
    };
  }
}

export interface ShipmentWriteInput {
  shipmentId?: unknown;
  expectedRevision?: unknown;
  requestKey?: unknown;
  shipmentReference: unknown;
  supplierId: unknown;
  supplierName: unknown;
  purchaseOrderId?: unknown;
  purchaseOrderNumber?: unknown;
  originCountry: unknown;
  destinationWarehouse?: unknown;
  shippingMethod: unknown;
  currency: unknown;
  exchangeRateToLkr: unknown;
  shipmentDate: unknown;
  estimatedArrivalDate?: unknown;
  actualArrivalDate?: unknown;
  status?: unknown;
  notes?: unknown;
  documents?: unknown;
  items: unknown;
  expenses: unknown;
}

export function previewLandedCostCalculation(
  actor: VerifiedLandedCostActor,
  input: {
    currency: unknown;
    exchangeRateToLkr: unknown;
    items: unknown;
    expenses: unknown;
  }
): { ok: true; snapshot: LandedCostCalculationSnapshot } | LandedCostOperationError {
  if (!actorHasLandedCostPermission(actor, 'view')) {
    return { ok: false, status: 403, error: 'You do not have permission to calculate landed costs.' };
  }
  try {
    const currency = sanitizeSingleLine(String(input.currency || ''), 10).toUpperCase();
    const exchangeRateToLkr = currency === 'LKR' ? 1 : Number(input.exchangeRateToLkr);
    const items = sanitizeShipmentItems(input.items);
    const expenses = sanitizeExpenseInputs(input.expenses, currency, exchangeRateToLkr);
    const calc = calculateLandedCostSnapshot({
      currency,
      exchangeRateToLkr,
      items,
      expenses,
    });
    return { ok: true, snapshot: calc.snapshot };
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : 'Invalid landed cost inputs.',
    };
  }
}

export async function executeCreateShipment(
  actor: VerifiedLandedCostActor,
  input: ShipmentWriteInput,
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; shipment: LandedCostShipment; duplicate?: boolean } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'create')) {
    return { ok: false, status: 403, error: 'You do not have permission to create shipments.' };
  }

  let validated: {
    shipmentReference: string;
    requestKey?: string;
    supplierId: string;
    supplierName: string;
    purchaseOrderId?: string;
    purchaseOrderNumber?: string;
    originCountry: string;
    destinationWarehouse: string;
    shippingMethod: ReturnType<typeof sanitizeShippingMethod>;
    currency: string;
    exchangeRateToLkr: number;
    shipmentDate: string;
    estimatedArrivalDate?: string;
    actualArrivalDate?: string;
    status: LandedCostShipmentStatus;
    notes?: string;
    documents: ReturnType<typeof sanitizeDocumentRefs>;
    items: LandedCostShipmentItem[];
    normalizedExpenses: ReturnType<typeof calculateLandedCostSnapshot>['normalizedExpenses'];
    snapshot: LandedCostCalculationSnapshot;
  };

  try {
    const shipmentReference = sanitizeSingleLine(String(input.shipmentReference || ''), 80);
    if (shipmentReference.length < 2) {
      return { ok: false, status: 400, error: 'Shipment reference number is required (min 2 characters).' };
    }
    const requestKey = sanitizeSingleLine(String(input.requestKey || ''), 128) || undefined;
    const supplierId = sanitizeSingleLine(String(input.supplierId || ''), 128);
    const supplierName = sanitizeSingleLine(String(input.supplierName || ''), 160);
    if (!supplierId || !VALID_LC_ID_RE.test(supplierId) || !supplierName) {
      return { ok: false, status: 400, error: 'Please select a valid supplier.' };
    }
    const purchaseOrderId = sanitizeSingleLine(String(input.purchaseOrderId || ''), 128) || undefined;
    if (purchaseOrderId && !VALID_LC_ID_RE.test(purchaseOrderId)) {
      return { ok: false, status: 400, error: 'Invalid purchase order identifier.' };
    }
    const purchaseOrderNumber = sanitizeSingleLine(String(input.purchaseOrderNumber || ''), 80) || undefined;
    const originCountry = sanitizeSingleLine(String(input.originCountry || ''), 80);
    if (originCountry.length < 2) {
      return { ok: false, status: 400, error: 'Origin country is required.' };
    }
    const destinationWarehouse =
      sanitizeSingleLine(String(input.destinationWarehouse || 'Matara Warehouse'), 120) || 'Matara Warehouse';
    const shippingMethod = sanitizeShippingMethod(input.shippingMethod);
    const currency = sanitizeSingleLine(String(input.currency || ''), 10).toUpperCase();
    const exchangeRateToLkr = currency === 'LKR' ? 1 : Number(input.exchangeRateToLkr);
    const shipmentDate = sanitizeIsoDate(input.shipmentDate, 'Shipment date', true)!;
    const estimatedArrivalDate = sanitizeIsoDate(input.estimatedArrivalDate, 'Estimated arrival date');
    const actualArrivalDate = sanitizeIsoDate(input.actualArrivalDate, 'Actual arrival date');

    const rawStatus = String(input.status || 'draft');
    const status: LandedCostShipmentStatus = VALID_EDITABLE_SHIPMENT_STATUSES.has(rawStatus)
      ? (rawStatus as LandedCostShipmentStatus)
      : 'draft';

    const notes = sanitizePlainText(String(input.notes || ''), 2000) || undefined;
    const documents = sanitizeDocumentRefs(input.documents);
    const items = sanitizeShipmentItems(input.items);
    const expenses = sanitizeExpenseInputs(input.expenses, currency, exchangeRateToLkr);

    const calc = calculateLandedCostSnapshot({
      currency,
      exchangeRateToLkr,
      items,
      expenses,
    });

    validated = {
      shipmentReference,
      requestKey,
      supplierId,
      supplierName,
      purchaseOrderId,
      purchaseOrderNumber,
      originCountry,
      destinationWarehouse,
      shippingMethod,
      currency: calc.normalizedCurrency,
      exchangeRateToLkr: calc.normalizedExchangeRate,
      shipmentDate,
      estimatedArrivalDate,
      actualArrivalDate,
      status,
      notes,
      documents,
      items,
      normalizedExpenses: calc.normalizedExpenses,
      snapshot: calc.snapshot,
    };
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : 'Invalid shipment data.',
    };
  }

  // Duplicate reference and idempotent requestKey check
  try {
    const existingRows = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'landedCostShipments' }],
      limit: 200,
    });
    if (validated.requestKey) {
      const sameReq = existingRows.find((r) => r.data.requestKey === validated.requestKey);
      if (sameReq) {
        return {
          ok: true,
          duplicate: true,
          shipment: { id: sameReq.id, ...sameReq.data } as LandedCostShipment,
        };
      }
    }
    const lowerRef = validated.shipmentReference.toLowerCase();
    const dupRef = existingRows.find(
      (r) => String(r.data.shipmentReference || '').trim().toLowerCase() === lowerRef
    );
    if (dupRef) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_REFERENCE',
        error: `Shipment reference "${validated.shipmentReference}" already exists. Use a unique reference number.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Unable to verify shipment reference uniqueness.'),
    };
  }

  const shipmentId = makeId('lcs');
  const nowIso = new Date().toISOString();

  const recordPayload: Record<string, unknown> = {
    id: shipmentId,
    shipmentReference: validated.shipmentReference,
    ...(validated.requestKey ? { requestKey: validated.requestKey } : {}),
    supplierId: validated.supplierId,
    supplierName: validated.supplierName,
    ...(validated.purchaseOrderId ? { purchaseOrderId: validated.purchaseOrderId } : {}),
    ...(validated.purchaseOrderNumber ? { purchaseOrderNumber: validated.purchaseOrderNumber } : {}),
    originCountry: validated.originCountry,
    destinationWarehouse: validated.destinationWarehouse,
    shippingMethod: validated.shippingMethod,
    currency: validated.currency,
    exchangeRateToLkr: validated.exchangeRateToLkr,
    shipmentDate: validated.shipmentDate,
    ...(validated.estimatedArrivalDate ? { estimatedArrivalDate: validated.estimatedArrivalDate } : {}),
    ...(validated.actualArrivalDate ? { actualArrivalDate: validated.actualArrivalDate } : {}),
    status: validated.status,
    ...(validated.notes ? { notes: validated.notes } : {}),
    documents: validated.documents,
    items: validated.items,
    expenses: validated.normalizedExpenses,
    calculationSnapshot: validated.snapshot,
    revision: 1,
    createdByUid: actor.uid,
    createdByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
    updatedByUid: actor.uid,
    updatedByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
    createdAt: SERVER_TIMESTAMP_SENTINEL,
    updatedAt: SERVER_TIMESTAMP_SENTINEL,
  };

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    const encoded = encodeFirestorePayloadWithTransforms(recordPayload);
    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`landedCostShipments/${shipmentId}`),
          fields: encoded.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encoded.updateTransforms,
      },
      buildAuditWrite(
        actor,
        'CREATE',
        'landedCostShipment',
        shipmentId,
        `Created landed cost shipment ${validated.shipmentReference} (${validated.supplierName}) with ${validated.items.length} item(s). Total landed cost: LKR ${validated.snapshot.totalLandedCostLkr.toFixed(2)}.`,
        undefined,
        JSON.stringify({
          ref: validated.shipmentReference,
          currency: validated.currency,
          rate: validated.exchangeRateToLkr,
          totalLandedCostLkr: validated.snapshot.totalLandedCostLkr,
        })
      ),
    ];

    await store.commitTransaction(actor.idToken, writes, txId);

    const created: LandedCostShipment = {
      ...(recordPayload as unknown as LandedCostShipment),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return { ok: true, shipment: created };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Failed to create landed cost shipment.'),
    };
  }
}

export async function executeUpdateShipment(
  actor: VerifiedLandedCostActor,
  input: ShipmentWriteInput,
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; shipment: LandedCostShipment } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'edit')) {
    return { ok: false, status: 403, error: 'You do not have permission to edit shipments.' };
  }

  const shipmentId = sanitizeSingleLine(String(input.shipmentId || ''), 128);
  if (!shipmentId || !VALID_LC_ID_RE.test(shipmentId)) {
    return { ok: false, status: 400, error: 'Invalid shipment identifier.' };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    let txId = '';
    try {
      txId = await store.beginTransaction(actor.idToken);
      const snap = await store.getDoc(actor.idToken, `landedCostShipments/${shipmentId}`, txId);
      if (!snap.exists || !snap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Shipment record not found.' };
      }

      const existing = snap.data as unknown as LandedCostShipment;
      if (existing.status === 'finalized' || existing.status === 'cancelled') {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          code: 'SHIPMENT_LOCKED',
          error: `This shipment is ${existing.status} and its historical exchange rate and cost snapshot are permanently locked.`,
        };
      }

      if (
        input.expectedRevision !== undefined &&
        Number(input.expectedRevision) !== Number(existing.revision)
      ) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          code: 'REVISION_CONFLICT',
          error: 'This shipment was updated by another user. Refresh and try again.',
        };
      }

      let validated;
      try {
        const supplierId = sanitizeSingleLine(String(input.supplierId || existing.supplierId), 128);
        const supplierName = sanitizeSingleLine(String(input.supplierName || existing.supplierName), 160);
        if (!supplierId || !VALID_LC_ID_RE.test(supplierId) || !supplierName) {
          throw new Error('Please select a valid supplier.');
        }
        const purchaseOrderId = sanitizeSingleLine(String(input.purchaseOrderId || ''), 128) || undefined;
        if (purchaseOrderId && !VALID_LC_ID_RE.test(purchaseOrderId)) {
          throw new Error('Invalid purchase order identifier.');
        }
        const purchaseOrderNumber = sanitizeSingleLine(String(input.purchaseOrderNumber || ''), 80) || undefined;
        const originCountry = sanitizeSingleLine(String(input.originCountry || existing.originCountry), 80);
        if (originCountry.length < 2) throw new Error('Origin country is required.');
        const destinationWarehouse =
          sanitizeSingleLine(String(input.destinationWarehouse || existing.destinationWarehouse), 120) ||
          'Matara Warehouse';
        const shippingMethod = sanitizeShippingMethod(input.shippingMethod || existing.shippingMethod);
        const currency = sanitizeSingleLine(String(input.currency || existing.currency), 10).toUpperCase();
        const exchangeRateToLkr = currency === 'LKR' ? 1 : Number(input.exchangeRateToLkr);
        const shipmentDate = sanitizeIsoDate(input.shipmentDate || existing.shipmentDate, 'Shipment date', true)!;
        const estimatedArrivalDate = sanitizeIsoDate(input.estimatedArrivalDate, 'Estimated arrival date');
        const actualArrivalDate = sanitizeIsoDate(input.actualArrivalDate, 'Actual arrival date');

        const rawStatus = String(input.status || existing.status);
        if (rawStatus === 'finalized' || rawStatus === 'cancelled') {
          throw new Error('Use the dedicated Finalize or Cancel action to lock this shipment.');
        }
        const status: LandedCostShipmentStatus = VALID_EDITABLE_SHIPMENT_STATUSES.has(rawStatus)
          ? (rawStatus as LandedCostShipmentStatus)
          : existing.status;

        const notes = sanitizePlainText(String(input.notes ?? existing.notes ?? ''), 2000) || undefined;
        const documents = sanitizeDocumentRefs(input.documents ?? existing.documents);
        const items = sanitizeShipmentItems(input.items);
        const expenses = sanitizeExpenseInputs(input.expenses, currency, exchangeRateToLkr);

        const calc = calculateLandedCostSnapshot({
          currency,
          exchangeRateToLkr,
          items,
          expenses,
        });

        validated = {
          supplierId,
          supplierName,
          purchaseOrderId,
          purchaseOrderNumber,
          originCountry,
          destinationWarehouse,
          shippingMethod,
          currency: calc.normalizedCurrency,
          exchangeRateToLkr: calc.normalizedExchangeRate,
          shipmentDate,
          estimatedArrivalDate,
          actualArrivalDate,
          status,
          notes,
          documents,
          items,
          normalizedExpenses: calc.normalizedExpenses,
          snapshot: calc.snapshot,
        };
      } catch (err) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: err instanceof Error ? err.message : 'Invalid shipment update data.',
        };
      }

      const nextRevision = Number(existing.revision) + 1;
      const nowIso = new Date().toISOString();

      const updatedPayload: Record<string, unknown> = preserveTimestamps({
        ...snap.data,
        id: existing.id,
        shipmentReference: existing.shipmentReference,
        supplierId: validated.supplierId,
        supplierName: validated.supplierName,
        originCountry: validated.originCountry,
        destinationWarehouse: validated.destinationWarehouse,
        shippingMethod: validated.shippingMethod,
        currency: validated.currency,
        exchangeRateToLkr: validated.exchangeRateToLkr,
        shipmentDate: validated.shipmentDate,
        status: validated.status,
        documents: validated.documents,
        items: validated.items,
        expenses: validated.normalizedExpenses,
        calculationSnapshot: validated.snapshot,
        revision: nextRevision,
        updatedByUid: actor.uid,
        updatedByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });

      if (validated.purchaseOrderId) updatedPayload.purchaseOrderId = validated.purchaseOrderId;
      else delete updatedPayload.purchaseOrderId;
      if (validated.purchaseOrderNumber) updatedPayload.purchaseOrderNumber = validated.purchaseOrderNumber;
      else delete updatedPayload.purchaseOrderNumber;
      if (validated.estimatedArrivalDate) updatedPayload.estimatedArrivalDate = validated.estimatedArrivalDate;
      else delete updatedPayload.estimatedArrivalDate;
      if (validated.actualArrivalDate) updatedPayload.actualArrivalDate = validated.actualArrivalDate;
      else delete updatedPayload.actualArrivalDate;
      if (validated.notes) updatedPayload.notes = validated.notes;
      else delete updatedPayload.notes;

      const encoded = encodeFirestorePayloadWithTransforms(updatedPayload);
      const writes: FirestoreCommitWrite[] = [
        {
          update: {
            name: getDocumentResourceName(`landedCostShipments/${shipmentId}`),
            fields: encoded.fields,
          },
          currentDocument: snap.updateTime ? { updateTime: snap.updateTime } : { exists: true },
          updateTransforms: encoded.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'UPDATE',
          'landedCostShipment',
          shipmentId,
          `Updated landed cost shipment ${existing.shipmentReference} (rev ${nextRevision}). Total landed cost: LKR ${validated.snapshot.totalLandedCostLkr.toFixed(2)}.`,
          JSON.stringify({
            rev: existing.revision,
            totalLandedCostLkr: existing.calculationSnapshot?.totalLandedCostLkr,
          }),
          JSON.stringify({
            rev: nextRevision,
            rate: validated.exchangeRateToLkr,
            totalLandedCostLkr: validated.snapshot.totalLandedCostLkr,
          })
        ),
      ];

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        shipment: {
          ...(updatedPayload as unknown as LandedCostShipment),
          createdAt: existing.createdAt,
          updatedAt: nowIso,
        },
      };
    } catch (err) {
      if (txId) await store.rollbackTransaction(actor.idToken, txId);
      if (attempt === 0 && isRetryableTransactionError(err)) continue;
      return {
        ok: false,
        status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
        error: toSafeUserMessage(err, 'Failed to update landed cost shipment.'),
      };
    }
  }
  return { ok: false, status: 409, error: 'Update conflicted with another save. Please retry.' };
}

export async function executeFinalizeShipment(
  actor: VerifiedLandedCostActor,
  input: { shipmentId: unknown; expectedRevision?: unknown },
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; alreadyFinalized?: boolean; shipment: LandedCostShipment } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'approve')) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Owner or a Director with Landed Cost Approve permission can finalize shipments.',
    };
  }
  const shipmentId = sanitizeSingleLine(String(input.shipmentId || ''), 128);
  if (!shipmentId || !VALID_LC_ID_RE.test(shipmentId)) {
    return { ok: false, status: 400, error: 'Invalid shipment identifier.' };
  }

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `landedCostShipments/${shipmentId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Shipment record not found.' };
    }
    const existing = snap.data as unknown as LandedCostShipment;
    if (existing.status === 'finalized') {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: true, alreadyFinalized: true, shipment: existing };
    }
    if (existing.status === 'cancelled') {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 409, error: 'Cancelled shipments cannot be finalized.' };
    }
    if (
      input.expectedRevision !== undefined &&
      Number(input.expectedRevision) !== Number(existing.revision)
    ) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 409, error: 'Shipment changed before finalizing. Please refresh.' };
    }

    // Re-verify calculation integrity server-side prior to locking
    const calc = calculateLandedCostSnapshot({
      currency: existing.currency,
      exchangeRateToLkr: existing.exchangeRateToLkr,
      items: existing.items,
      expenses: existing.expenses,
    });

    const nextRevision = Number(existing.revision) + 1;
    const nowIso = new Date().toISOString();
    const updatedPayload: Record<string, unknown> = preserveTimestamps({
      ...snap.data,
      status: 'finalized',
      expenses: calc.normalizedExpenses,
      calculationSnapshot: calc.snapshot,
      revision: nextRevision,
      finalizedAt: SERVER_TIMESTAMP_SENTINEL,
      finalizedByUid: actor.uid,
      finalizedByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
      updatedByUid: actor.uid,
      updatedByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    });

    const encoded = encodeFirestorePayloadWithTransforms(updatedPayload);
    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`landedCostShipments/${shipmentId}`),
          fields: encoded.fields,
        },
        currentDocument: snap.updateTime ? { updateTime: snap.updateTime } : { exists: true },
        updateTransforms: encoded.updateTransforms,
      },
      buildAuditWrite(
        actor,
        'FINALIZE',
        'landedCostShipment',
        shipmentId,
        `Finalized and locked landed cost snapshot for ${existing.shipmentReference}. Total: LKR ${calc.snapshot.totalLandedCostLkr.toFixed(2)}.`,
        JSON.stringify({ status: existing.status, rev: existing.revision }),
        JSON.stringify({ status: 'finalized', rev: nextRevision, totalLandedCostLkr: calc.snapshot.totalLandedCostLkr })
      ),
    ];

    await store.commitTransaction(actor.idToken, writes, txId);

    return {
      ok: true,
      shipment: {
        ...(updatedPayload as unknown as LandedCostShipment),
        createdAt: existing.createdAt,
        finalizedAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Failed to finalize shipment.'),
    };
  }
}

export async function executeCancelShipment(
  actor: VerifiedLandedCostActor,
  input: { shipmentId: unknown; reason: unknown },
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; alreadyCancelled?: boolean; shipment: LandedCostShipment } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'edit')) {
    return { ok: false, status: 403, error: 'You do not have permission to cancel shipments.' };
  }
  const shipmentId = sanitizeSingleLine(String(input.shipmentId || ''), 128);
  const reason = sanitizePlainText(String(input.reason || ''), 400);
  if (!shipmentId || !VALID_LC_ID_RE.test(shipmentId)) {
    return { ok: false, status: 400, error: 'Invalid shipment identifier.' };
  }
  if (reason.length < 3) {
    return { ok: false, status: 400, error: 'Please provide a cancellation reason (at least 3 characters).' };
  }

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `landedCostShipments/${shipmentId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Shipment record not found.' };
    }
    const existing = snap.data as unknown as LandedCostShipment;
    if (existing.status === 'cancelled') {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: true, alreadyCancelled: true, shipment: existing };
    }
    if (existing.status === 'finalized') {
      await store.rollbackTransaction(actor.idToken, txId);
      return {
        ok: false,
        status: 409,
        error: 'Finalized shipments are locked for historical accuracy and cannot be cancelled.',
      };
    }

    const nextRevision = Number(existing.revision) + 1;
    const nowIso = new Date().toISOString();
    const updatedPayload: Record<string, unknown> = preserveTimestamps({
      ...snap.data,
      status: 'cancelled',
      revision: nextRevision,
      cancelledAt: SERVER_TIMESTAMP_SENTINEL,
      cancelledByUid: actor.uid,
      cancelledByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
      cancelReason: reason,
      updatedByUid: actor.uid,
      updatedByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    });

    const encoded = encodeFirestorePayloadWithTransforms(updatedPayload);
    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`landedCostShipments/${shipmentId}`),
          fields: encoded.fields,
        },
        currentDocument: snap.updateTime ? { updateTime: snap.updateTime } : { exists: true },
        updateTransforms: encoded.updateTransforms,
      },
      buildAuditWrite(
        actor,
        'CANCEL',
        'landedCostShipment',
        shipmentId,
        `Cancelled landed cost shipment ${existing.shipmentReference}. Reason: ${reason}`,
        JSON.stringify({ status: existing.status }),
        JSON.stringify({ status: 'cancelled', reason })
      ),
    ];

    await store.commitTransaction(actor.idToken, writes, txId);

    return {
      ok: true,
      shipment: {
        ...(updatedPayload as unknown as LandedCostShipment),
        createdAt: existing.createdAt,
        cancelledAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Failed to cancel shipment.'),
    };
  }
}

export async function executeCreateCostCategory(
  actor: VerifiedLandedCostActor,
  input: {
    group: unknown;
    label: unknown;
    description?: unknown;
    defaultAllocationMethod: unknown;
  },
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; category: LandedCostCustomCategory } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'create')) {
    return { ok: false, status: 403, error: 'You do not have permission to create custom cost categories.' };
  }
  const group = String(input.group || 'custom');
  if (!VALID_EXPENSE_GROUPS.has(group)) {
    return { ok: false, status: 400, error: 'Invalid cost category group.' };
  }
  const label = sanitizeSingleLine(String(input.label || ''), 80);
  if (label.length < 2) {
    return { ok: false, status: 400, error: 'Category label must be at least 2 characters.' };
  }
  const description = sanitizeSingleLine(String(input.description || ''), 240) || undefined;
  const method = String(input.defaultAllocationMethod || 'value');
  if (!VALID_ALLOCATION_METHODS.has(method)) {
    return { ok: false, status: 400, error: 'Invalid default allocation method.' };
  }

  const categoryId = makeId('lcc');
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id: categoryId,
    group,
    label,
    ...(description ? { description } : {}),
    defaultAllocationMethod: method,
    active: true,
    createdByUid: actor.uid,
    createdByEmail: (actor.email || 'unknown@hioppa.lk').slice(0, 160),
    createdAt: SERVER_TIMESTAMP_SENTINEL,
    updatedAt: SERVER_TIMESTAMP_SENTINEL,
  };

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    const encoded = encodeFirestorePayloadWithTransforms(payload);
    await store.commitTransaction(
      actor.idToken,
      [
        {
          update: {
            name: getDocumentResourceName(`landedCostCategories/${categoryId}`),
            fields: encoded.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encoded.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'CREATE_CATEGORY',
          'landedCostCategory',
          categoryId,
          `Created custom landed cost category "${label}" (${group}).`
        ),
      ],
      txId
    );

    return {
      ok: true,
      category: {
        ...(payload as unknown as LandedCostCustomCategory),
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Failed to create custom cost category.'),
    };
  }
}

export async function executeToggleCostCategory(
  actor: VerifiedLandedCostActor,
  input: { categoryId: unknown; active: unknown },
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true; category: LandedCostCustomCategory } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'edit')) {
    return { ok: false, status: 403, error: 'You do not have permission to edit custom cost categories.' };
  }
  const categoryId = sanitizeSingleLine(String(input.categoryId || ''), 128);
  if (!categoryId || !VALID_LC_ID_RE.test(categoryId)) {
    return { ok: false, status: 400, error: 'Invalid category identifier.' };
  }
  const active = Boolean(input.active);

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `landedCostCategories/${categoryId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Custom cost category not found.' };
    }
    const existing = snap.data as unknown as LandedCostCustomCategory;
    const payload = preserveTimestamps({
      ...snap.data,
      active,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    });
    const encoded = encodeFirestorePayloadWithTransforms(payload);
    await store.commitTransaction(
      actor.idToken,
      [
        {
          update: {
            name: getDocumentResourceName(`landedCostCategories/${categoryId}`),
            fields: encoded.fields,
          },
          currentDocument: snap.updateTime ? { updateTime: snap.updateTime } : { exists: true },
          updateTransforms: encoded.updateTransforms,
        },
        buildAuditWrite(
          actor,
          'TOGGLE_CATEGORY',
          'landedCostCategory',
          categoryId,
          `${active ? 'Activated' : 'Deactivated'} custom landed cost category "${existing.label}".`
        ),
      ],
      txId
    );

    return {
      ok: true,
      category: {
        ...existing,
        active,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Failed to update custom cost category.'),
    };
  }
}

export async function logLandedCostExport(
  actor: VerifiedLandedCostActor,
  input: { reportType: unknown; format: unknown; shipmentReference?: unknown },
  store: LandedCostRestStore = defaultLandedCostRestStore
): Promise<{ ok: true } | LandedCostOperationError> {
  if (!actorHasLandedCostPermission(actor, 'export')) {
    return { ok: false, status: 403, error: 'You do not have permission to export Landed Cost reports.' };
  }
  const reportType = sanitizeSingleLine(String(input.reportType || 'summary'), 60);
  const format = input.format === 'pdf' ? 'PDF' : 'CSV';
  const ref = sanitizeSingleLine(String(input.shipmentReference || 'all-shipments'), 80);

  let txId = '';
  try {
    txId = await store.beginTransaction(actor.idToken);
    await store.commitTransaction(
      actor.idToken,
      [
        buildAuditWrite(
          actor,
          'EXPORT',
          'landedCostReport',
          ref,
          `Exported Landed Cost ${reportType} report (${format}) for ${ref}.`
        ),
      ],
      txId
    );
    return { ok: true };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    return {
      ok: false,
      status: err instanceof FirestoreRestError && err.status === 403 ? 403 : 500,
      error: toSafeUserMessage(err, 'Export audit logging failed.'),
    };
  }
}
