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
  CategoryInputPayload,
  computeReceivingValuation,
  DEFAULT_PACKAGING_CATEGORIES,
  generatePackagingMovementNumber,
  MaterialInputPayload,
  roundCurrencyLkr,
  StockAdjustmentInputPayload,
  StockReceivingInputPayload,
  validateAndPlanStockAdjustment,
  validatePackagingCategoryInput,
  validatePackagingMaterialInput,
  validateStockReceivingInput,
} from './packaging-validation';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  PackagingCategoryRecord,
  PackagingMaterialRecord,
  PackagingMaterialStatus,
  PackagingMovementRecord,
  SupplierRecord,
  WorkspaceRole,
} from './types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from './verify-owner-token';

export interface VerifiedPackagingActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
  idToken: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  canReadOrders?: boolean;
  canReadWalkInSales?: boolean;
}

export type PackagingAuthOutcome =
  | { ok: true; actor: VerifiedPackagingActor }
  | { ok: false; status: number; error: string };

export const VALID_PACKAGING_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface PackagingRestStore {
  beginTransaction: (idToken: string) => Promise<string>;
  getDoc: typeof getFirestoreRestDoc;
  commitTransaction: typeof commitFirestoreTransaction;
  rollbackTransaction: typeof rollbackFirestoreTransaction;
  runQuery: typeof runFirestoreRestQuery;
}

export const defaultPackagingRestStore: PackagingRestStore = {
  beginTransaction: beginFirestoreTransaction,
  getDoc: getFirestoreRestDoc,
  commitTransaction: commitFirestoreTransaction,
  rollbackTransaction: rollbackFirestoreTransaction,
  runQuery: runFirestoreRestQuery,
};

export function preservePackagingTimestamps(
  data: Record<string, unknown>,
  fields: string[] = ['createdAt', 'updatedAt']
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...data };
  for (const field of fields) {
    const val = copy[field];
    if (typeof val === 'string' && val) {
      const parsed = new Date(val);
      if (!Number.isNaN(parsed.getTime())) {
        copy[field] = rawTimestamp(val);
      }
    }
  }
  return copy;
}

export function deriveMovementDocId(idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 28);
  return `pmov_${digest}`;
}

export async function authenticatePackagingActor(
  req: NextRequest,
  requiredAction: 'view' | 'create' | 'edit' | 'delete' | 'create_or_edit'
): Promise<PackagingAuthOutcome> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access HI OPPA Packaging Materials Inventory.',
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
        canView: true,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        canExport: true,
        canReadOrders: true,
        canReadWalkInSales: true,
      },
    };
  }

  const dirAccess = await resolveDirectorProfile(idToken, claims.uid, claims.email);
  if (!dirAccess.authorized || !dirAccess.permissions) {
    return {
      ok: false,
      status: 403,
      error: 'Your account is not authorized for Packaging Materials Inventory operations.',
    };
  }

  const modPerms = dirAccess.permissions.packagingMaterials;
  const canView = Boolean(modPerms?.view);
  const canCreate = canView && Boolean(modPerms?.create);
  const canEdit = canView && Boolean(modPerms?.edit);
  const canDelete = canView && Boolean(modPerms?.delete);
  const canExport = canView && Boolean(modPerms?.export);

  const authorized =
    requiredAction === 'view'
      ? canView
      : requiredAction === 'create'
        ? canCreate
        : requiredAction === 'edit'
          ? canEdit
          : requiredAction === 'delete'
            ? canDelete
            : canCreate || canEdit;

  if (!authorized) {
    return {
      ok: false,
      status: 403,
      error:
        'Permission denied: your Director profile does not grant the required Packaging Materials Inventory permission.',
    };
  }

  return {
    ok: true,
    actor: {
      uid: claims.uid,
      email: claims.email,
      role: 'director',
      idToken,
      canView,
      canCreate,
      canEdit,
      canDelete,
      canExport,
      canReadOrders: Boolean(dirAccess.permissions.orders?.view),
      canReadWalkInSales: Boolean(dirAccess.permissions.walkInSales?.view),
    },
  };
}

export interface PackagingServiceResult<T> {
  ok: true;
  status: number;
  data: T;
}

export interface PackagingServiceError {
  ok: false;
  status: number;
  error: string;
}

export async function executeSeedDefaultCategories(
  actor: VerifiedPackagingActor,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ seededCount: number }> | PackagingServiceError> {
  if (!actor.canCreate && !actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create or Edit Packaging Materials permission is required.',
    };
  }

  try {
    const existingRows = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'packagingCategories' }],
      limit: 200,
    });
    const existingIds = new Set(existingRows.map((r) => r.id));
    const existingSlugs = new Set(
      existingRows.map((r) => String(r.data?.slug || '').toLowerCase()).filter(Boolean)
    );

    const writes: FirestoreCommitWrite[] = [];
    for (const def of DEFAULT_PACKAGING_CATEGORIES) {
      if (existingIds.has(def.id) || existingSlugs.has(def.slug)) continue;
      const payload: Record<string, unknown> = {
        id: def.id,
        name: def.name,
        slug: def.slug,
        description: def.description,
        active: true,
        isDefault: true,
        displayOrder: def.displayOrder,
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };
      const encoded = encodeFirestorePayloadWithTransforms(payload);
      writes.push({
        update: {
          name: getDocumentResourceName(`packagingCategories/${def.id}`),
          fields: encoded.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encoded.updateTransforms,
      });
    }

    if (writes.length === 0) {
      return { ok: true, status: 200, data: { seededCount: 0 } };
    }

    await store.commitTransaction(actor.idToken, writes);
    return { ok: true, status: 201, data: { seededCount: writes.length } };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to initialize default packaging categories.'),
    };
  }
}

export async function executeSavePackagingCategory(
  actor: VerifiedPackagingActor,
  params: {
    mode: 'create' | 'update';
    categoryId?: string;
    input: CategoryInputPayload;
  },
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ category: PackagingCategoryRecord }> | PackagingServiceError> {
  if (params.mode === 'create' && !actor.canCreate) {
    return { ok: false, status: 403, error: 'Create permission required to add packaging categories.' };
  }
  if (params.mode === 'update' && !actor.canEdit) {
    return { ok: false, status: 403, error: 'Edit permission required to update packaging categories.' };
  }

  const validated = validatePackagingCategoryInput(params.input);
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  const targetId =
    params.mode === 'update'
      ? sanitizeSingleLine(params.categoryId || '', 128)
      : `pcat_${validated.value.slug.replace(/-/g, '_')}_${crypto.randomBytes(2).toString('hex')}`;

  if (!VALID_PACKAGING_DOC_ID_RE.test(targetId)) {
    return { ok: false, status: 400, error: 'Invalid packaging category ID.' };
  }

  try {
    const allCategories = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'packagingCategories' }],
      limit: 300,
    });
    const dup = allCategories.find(
      (row) =>
        row.id !== targetId &&
        (String(row.data?.slug || '').toLowerCase() === validated.value.slug.toLowerCase() ||
          String(row.data?.name || '').trim().toLowerCase() ===
            validated.value.name.trim().toLowerCase())
    );
    if (dup) {
      return {
        ok: false,
        status: 409,
        error: `A packaging category named "${validated.value.name}" already exists.`,
      };
    }

    let existingDoc: Record<string, unknown> | null = null;
    let updateTime: string | undefined;
    if (params.mode === 'update') {
      const snap = await store.getDoc(actor.idToken, `packagingCategories/${targetId}`);
      if (!snap.exists || !snap.data) {
        return { ok: false, status: 404, error: 'Packaging category not found.' };
      }
      existingDoc = snap.data;
      updateTime = snap.updateTime;
    }

    const basePayload: Record<string, unknown> =
      params.mode === 'create'
        ? {
            id: targetId,
            name: sanitizeSingleLine(validated.value.name, 80),
            slug: validated.value.slug,
            description: sanitizePlainText(validated.value.description, 240),
            active: validated.value.active,
            isDefault: false,
            displayOrder: validated.value.displayOrder,
            createdByUid: actor.uid,
            createdByEmail: actor.email,
            updatedByUid: actor.uid,
            updatedByEmail: actor.email,
            createdAt: SERVER_TIMESTAMP_SENTINEL,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          }
        : preservePackagingTimestamps(
            {
              ...existingDoc,
              id: targetId,
              name: sanitizeSingleLine(validated.value.name, 80),
              slug: validated.value.slug,
              description: sanitizePlainText(validated.value.description, 240),
              active: validated.value.active,
              displayOrder: validated.value.displayOrder,
              updatedByUid: actor.uid,
              updatedByEmail: actor.email,
              updatedAt: SERVER_TIMESTAMP_SENTINEL,
            },
            ['createdAt']
          );

    const auditId = `pkg_cat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const auditPayload = {
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: params.mode === 'create' ? 'create_packaging_category' : 'update_packaging_category',
      entityType: 'packagingCategory',
      entityId: targetId,
      summary: `${params.mode === 'create' ? 'Created' : 'Updated'} packaging category "${validated.value.name}" (${validated.value.active ? 'active' : 'inactive'})`.slice(
        0,
        490
      ),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const encodedCat = encodeFirestorePayloadWithTransforms(basePayload);
    const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`packagingCategories/${targetId}`),
          fields: encodedCat.fields,
        },
        currentDocument:
          params.mode === 'create' ? { exists: false } : { updateTime },
        updateTransforms: encodedCat.updateTransforms,
      },
      {
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      },
    ];

    await store.commitTransaction(actor.idToken, writes);

    return {
      ok: true,
      status: params.mode === 'create' ? 201 : 200,
      data: {
        category: {
          ...(basePayload as unknown as PackagingCategoryRecord),
          id: targetId,
          createdAt:
            params.mode === 'update' && typeof existingDoc?.createdAt === 'string'
              ? existingDoc.createdAt
              : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to save packaging category.'),
    };
  }
}

export async function executeToggleCategoryStatus(
  actor: VerifiedPackagingActor,
  categoryId: string,
  active: boolean,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ categoryId: string; active: boolean }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return { ok: false, status: 403, error: 'Edit permission required to change category status.' };
  }
  const cleanId = sanitizeSingleLine(categoryId, 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid packaging category ID.' };
  }

  try {
    const snap = await store.getDoc(actor.idToken, `packagingCategories/${cleanId}`);
    if (!snap.exists || !snap.data) {
      return { ok: false, status: 404, error: 'Packaging category not found.' };
    }

    const updatedPayload = preservePackagingTimestamps(
      {
        ...snap.data,
        id: cleanId,
        active: Boolean(active),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
      ['createdAt']
    );

    const auditId = `pkg_cat_st_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const auditPayload = {
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: active ? 'activate_packaging_category' : 'deactivate_packaging_category',
      entityType: 'packagingCategory',
      entityId: cleanId,
      summary: `${active ? 'Activated' : 'Deactivated'} packaging category "${String(
        snap.data.name || cleanId
      )}"`.slice(0, 490),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const encodedCat = encodeFirestorePayloadWithTransforms(updatedPayload);
    const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

    await store.commitTransaction(actor.idToken, [
      {
        update: {
          name: getDocumentResourceName(`packagingCategories/${cleanId}`),
          fields: encodedCat.fields,
        },
        currentDocument: { updateTime: snap.updateTime },
        updateTransforms: encodedCat.updateTransforms,
      },
      {
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      },
    ]);

    return { ok: true, status: 200, data: { categoryId: cleanId, active: Boolean(active) } };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to update packaging category status.'),
    };
  }
}

export async function executeCreatePackagingMaterial(
  actor: VerifiedPackagingActor,
  input: MaterialInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      material: PackagingMaterialRecord;
      openingMovement?: PackagingMovementRecord;
    }>
  | PackagingServiceError
> {
  if (!actor.canCreate) {
    return {
      ok: false,
      status: 403,
      error: 'Create permission required to add packaging materials.',
    };
  }

  const validated = validatePackagingMaterialInput(input, { isEdit: false });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  const v = validated.value;
  const materialId = `pmat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  try {
    const skuDupes = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'packagingMaterials' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'normalizedSku' },
          op: 'EQUAL',
          value: { stringValue: v.normalizedSku },
        },
      },
      limit: 5,
    });
    if (skuDupes.length > 0) {
      return {
        ok: false,
        status: 409,
        error: `Material Code / SKU "${v.sku}" is already assigned to another packaging material.`,
      };
    }

    const catSnap = await store.getDoc(actor.idToken, `packagingCategories/${v.categoryId}`);
    if (!catSnap.exists || !catSnap.data) {
      return { ok: false, status: 404, error: 'Selected packaging category could not be found.' };
    }
    if (catSnap.data.active !== true) {
      return {
        ok: false,
        status: 400,
        error: 'Selected packaging category is inactive. Choose an active category.',
      };
    }
    const categoryName = sanitizeSingleLine(String(catSnap.data.name || ''), 80) || 'Packaging';

    let supplierName: string | undefined;
    if (v.supplierId) {
      const supSnap = await store.getDoc(actor.idToken, `suppliers/${v.supplierId}`);
      if (!supSnap.exists || !supSnap.data) {
        return { ok: false, status: 404, error: 'Selected supplier reference could not be found.' };
      }
      const supRecord = supSnap.data as unknown as SupplierRecord;
      supplierName = sanitizeSingleLine(supRecord.companyName || '', 160) || undefined;
    }

    const openingStock = v.openingStock;
    const totalInventoryValueLkr = roundCurrencyLkr(openingStock * v.unitCostLkr);

    const materialPayload: Record<string, unknown> = {
      id: materialId,
      sku: v.sku,
      normalizedSku: v.normalizedSku,
      name: sanitizeSingleLine(v.name, 140),
      categoryId: v.categoryId,
      categoryName,
      description: sanitizePlainText(v.description, 500),
      unit: v.unit,
      openingStock,
      currentStock: openingStock,
      minimumStock: v.minimumStock,
      reorderLevel: v.reorderLevel,
      ...(v.targetMaxStock !== undefined ? { targetMaxStock: v.targetMaxStock } : {}),
      unitCostLkr: v.unitCostLkr,
      totalInventoryValueLkr,
      valuationMethod: 'weighted_average',
      ...(v.supplierId ? { supplierId: v.supplierId } : {}),
      ...(supplierName ? { supplierName } : {}),
      storageLocation: sanitizeSingleLine(v.storageLocation, 120),
      notes: sanitizePlainText(v.notes, 600),
      status: v.status,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      updatedByUid: actor.uid,
      updatedByEmail: actor.email,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const writes: FirestoreCommitWrite[] = [];
    const encodedMat = encodeFirestorePayloadWithTransforms(materialPayload);
    writes.push({
      update: {
        name: getDocumentResourceName(`packagingMaterials/${materialId}`),
        fields: encodedMat.fields,
      },
      currentDocument: { exists: false },
      updateTransforms: encodedMat.updateTransforms,
    });

    let openingMovement: PackagingMovementRecord | undefined;
    if (openingStock > 0) {
      const movId = `pmov_open_${materialId}`;
      const todayIso = new Date().toISOString().slice(0, 10);
      const movNumber = generatePackagingMovementNumber('PMV-OPEN');
      const movPayload: Record<string, unknown> = {
        id: movId,
        movementNumber: movNumber,
        materialId,
        materialSkuSnapshot: v.sku,
        materialNameSnapshot: sanitizeSingleLine(v.name, 140),
        unitSnapshot: v.unit,
        categoryIdSnapshot: v.categoryId,
        movementType: 'opening_stock',
        quantityIn: openingStock,
        quantityOut: 0,
        previousBalance: 0,
        newBalance: openingStock,
        unitCostLkr: v.unitCostLkr,
        totalValueLkr: totalInventoryValueLkr,
        referenceNumber: v.sku,
        sourceType: 'material_opening',
        sourceRecordId: materialId,
        ...(v.supplierId ? { supplierId: v.supplierId } : {}),
        ...(supplierName ? { supplierName } : {}),
        storageLocation: sanitizeSingleLine(v.storageLocation, 120),
        transactionDate: todayIso,
        reason: 'Initial opening stock balance at material creation',
        notes: sanitizePlainText(v.notes, 500),
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        performedByRole: actor.role,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };
      const encodedMov = encodeFirestorePayloadWithTransforms(movPayload);
      writes.push({
        update: {
          name: getDocumentResourceName(`packagingMovements/${movId}`),
          fields: encodedMov.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedMov.updateTransforms,
      });
      openingMovement = {
        ...(movPayload as unknown as PackagingMovementRecord),
        id: movId,
        createdAt: new Date().toISOString(),
      };
    }

    const auditId = `pkg_mat_cr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const auditPayload = {
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'create_packaging_material',
      entityType: 'packagingMaterial',
      entityId: materialId,
      summary: `Created packaging material "${v.name}" (${v.sku}) with opening stock ${openingStock} ${v.unit}`.slice(
        0,
        490
      ),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);
    writes.push({
      update: {
        name: getDocumentResourceName(`auditLogs/${auditId}`),
        fields: encodedAudit.fields,
      },
      currentDocument: { exists: false },
      updateTransforms: encodedAudit.updateTransforms,
    });

    await store.commitTransaction(actor.idToken, writes);

    const nowIso = new Date().toISOString();
    return {
      ok: true,
      status: 201,
      data: {
        material: {
          ...(materialPayload as unknown as PackagingMaterialRecord),
          id: materialId,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        openingMovement,
      },
    };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to create packaging material.'),
    };
  }
}

export async function executeUpdatePackagingMaterial(
  actor: VerifiedPackagingActor,
  materialId: string,
  input: MaterialInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ material: PackagingMaterialRecord }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return { ok: false, status: 403, error: 'Edit permission required to update packaging materials.' };
  }
  const cleanId = sanitizeSingleLine(materialId, 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid packaging material ID.' };
  }

  const validated = validatePackagingMaterialInput(input, { isEdit: true });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }
  const v = validated.value;

  try {
    const matSnap = await store.getDoc(actor.idToken, `packagingMaterials/${cleanId}`);
    if (!matSnap.exists || !matSnap.data) {
      return { ok: false, status: 404, error: 'Packaging material not found.' };
    }
    const existing = matSnap.data as unknown as PackagingMaterialRecord;

    if (existing.unit !== v.unit) {
      return {
        ok: false,
        status: 400,
        error: `Unit of measurement cannot be changed from "${existing.unit}" to preserve stock ledger accuracy.`,
      };
    }

    if (v.normalizedSku !== existing.normalizedSku) {
      const skuDupes = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingMaterials' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'normalizedSku' },
            op: 'EQUAL',
            value: { stringValue: v.normalizedSku },
          },
        },
        limit: 5,
      });
      if (skuDupes.some((row) => row.id !== cleanId)) {
        return {
          ok: false,
          status: 409,
          error: `Material Code / SKU "${v.sku}" is already assigned to another material.`,
        };
      }
    }

    const catSnap = await store.getDoc(actor.idToken, `packagingCategories/${v.categoryId}`);
    if (!catSnap.exists || !catSnap.data) {
      return { ok: false, status: 404, error: 'Selected packaging category could not be found.' };
    }
    const categoryName = sanitizeSingleLine(String(catSnap.data.name || ''), 80) || existing.categoryName;

    let supplierName: string | undefined;
    if (v.supplierId) {
      const supSnap = await store.getDoc(actor.idToken, `suppliers/${v.supplierId}`);
      if (!supSnap.exists || !supSnap.data) {
        return { ok: false, status: 404, error: 'Selected supplier reference could not be found.' };
      }
      const supRecord = supSnap.data as unknown as SupplierRecord;
      supplierName = sanitizeSingleLine(supRecord.companyName || '', 160) || undefined;
    }

    const nextMaterial: Record<string, unknown> = preservePackagingTimestamps(
      {
        ...matSnap.data,
        id: cleanId,
        sku: v.sku,
        normalizedSku: v.normalizedSku,
        name: sanitizeSingleLine(v.name, 140),
        categoryId: v.categoryId,
        categoryName,
        description: sanitizePlainText(v.description, 500),
        minimumStock: v.minimumStock,
        reorderLevel: v.reorderLevel,
        storageLocation: sanitizeSingleLine(v.storageLocation, 120),
        notes: sanitizePlainText(v.notes, 600),
        status: v.status,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
      ['createdAt']
    );

    if (v.targetMaxStock !== undefined) {
      nextMaterial.targetMaxStock = v.targetMaxStock;
    } else {
      delete nextMaterial.targetMaxStock;
    }
    if (v.supplierId) {
      nextMaterial.supplierId = v.supplierId;
      if (supplierName) nextMaterial.supplierName = supplierName;
    } else {
      delete nextMaterial.supplierId;
      delete nextMaterial.supplierName;
    }

    const auditId = `pkg_mat_up_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const auditPayload = {
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'update_packaging_material',
      entityType: 'packagingMaterial',
      entityId: cleanId,
      summary: `Updated packaging material "${v.name}" (${v.sku})`.slice(0, 490),
      previousValues: `SKU ${existing.sku} • Reorder ${existing.reorderLevel} • Status ${existing.status}`,
      updatedValues: `SKU ${v.sku} • Reorder ${v.reorderLevel} • Status ${v.status}`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const encodedMat = encodeFirestorePayloadWithTransforms(nextMaterial);
    const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

    await store.commitTransaction(actor.idToken, [
      {
        update: {
          name: getDocumentResourceName(`packagingMaterials/${cleanId}`),
          fields: encodedMat.fields,
        },
        currentDocument: { updateTime: matSnap.updateTime },
        updateTransforms: encodedMat.updateTransforms,
      },
      {
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      },
    ]);

    return {
      ok: true,
      status: 200,
      data: {
        material: {
          ...(nextMaterial as unknown as PackagingMaterialRecord),
          id: cleanId,
          createdAt: typeof matSnap.data.createdAt === 'string' ? matSnap.data.createdAt : undefined,
          updatedAt: new Date().toISOString(),
        },
      },
    };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to update packaging material.'),
    };
  }
}

export async function executeToggleMaterialStatus(
  actor: VerifiedPackagingActor,
  materialId: string,
  statusValue: PackagingMaterialStatus,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ materialId: string; status: PackagingMaterialStatus }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return { ok: false, status: 403, error: 'Edit permission required to change material status.' };
  }
  const cleanId = sanitizeSingleLine(materialId, 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid packaging material ID.' };
  }

  try {
    const matSnap = await store.getDoc(actor.idToken, `packagingMaterials/${cleanId}`);
    if (!matSnap.exists || !matSnap.data) {
      return { ok: false, status: 404, error: 'Packaging material not found.' };
    }

    const nextStatus: PackagingMaterialStatus = statusValue === 'inactive' ? 'inactive' : 'active';
    const nextMaterial = preservePackagingTimestamps(
      {
        ...matSnap.data,
        id: cleanId,
        status: nextStatus,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
      ['createdAt']
    );

    const auditId = `pkg_mat_st_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const auditPayload = {
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: nextStatus === 'active' ? 'activate_packaging_material' : 'deactivate_packaging_material',
      entityType: 'packagingMaterial',
      entityId: cleanId,
      summary: `${nextStatus === 'active' ? 'Activated' : 'Deactivated'} packaging material "${String(
        matSnap.data.name || cleanId
      )}"`.slice(0, 490),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const encodedMat = encodeFirestorePayloadWithTransforms(nextMaterial);
    const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

    await store.commitTransaction(actor.idToken, [
      {
        update: {
          name: getDocumentResourceName(`packagingMaterials/${cleanId}`),
          fields: encodedMat.fields,
        },
        currentDocument: { updateTime: matSnap.updateTime },
        updateTransforms: encodedMat.updateTransforms,
      },
      {
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      },
    ]);

    return { ok: true, status: 200, data: { materialId: cleanId, status: nextStatus } };
  } catch (err) {
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to change packaging material status.'),
    };
  }
}

export async function executePackagingStockReceive(
  actor: VerifiedPackagingActor,
  input: StockReceivingInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      material: PackagingMaterialRecord;
      movement: PackagingMovementRecord;
    }>
  | PackagingServiceError
> {
  if (!actor.canCreate && !actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create or Edit permission required to receive stock.',
    };
  }

  const materialId = sanitizeSingleLine(input?.materialId || '', 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(materialId)) {
    return { ok: false, status: 400, error: 'Invalid packaging material ID.' };
  }
  const rawKey = sanitizeSingleLine(input?.idempotencyKey || '', 128);
  if (rawKey.length < 8) {
    return { ok: false, status: 400, error: 'Valid request idempotency key is required.' };
  }

  const movementId = deriveMovementDocId(rawKey);
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let txId: string | undefined;
    try {
      txId = await store.beginTransaction(actor.idToken);

      const [matSnap, movSnap] = await Promise.all([
        store.getDoc(actor.idToken, `packagingMaterials/${materialId}`, txId),
        store.getDoc(actor.idToken, `packagingMovements/${movementId}`, txId),
      ]);

      if (movSnap.exists && movSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: 'Duplicate request detected: this stock receiving entry was already processed.',
        };
      }

      if (!matSnap.exists || !matSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Packaging material not found.' };
      }

      const existingMat = {
        ...(matSnap.data as unknown as PackagingMaterialRecord),
        id: materialId,
      };

      const validated = validateStockReceivingInput(
        { ...input, materialId, idempotencyKey: rawKey },
        existingMat
      );
      if (!validated.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 400, error: validated.error };
      }
      const v = validated.value;

      let resolvedSupplierName = existingMat.supplierName;
      if (v.supplierId) {
        const supSnap = await store.getDoc(actor.idToken, `suppliers/${v.supplierId}`, txId);
        if (!supSnap.exists || !supSnap.data) {
          await store.rollbackTransaction(actor.idToken, txId);
          return { ok: false, status: 404, error: 'Selected supplier reference could not be found.' };
        }
        resolvedSupplierName = sanitizeSingleLine(
          String((supSnap.data as unknown as SupplierRecord).companyName || ''),
          160
        );
      }

      const valuation = computeReceivingValuation({
        previousStock: Number(existingMat.currentStock || 0),
        previousUnitCostLkr: Number(existingMat.unitCostLkr || 0),
        previousTotalValueLkr: Number(existingMat.totalInventoryValueLkr),
        receivedQty: v.quantity,
        receivedUnitCostLkr: v.unitCostLkr,
        unit: existingMat.unit,
      });

      const movNumber = generatePackagingMovementNumber('PMV-RCV');
      const movementPayload: Record<string, unknown> = {
        id: movementId,
        movementNumber: movNumber,
        materialId,
        materialSkuSnapshot: existingMat.sku,
        materialNameSnapshot: existingMat.name,
        unitSnapshot: existingMat.unit,
        categoryIdSnapshot: existingMat.categoryId,
        movementType: 'stock_receive',
        quantityIn: v.quantity,
        quantityOut: 0,
        previousBalance: valuation.previousBalance,
        newBalance: valuation.newBalance,
        unitCostLkr: v.unitCostLkr,
        totalValueLkr: valuation.movementTotalValueLkr,
        referenceNumber: sanitizeSingleLine(v.supplierReference || movNumber, 100),
        sourceType: 'stock_receiving',
        sourceRecordId: movementId,
        ...(v.supplierId ? { supplierId: v.supplierId } : {}),
        ...(resolvedSupplierName ? { supplierName: resolvedSupplierName } : {}),
        storageLocation: sanitizeSingleLine(v.storageLocation, 120),
        transactionDate: v.receivedDate,
        reason: v.supplierReference
          ? `Stock received (Ref: ${v.supplierReference})`
          : 'Stock received into packaging inventory',
        notes: sanitizePlainText(v.notes, 500),
        idempotencyKey: rawKey,
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        performedByRole: actor.role,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const nextMatPayload = preservePackagingTimestamps(
        {
          ...matSnap.data,
          id: materialId,
          currentStock: valuation.newBalance,
          unitCostLkr: valuation.newUnitCostLkr,
          totalInventoryValueLkr: valuation.newTotalInventoryValueLkr,
          valuationMethod: 'weighted_average',
          storageLocation: sanitizeSingleLine(v.storageLocation, 120),
          ...(v.supplierId ? { supplierId: v.supplierId } : {}),
          ...(resolvedSupplierName ? { supplierName: resolvedSupplierName } : {}),
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt']
      );

      const auditId = `pkg_rcv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const auditPayload = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: 'receive_packaging_stock',
        entityType: 'packagingMaterial',
        entityId: materialId,
        summary: `Received ${v.quantity} ${existingMat.unit} of ${existingMat.name} (${existingMat.sku}) at LKR ${v.unitCostLkr.toFixed(
          2
        )}/${existingMat.unit}`.slice(0, 490),
        previousValues: `Stock ${valuation.previousBalance} ${existingMat.unit} @ LKR ${Number(
          existingMat.unitCostLkr || 0
        ).toFixed(2)}`,
        updatedValues: `Stock ${valuation.newBalance} ${existingMat.unit} @ WAC LKR ${valuation.newUnitCostLkr.toFixed(
          2
        )}`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedMat = encodeFirestorePayloadWithTransforms(nextMatPayload);
      const encodedMov = encodeFirestorePayloadWithTransforms(movementPayload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      await store.commitTransaction(
        actor.idToken,
        [
          {
            update: {
              name: getDocumentResourceName(`packagingMaterials/${materialId}`),
              fields: encodedMat.fields,
            },
            currentDocument: { updateTime: matSnap.updateTime },
            updateTransforms: encodedMat.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`packagingMovements/${movementId}`),
              fields: encodedMov.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedMov.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`auditLogs/${auditId}`),
              fields: encodedAudit.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedAudit.updateTransforms,
          },
        ],
        txId
      );

      const nowIso = new Date().toISOString();
      return {
        ok: true,
        status: 201,
        data: {
          material: {
            ...(nextMatPayload as unknown as PackagingMaterialRecord),
            id: materialId,
            updatedAt: nowIso,
          },
          movement: {
            ...(movementPayload as unknown as PackagingMovementRecord),
            id: movementId,
            createdAt: nowIso,
          },
        },
      };
    } catch (err) {
      if (txId) {
        await store.rollbackTransaction(actor.idToken, txId);
      }
      if (isRetryableTransactionError(err) && attempt < maxAttempts) {
        continue;
      }
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to record packaging stock receiving transaction.'),
      };
    }
  }

  return {
    ok: false,
    status: 409,
    error: 'Concurrent inventory modification conflict. Please refresh and retry.',
  };
}

export async function executePackagingStockAdjustment(
  actor: VerifiedPackagingActor,
  input: StockAdjustmentInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      material: PackagingMaterialRecord;
      movement: PackagingMovementRecord;
    }>
  | PackagingServiceError
> {
  if (!actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Edit permission required to record stock adjustments.',
    };
  }

  const materialId = sanitizeSingleLine(input?.materialId || '', 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(materialId)) {
    return { ok: false, status: 400, error: 'Invalid packaging material ID.' };
  }
  const rawKey = sanitizeSingleLine(input?.idempotencyKey || '', 128);
  if (rawKey.length < 8) {
    return { ok: false, status: 400, error: 'Valid request idempotency key is required.' };
  }

  const movementId = deriveMovementDocId(rawKey);
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let txId: string | undefined;
    try {
      txId = await store.beginTransaction(actor.idToken);

      const [matSnap, movSnap] = await Promise.all([
        store.getDoc(actor.idToken, `packagingMaterials/${materialId}`, txId),
        store.getDoc(actor.idToken, `packagingMovements/${movementId}`, txId),
      ]);

      if (movSnap.exists && movSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: 'Duplicate request detected: this stock adjustment was already recorded.',
        };
      }

      if (!matSnap.exists || !matSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Packaging material not found.' };
      }

      const existingMat = {
        ...(matSnap.data as unknown as PackagingMaterialRecord),
        id: materialId,
      };

      const planned = validateAndPlanStockAdjustment(
        { ...input, materialId, idempotencyKey: rawKey },
        existingMat
      );
      if (!planned.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 400, error: planned.error };
      }
      const p = planned.value;

      const movNumber = generatePackagingMovementNumber('PMV-ADJ');
      const movementPayload: Record<string, unknown> = {
        id: movementId,
        movementNumber: movNumber,
        materialId,
        materialSkuSnapshot: existingMat.sku,
        materialNameSnapshot: existingMat.name,
        unitSnapshot: existingMat.unit,
        categoryIdSnapshot: existingMat.categoryId,
        movementType: p.adjustmentType,
        quantityIn: p.quantityIn,
        quantityOut: p.quantityOut,
        previousBalance: p.previousBalance,
        newBalance: p.newBalance,
        unitCostLkr: p.unitCostLkr,
        totalValueLkr: p.movementTotalValueLkr,
        referenceNumber: sanitizeSingleLine(p.referenceNumber || movNumber, 100),
        sourceType: 'stock_adjustment',
        sourceRecordId: movementId,
        storageLocation: existingMat.storageLocation,
        transactionDate: p.adjustmentDate,
        reason: sanitizePlainText(p.reason, 300),
        notes: sanitizePlainText(p.notes, 500),
        idempotencyKey: rawKey,
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        performedByRole: actor.role,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const nextMatPayload = preservePackagingTimestamps(
        {
          ...matSnap.data,
          id: materialId,
          currentStock: p.newBalance,
          totalInventoryValueLkr: p.newTotalInventoryValueLkr,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt']
      );

      const auditId = `pkg_adj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const deltaText =
        p.quantityIn > 0
          ? `+${p.quantityIn} ${existingMat.unit}`
          : `-${p.quantityOut} ${existingMat.unit}`;
      const auditPayload = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: `adjust_${p.adjustmentType}`,
        entityType: 'packagingMaterial',
        entityId: materialId,
        summary: `Adjusted ${existingMat.name} (${existingMat.sku}) by ${deltaText} (${p.adjustmentType}): ${p.reason}`.slice(
          0,
          490
        ),
        previousValues: `Stock ${p.previousBalance} ${existingMat.unit}`,
        updatedValues: `Stock ${p.newBalance} ${existingMat.unit} • Value LKR ${p.newTotalInventoryValueLkr.toFixed(
          2
        )}`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedMat = encodeFirestorePayloadWithTransforms(nextMatPayload);
      const encodedMov = encodeFirestorePayloadWithTransforms(movementPayload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      await store.commitTransaction(
        actor.idToken,
        [
          {
            update: {
              name: getDocumentResourceName(`packagingMaterials/${materialId}`),
              fields: encodedMat.fields,
            },
            currentDocument: { updateTime: matSnap.updateTime },
            updateTransforms: encodedMat.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`packagingMovements/${movementId}`),
              fields: encodedMov.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedMov.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`auditLogs/${auditId}`),
              fields: encodedAudit.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedAudit.updateTransforms,
          },
        ],
        txId
      );

      const nowIso = new Date().toISOString();
      return {
        ok: true,
        status: 201,
        data: {
          material: {
            ...(nextMatPayload as unknown as PackagingMaterialRecord),
            id: materialId,
            updatedAt: nowIso,
          },
          movement: {
            ...(movementPayload as unknown as PackagingMovementRecord),
            id: movementId,
            createdAt: nowIso,
          },
        },
      };
    } catch (err) {
      if (txId) {
        await store.rollbackTransaction(actor.idToken, txId);
      }
      if (isRetryableTransactionError(err) && attempt < maxAttempts) {
        continue;
      }
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to record packaging stock adjustment.'),
      };
    }
  }

  return {
    ok: false,
    status: 409,
    error: 'Concurrent inventory modification conflict. Please refresh and retry.',
  };
}
