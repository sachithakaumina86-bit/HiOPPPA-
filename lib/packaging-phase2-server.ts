import crypto from 'node:crypto';
import { DEFAULT_PRODUCTS } from './cms-defaults';
import {
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  isRetryableTransactionError,
  SERVER_TIMESTAMP_SENTINEL,
} from './firestore-rest';
import {
  PACKAGING_DOC_ID_RE,
  PackagingProfileInputPayload,
  ProductPackagingRuleInputPayload,
  validatePackagingProfileInput,
  validatePackagingRuleItems,
  validateProductPackagingRuleInput,
} from './packaging-phase2-validation';
import {
  defaultPackagingRestStore,
  PackagingRestStore,
  PackagingServiceError,
  PackagingServiceResult,
  preservePackagingTimestamps,
  VerifiedPackagingActor,
} from './packaging-server';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  PackagingRuleItem,
  ProductPackagingAssignmentMode,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from './types';

function toMaterialsMap(rows: Array<{ id: string; data: Record<string, unknown> }>): Map<string, PackagingMaterialRecord> {
  const map = new Map<string, PackagingMaterialRecord>();
  for (const row of rows) {
    if (!row.data) continue;
    map.set(row.id, {
      ...(row.data as unknown as PackagingMaterialRecord),
      id: row.id,
    });
  }
  return map;
}

async function resolveErpProductOnServer(
  actor: VerifiedPackagingActor,
  productId: string,
  txId: string,
  store: PackagingRestStore
): Promise<{ ok: true; product: { id: string; sku: string; name: string } } | PackagingServiceError> {
  if (!PACKAGING_DOC_ID_RE.test(productId)) {
    return { ok: false, status: 400, error: 'Invalid product ID format.' };
  }

  const productSnap = await store.getDoc(actor.idToken, `products/${productId}`, txId);
  if (productSnap.exists && productSnap.data) {
    const sku = sanitizeSingleLine(String(productSnap.data.sku || productId), 64) || productId;
    const name = sanitizeSingleLine(String(productSnap.data.name || productId), 200) || productId;
    return { ok: true, product: { id: productId, sku, name } };
  }

  const settingsSnap = await store.getDoc(actor.idToken, 'websiteSettings/main', txId);
  const catalogInitialized = Boolean(settingsSnap.exists && settingsSnap.data?.catalogInitialized);
  if (!catalogInitialized) {
    const fallback = DEFAULT_PRODUCTS.find((p) => p.id === productId);
    if (fallback) {
      return {
        ok: true,
        product: {
          id: fallback.id,
          sku: sanitizeSingleLine(fallback.sku || fallback.id, 64) || fallback.id,
          name: sanitizeSingleLine(fallback.name || fallback.id, 200) || fallback.id,
        },
      };
    }
  }

  return {
    ok: false,
    status: 404,
    error: `ERP product "${productId}" could not be found.`,
  };
}

async function verifyTransactionMaterials(
  actor: VerifiedPackagingActor,
  items: PackagingRuleItem[],
  requireActive: boolean,
  contextLabel: string,
  txId: string,
  store: PackagingRestStore
): Promise<{ ok: true; items: PackagingRuleItem[] } | PackagingServiceError> {
  const txMatMap = new Map<string, PackagingMaterialRecord>();
  for (const item of items) {
    const snap = await store.getDoc(actor.idToken, `packagingMaterials/${item.materialId}`, txId);
    if (!snap.exists || !snap.data) {
      return {
        ok: false,
        status: 400,
        error: `Packaging material (${item.materialId}) no longer exists in the catalogue.`,
      };
    }
    txMatMap.set(item.materialId, {
      ...(snap.data as unknown as PackagingMaterialRecord),
      id: item.materialId,
    });
  }

  const revalidated = validatePackagingRuleItems(
    items.map((i) => ({ materialId: i.materialId, quantityPerUnit: i.quantityPerUnit })),
    txMatMap,
    { requireActiveMaterials: requireActive, contextLabel }
  );
  if (!revalidated.ok) {
    return { ok: false, status: 400, error: revalidated.error };
  }
  return { ok: true, items: revalidated.value };
}

function buildAssignmentPayload(params: {
  product: { id: string; sku: string; name: string };
  assignmentMode: ProductPackagingAssignmentMode;
  profile?: { id: string; code: string; name: string };
  ruleId?: string;
  actor: VerifiedPackagingActor;
  existingAssignmentData?: Record<string, unknown> | null;
}): Record<string, unknown> {
  const { product, assignmentMode, profile, ruleId, actor, existingAssignmentData } = params;
  const payload: Record<string, unknown> = {
    id: product.id,
    productId: product.id,
    productSkuSnapshot: product.sku,
    productNameSnapshot: product.name,
    assignmentMode,
    createdByUid: existingAssignmentData?.createdByUid || actor.uid,
    createdByEmail: existingAssignmentData?.createdByEmail || actor.email,
    updatedByUid: actor.uid,
    updatedByEmail: actor.email,
    createdAt: existingAssignmentData?.createdAt || SERVER_TIMESTAMP_SENTINEL,
    updatedAt: SERVER_TIMESTAMP_SENTINEL,
  };

  if (assignmentMode === 'profile' && profile) {
    payload.profileId = profile.id;
    payload.profileCodeSnapshot = profile.code;
    payload.profileNameSnapshot = profile.name;
  } else if (assignmentMode === 'individual_rule') {
    payload.ruleId = ruleId || product.id;
  }

  return preservePackagingTimestamps(payload, ['createdAt']);
}

export async function executeCreatePackagingProfile(
  actor: VerifiedPackagingActor,
  input: PackagingProfileInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ profile: PackagingProfileRecord }> | PackagingServiceError> {
  if (!actor.canCreate) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create Packaging Materials permission is required to create profiles.',
    };
  }

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let txId: string | null = null;
    try {
      const materialRows = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingMaterials' }],
        limit: 500,
      });
      const materialsMap = toMaterialsMap(materialRows);

      const parsed = validatePackagingProfileInput(input, materialsMap);
      if (!parsed.ok) {
        return { ok: false, status: 400, error: parsed.error };
      }

      const existingProfiles = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingProfiles' }],
        limit: 300,
      });

      const codeConflict = existingProfiles.find(
        (p) => String(p.data?.normalizedCode || '') === parsed.value.normalizedCode
      );
      if (codeConflict) {
        return {
          ok: false,
          status: 409,
          error: `Profile Code "${parsed.value.code}" is already used by another packaging profile.`,
        };
      }

      const nameConflict = existingProfiles.find(
        (p) => String(p.data?.normalizedName || '') === parsed.value.normalizedName
      );
      if (nameConflict) {
        return {
          ok: false,
          status: 409,
          error: `A packaging profile named "${parsed.value.name}" already exists.`,
        };
      }

      txId = await store.beginTransaction(actor.idToken);
      const txItemsCheck = await verifyTransactionMaterials(
        actor,
        parsed.value.items,
        parsed.value.active,
        'packaging profile',
        txId,
        store
      );
      if (!txItemsCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return txItemsCheck;
      }

      const profileId = `pprof_${crypto.randomBytes(8).toString('hex')}`;
      const payload: Record<string, unknown> = {
        id: profileId,
        code: parsed.value.code,
        normalizedCode: parsed.value.normalizedCode,
        name: sanitizeSingleLine(parsed.value.name, 100),
        normalizedName: parsed.value.normalizedName,
        description: sanitizePlainText(parsed.value.description, 400),
        items: txItemsCheck.items,
        itemCount: txItemsCheck.items.length,
        active: parsed.value.active,
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const auditId = `pkg_prof_crt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const auditPayload = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: 'create_packaging_profile',
        entityType: 'packagingProfile',
        entityId: profileId,
        summary: `Created packaging profile ${parsed.value.name} (${parsed.value.code}) with ${txItemsCheck.items.length} material(s).`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedProf = encodeFirestorePayloadWithTransforms(payload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      await store.commitTransaction(
        actor.idToken,
        [
          {
            update: {
              name: getDocumentResourceName(`packagingProfiles/${profileId}`),
              fields: encodedProf.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedProf.updateTransforms,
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
          profile: {
            ...(payload as unknown as PackagingProfileRecord),
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        },
      };
    } catch (err) {
      if (txId) {
        await store.rollbackTransaction(actor.idToken, txId);
      }
      if (isRetryableTransactionError(err) && attempt < maxAttempts) continue;
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to create packaging profile.'),
      };
    }
  }

  return { ok: false, status: 409, error: 'Concurrent modification conflict. Please retry.' };
}

export async function executeUpdatePackagingProfile(
  actor: VerifiedPackagingActor,
  profileId: string,
  input: PackagingProfileInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ profile: PackagingProfileRecord }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Edit Packaging Materials permission is required to update profiles.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(profileId || '')) {
    return { ok: false, status: 400, error: 'Invalid packaging profile ID.' };
  }

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let txId: string | null = null;
    try {
      const materialRows = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingMaterials' }],
        limit: 500,
      });
      const materialsMap = toMaterialsMap(materialRows);
      const parsed = validatePackagingProfileInput(input, materialsMap);
      if (!parsed.ok) {
        return { ok: false, status: 400, error: parsed.error };
      }

      const existingProfiles = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingProfiles' }],
        limit: 300,
      });
      const codeConflict = existingProfiles.find(
        (p) => p.id !== profileId && String(p.data?.normalizedCode || '') === parsed.value.normalizedCode
      );
      if (codeConflict) {
        return {
          ok: false,
          status: 409,
          error: `Profile Code "${parsed.value.code}" is already assigned to another profile.`,
        };
      }
      const nameConflict = existingProfiles.find(
        (p) => p.id !== profileId && String(p.data?.normalizedName || '') === parsed.value.normalizedName
      );
      if (nameConflict) {
        return {
          ok: false,
          status: 409,
          error: `A packaging profile named "${parsed.value.name}" already exists.`,
        };
      }

      txId = await store.beginTransaction(actor.idToken);
      const existingSnap = await store.getDoc(actor.idToken, `packagingProfiles/${profileId}`, txId);
      if (!existingSnap.exists || !existingSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Packaging profile could not be found.' };
      }

      const txItemsCheck = await verifyTransactionMaterials(
        actor,
        parsed.value.items,
        parsed.value.active,
        'packaging profile',
        txId,
        store
      );
      if (!txItemsCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return txItemsCheck;
      }

      const nextPayload = preservePackagingTimestamps(
        {
          ...existingSnap.data,
          id: profileId,
          code: parsed.value.code,
          normalizedCode: parsed.value.normalizedCode,
          name: sanitizeSingleLine(parsed.value.name, 100),
          normalizedName: parsed.value.normalizedName,
          description: sanitizePlainText(parsed.value.description, 400),
          items: txItemsCheck.items,
          itemCount: txItemsCheck.items.length,
          active: parsed.value.active,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt']
      );

      const writes: FirestoreCommitWrite[] = [];
      const encodedProf = encodeFirestorePayloadWithTransforms(nextPayload);
      writes.push({
        update: {
          name: getDocumentResourceName(`packagingProfiles/${profileId}`),
          fields: encodedProf.fields,
        },
        currentDocument: { updateTime: existingSnap.updateTime },
        updateTransforms: encodedProf.updateTransforms,
      });

      // Keep profile snapshots synchronized on active assignments pointing to this profile.
      const assignmentRows = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'productPackagingAssignments' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'profileId' },
            op: 'EQUAL',
            value: { stringValue: profileId },
          },
        },
        limit: 200,
      });
      for (const row of assignmentRows) {
        if (!row.data || row.data.assignmentMode !== 'profile') continue;
        const asgSnap = await store.getDoc(
          actor.idToken,
          `productPackagingAssignments/${row.id}`,
          txId
        );
        if (!asgSnap.exists || !asgSnap.data) continue;
        const syncedAsg = preservePackagingTimestamps(
          {
            ...asgSnap.data,
            id: row.id,
            profileCodeSnapshot: parsed.value.code,
            profileNameSnapshot: sanitizeSingleLine(parsed.value.name, 100),
            updatedByUid: actor.uid,
            updatedByEmail: actor.email,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          },
          ['createdAt']
        );
        const encodedAsg = encodeFirestorePayloadWithTransforms(syncedAsg);
        writes.push({
          update: {
            name: getDocumentResourceName(`productPackagingAssignments/${row.id}`),
            fields: encodedAsg.fields,
          },
          currentDocument: { updateTime: asgSnap.updateTime },
          updateTransforms: encodedAsg.updateTransforms,
        });
      }

      const auditId = `pkg_prof_upd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const encodedAudit = encodeFirestorePayloadWithTransforms({
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: 'update_packaging_profile',
        entityType: 'packagingProfile',
        entityId: profileId,
        summary: `Updated packaging profile ${parsed.value.name} (${parsed.value.code}) with ${txItemsCheck.items.length} material(s).`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      });
      writes.push({
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      });

      await store.commitTransaction(actor.idToken, writes, txId);

      const nowIso = new Date().toISOString();
      return {
        ok: true,
        status: 200,
        data: {
          profile: {
            ...(nextPayload as unknown as PackagingProfileRecord),
            id: profileId,
            updatedAt: nowIso,
          },
        },
      };
    } catch (err) {
      if (txId) {
        await store.rollbackTransaction(actor.idToken, txId);
      }
      if (isRetryableTransactionError(err) && attempt < maxAttempts) continue;
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to update packaging profile.'),
      };
    }
  }

  return { ok: false, status: 409, error: 'Concurrent modification conflict. Please retry.' };
}

export async function executeTogglePackagingProfileStatus(
  actor: VerifiedPackagingActor,
  profileId: string,
  active: boolean,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ profileId: string; active: boolean }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Edit Packaging Materials permission is required.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(profileId || '')) {
    return { ok: false, status: 400, error: 'Invalid packaging profile ID.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `packagingProfiles/${profileId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Packaging profile could not be found.' };
    }

    const items = Array.isArray(snap.data.items) ? (snap.data.items as PackagingRuleItem[]) : [];
    if (Boolean(active)) {
      const txItemsCheck = await verifyTransactionMaterials(
        actor,
        items,
        true,
        'packaging profile',
        txId,
        store
      );
      if (!txItemsCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return txItemsCheck;
      }
    }

    const nextPayload = preservePackagingTimestamps(
      {
        ...snap.data,
        id: profileId,
        active: Boolean(active),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
      ['createdAt']
    );

    const auditId = `pkg_prof_sts_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedProf = encodeFirestorePayloadWithTransforms(nextPayload);
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: active ? 'activate_packaging_profile' : 'deactivate_packaging_profile',
      entityType: 'packagingProfile',
      entityId: profileId,
      summary: `${active ? 'Activated' : 'Deactivated'} packaging profile ${String(snap.data.name || profileId)}.`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });

    await store.commitTransaction(
      actor.idToken,
      [
        {
          update: {
            name: getDocumentResourceName(`packagingProfiles/${profileId}`),
            fields: encodedProf.fields,
          },
          currentDocument: { updateTime: snap.updateTime },
          updateTransforms: encodedProf.updateTransforms,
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

    return { ok: true, status: 200, data: { profileId, active: Boolean(active) } };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to update packaging profile status.'),
    };
  }
}

export async function executeDeletePackagingProfile(
  actor: VerifiedPackagingActor,
  profileId: string,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ profileId: string }> | PackagingServiceError> {
  if (!actor.canDelete) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Delete Packaging Materials permission is required to delete profiles.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(profileId || '')) {
    return { ok: false, status: 400, error: 'Invalid packaging profile ID.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `packagingProfiles/${profileId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Packaging profile could not be found.' };
    }

    const assignedRows = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'productPackagingAssignments' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'profileId' },
          op: 'EQUAL',
          value: { stringValue: profileId },
        },
      },
      limit: 50,
    });
    const activeAssigned = assignedRows.filter((r) => r.data?.assignmentMode === 'profile');
    if (activeAssigned.length > 0) {
      await store.rollbackTransaction(actor.idToken, txId);
      return {
        ok: false,
        status: 409,
        error: `Cannot delete profile "${String(
          snap.data.name || profileId
        )}" while it is assigned to ${activeAssigned.length} product(s). Reassign or unassign those products first.`,
      };
    }

    const auditId = `pkg_prof_del_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'delete_packaging_profile',
      entityType: 'packagingProfile',
      entityId: profileId,
      summary: `Deleted packaging profile ${String(snap.data.name || profileId)} (${String(
        snap.data.code || ''
      )}).`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });

    await store.commitTransaction(
      actor.idToken,
      [
        {
          delete: getDocumentResourceName(`packagingProfiles/${profileId}`),
          currentDocument: { updateTime: snap.updateTime },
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

    return { ok: true, status: 200, data: { profileId } };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to delete packaging profile.'),
    };
  }
}

export async function executeAssignProductsToProfile(
  actor: VerifiedPackagingActor,
  profileId: string,
  rawProductIds: string[],
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      profileId: string;
      assignedCount: number;
      assignments: ProductPackagingAssignmentRecord[];
    }>
  | PackagingServiceError
> {
  if (!actor.canCreate && !actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create or Edit Packaging Materials permission is required.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(profileId || '')) {
    return { ok: false, status: 400, error: 'Invalid packaging profile ID.' };
  }

  const productIds = Array.from(
    new Set(
      (Array.isArray(rawProductIds) ? rawProductIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    )
  );
  if (productIds.length === 0) {
    return { ok: false, status: 400, error: 'Select at least one product to assign.' };
  }
  if (productIds.length > 80) {
    return { ok: false, status: 400, error: 'You can assign up to 80 products per operation.' };
  }

  // Pre-transaction permission check: reject create-only overwrites or edit-only creations before opening a transaction.
  if (!actor.canCreate || !actor.canEdit) {
    try {
      for (const productId of productIds) {
        if (!PACKAGING_DOC_ID_RE.test(productId)) {
          return { ok: false, status: 400, error: 'Invalid product ID format.' };
        }
        const preAsg = await store.getDoc(
          actor.idToken,
          `productPackagingAssignments/${productId}`
        );
        if (!preAsg.exists && !actor.canCreate) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Create Packaging Materials permission is required to assign unassigned products.',
          };
        }
        if (preAsg.exists && !actor.canEdit) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Edit Packaging Materials permission is required to reassign products.',
          };
        }
      }
    } catch (err) {
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to verify assignment permissions.'),
      };
    }
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const profSnap = await store.getDoc(actor.idToken, `packagingProfiles/${profileId}`, txId);
    if (!profSnap.exists || !profSnap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Selected packaging profile could not be found.' };
    }
    if (!profSnap.data.active) {
      await store.rollbackTransaction(actor.idToken, txId);
      return {
        ok: false,
        status: 400,
        error: `Profile "${String(profSnap.data.name || profileId)}" is inactive. Activate it before assigning products.`,
      };
    }

    const profileSummary = {
      id: profileId,
      code: String(profSnap.data.code || profileId),
      name: String(profSnap.data.name || profileId),
    };

    const writes: FirestoreCommitWrite[] = [];
    const results: ProductPackagingAssignmentRecord[] = [];
    const nowIso = new Date().toISOString();

    for (const productId of productIds) {
      const prodCheck = await resolveErpProductOnServer(actor, productId, txId, store);
      if (!prodCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return prodCheck;
      }

      const existingAsg = await store.getDoc(
        actor.idToken,
        `productPackagingAssignments/${productId}`,
        txId
      );
      if (!existingAsg.exists && !actor.canCreate) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error: `Permission denied: Create Packaging Materials permission is required to assign "${prodCheck.product.name}".`,
        };
      }
      if (existingAsg.exists && !actor.canEdit) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error: `Permission denied: Edit Packaging Materials permission is required to reassign "${prodCheck.product.name}".`,
        };
      }

      const payload = buildAssignmentPayload({
        product: prodCheck.product,
        assignmentMode: 'profile',
        profile: profileSummary,
        actor,
        existingAssignmentData: existingAsg.exists ? existingAsg.data : null,
      });

      const encoded = encodeFirestorePayloadWithTransforms(payload);
      writes.push({
        update: {
          name: getDocumentResourceName(`productPackagingAssignments/${productId}`),
          fields: encoded.fields,
        },
        currentDocument: existingAsg.exists
          ? { updateTime: existingAsg.updateTime }
          : { exists: false },
        updateTransforms: encoded.updateTransforms,
      });

      results.push({
        ...(payload as unknown as ProductPackagingAssignmentRecord),
        createdAt:
          typeof payload.createdAt === 'string' ? payload.createdAt : nowIso,
        updatedAt: nowIso,
      });
    }

    const auditId = `pkg_asg_bulk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'assign_profile_products',
      entityType: 'packagingProfile',
      entityId: profileId,
      summary: `Assigned ${results.length} product(s) to packaging profile ${profileSummary.name} (${profileSummary.code}).`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });
    writes.push({
      update: {
        name: getDocumentResourceName(`auditLogs/${auditId}`),
        fields: encodedAudit.fields,
      },
      currentDocument: { exists: false },
      updateTransforms: encodedAudit.updateTransforms,
    });

    await store.commitTransaction(actor.idToken, writes, txId);

    return {
      ok: true,
      status: 200,
      data: {
        profileId,
        assignedCount: results.length,
        assignments: results,
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to assign products to packaging profile.'),
    };
  }
}

export async function executeSaveProductPackagingRule(
  actor: VerifiedPackagingActor,
  input: ProductPackagingRuleInputPayload,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      rule: ProductPackagingRuleRecord;
      assignment?: ProductPackagingAssignmentRecord;
    }>
  | PackagingServiceError
> {
  if (!actor.canCreate && !actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create or Edit Packaging Materials permission is required.',
    };
  }

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let txId: string | null = null;
    try {
      const materialRows = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'packagingMaterials' }],
        limit: 500,
      });
      const materialsMap = toMaterialsMap(materialRows);
      const parsed = validateProductPackagingRuleInput(input, materialsMap);
      if (!parsed.ok) {
        return { ok: false, status: 400, error: parsed.error };
      }

      const productId = parsed.value.productId;

      // Pre-transaction permission check before opening a Firestore transaction.
      if (!actor.canCreate || !actor.canEdit) {
        const [preRuleSnap, preAsgSnap] = await Promise.all([
          store.getDoc(actor.idToken, `productPackagingRules/${productId}`),
          store.getDoc(actor.idToken, `productPackagingAssignments/${productId}`),
        ]);
        if (!preRuleSnap.exists && !actor.canCreate) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Create Packaging Materials permission is required to create new product rules.',
          };
        }
        if (preRuleSnap.exists && !actor.canEdit) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Edit Packaging Materials permission is required to modify existing product rules.',
          };
        }
        const preShouldSetAssignment = !preAsgSnap.exists || parsed.value.setAsActiveMode;
        if (preShouldSetAssignment && !preAsgSnap.exists && !actor.canCreate) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Create Packaging Materials permission is required to create a new product assignment.',
          };
        }
        if (preShouldSetAssignment && preAsgSnap.exists && !actor.canEdit) {
          return {
            ok: false,
            status: 403,
            error:
              'Permission denied: Edit Packaging Materials permission is required to replace an existing product assignment.',
          };
        }
      }

      txId = await store.beginTransaction(actor.idToken);

      const prodCheck = await resolveErpProductOnServer(actor, productId, txId, store);
      if (!prodCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return prodCheck;
      }

      const existingRuleSnap = await store.getDoc(
        actor.idToken,
        `productPackagingRules/${productId}`,
        txId
      );
      if (!existingRuleSnap.exists && !actor.canCreate) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error: 'Permission denied: Create Packaging Materials permission is required to create new product rules.',
        };
      }
      if (existingRuleSnap.exists && !actor.canEdit) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error: 'Permission denied: Edit Packaging Materials permission is required to modify existing product rules.',
        };
      }

      const txItemsCheck = await verifyTransactionMaterials(
        actor,
        parsed.value.items,
        parsed.value.active,
        'product packaging rule',
        txId,
        store
      );
      if (!txItemsCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return txItemsCheck;
      }

      const existingAsgSnap = await store.getDoc(
        actor.idToken,
        `productPackagingAssignments/${productId}`,
        txId
      );

      const rulePayload = preservePackagingTimestamps(
        {
          id: productId,
          productId,
          productSkuSnapshot: prodCheck.product.sku,
          productNameSnapshot: prodCheck.product.name,
          items: txItemsCheck.items,
          itemCount: txItemsCheck.items.length,
          active: parsed.value.active,
          notes: sanitizePlainText(parsed.value.notes, 500),
          createdByUid: existingRuleSnap.data?.createdByUid || actor.uid,
          createdByEmail: existingRuleSnap.data?.createdByEmail || actor.email,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          createdAt: existingRuleSnap.data?.createdAt || SERVER_TIMESTAMP_SENTINEL,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt']
      );

      const writes: FirestoreCommitWrite[] = [];
      const encodedRule = encodeFirestorePayloadWithTransforms(rulePayload);
      writes.push({
        update: {
          name: getDocumentResourceName(`productPackagingRules/${productId}`),
          fields: encodedRule.fields,
        },
        currentDocument: existingRuleSnap.exists
          ? { updateTime: existingRuleSnap.updateTime }
          : { exists: false },
        updateTransforms: encodedRule.updateTransforms,
      });

      let assignmentResult: ProductPackagingAssignmentRecord | undefined;
      const shouldSetAssignment = !existingAsgSnap.exists || parsed.value.setAsActiveMode;
      const nowIso = new Date().toISOString();

      if (shouldSetAssignment && !existingAsgSnap.exists && !actor.canCreate) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error:
            'Permission denied: Create Packaging Materials permission is required to create a new product assignment.',
        };
      }
      if (shouldSetAssignment && existingAsgSnap.exists && !actor.canEdit) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 403,
          error:
            'Permission denied: Edit Packaging Materials permission is required to replace an existing product assignment.',
        };
      }

      if (shouldSetAssignment) {
        const asgPayload = buildAssignmentPayload({
          product: prodCheck.product,
          assignmentMode: 'individual_rule',
          ruleId: productId,
          actor,
          existingAssignmentData: existingAsgSnap.exists ? existingAsgSnap.data : null,
        });
        const encodedAsg = encodeFirestorePayloadWithTransforms(asgPayload);
        writes.push({
          update: {
            name: getDocumentResourceName(`productPackagingAssignments/${productId}`),
            fields: encodedAsg.fields,
          },
          currentDocument: existingAsgSnap.exists
            ? { updateTime: existingAsgSnap.updateTime }
            : { exists: false },
          updateTransforms: encodedAsg.updateTransforms,
        });
        assignmentResult = {
          ...(asgPayload as unknown as ProductPackagingAssignmentRecord),
          createdAt: typeof asgPayload.createdAt === 'string' ? asgPayload.createdAt : nowIso,
          updatedAt: nowIso,
        };
      }

      const auditId = `pkg_rule_sav_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const encodedAudit = encodeFirestorePayloadWithTransforms({
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: existingRuleSnap.exists ? 'update_product_packaging_rule' : 'create_product_packaging_rule',
        entityType: 'productPackagingRule',
        entityId: productId,
        summary: `${existingRuleSnap.exists ? 'Updated' : 'Created'} packaging rule for ${prodCheck.product.name} (${prodCheck.product.sku}) with ${txItemsCheck.items.length} material(s).`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      });
      writes.push({
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      });

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        status: existingRuleSnap.exists ? 200 : 201,
        data: {
          rule: {
            ...(rulePayload as unknown as ProductPackagingRuleRecord),
            createdAt: typeof rulePayload.createdAt === 'string' ? rulePayload.createdAt : nowIso,
            updatedAt: nowIso,
          },
          assignment: assignmentResult,
        },
      };
    } catch (err) {
      if (txId) await store.rollbackTransaction(actor.idToken, txId);
      if (isRetryableTransactionError(err) && attempt < maxAttempts) continue;
      const status =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
      return {
        ok: false,
        status,
        error: toSafeUserMessage(err, 'Unable to save product packaging rule.'),
      };
    }
  }

  return { ok: false, status: 409, error: 'Concurrent modification conflict. Please retry.' };
}

export async function executeToggleProductRuleStatus(
  actor: VerifiedPackagingActor,
  productId: string,
  active: boolean,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ productId: string; active: boolean }> | PackagingServiceError> {
  if (!actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Edit Packaging Materials permission is required.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(productId || '')) {
    return { ok: false, status: 400, error: 'Invalid product ID.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const snap = await store.getDoc(actor.idToken, `productPackagingRules/${productId}`, txId);
    if (!snap.exists || !snap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Product packaging rule could not be found.' };
    }

    const items = Array.isArray(snap.data.items) ? (snap.data.items as PackagingRuleItem[]) : [];
    if (Boolean(active)) {
      const txItemsCheck = await verifyTransactionMaterials(
        actor,
        items,
        true,
        'product packaging rule',
        txId,
        store
      );
      if (!txItemsCheck.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return txItemsCheck;
      }
    }

    const nextPayload = preservePackagingTimestamps(
      {
        ...snap.data,
        id: productId,
        active: Boolean(active),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
      ['createdAt']
    );

    const auditId = `pkg_rule_sts_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedRule = encodeFirestorePayloadWithTransforms(nextPayload);
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: active ? 'activate_product_packaging_rule' : 'deactivate_product_packaging_rule',
      entityType: 'productPackagingRule',
      entityId: productId,
      summary: `${active ? 'Activated' : 'Deactivated'} individual packaging rule for ${String(
        snap.data.productNameSnapshot || productId
      )}.`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });

    await store.commitTransaction(
      actor.idToken,
      [
        {
          update: {
            name: getDocumentResourceName(`productPackagingRules/${productId}`),
            fields: encodedRule.fields,
          },
          currentDocument: { updateTime: snap.updateTime },
          updateTransforms: encodedRule.updateTransforms,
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

    return { ok: true, status: 200, data: { productId, active: Boolean(active) } };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to update product packaging rule status.'),
    };
  }
}

export async function executeDeleteProductPackagingRule(
  actor: VerifiedPackagingActor,
  productId: string,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ productId: string }> | PackagingServiceError> {
  if (!actor.canDelete) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Delete Packaging Materials permission is required to delete rules.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(productId || '')) {
    return { ok: false, status: 400, error: 'Invalid product ID.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const ruleSnap = await store.getDoc(actor.idToken, `productPackagingRules/${productId}`, txId);
    if (!ruleSnap.exists || !ruleSnap.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Product packaging rule could not be found.' };
    }

    const asgSnap = await store.getDoc(
      actor.idToken,
      `productPackagingAssignments/${productId}`,
      txId
    );

    const writes: FirestoreCommitWrite[] = [
      {
        delete: getDocumentResourceName(`productPackagingRules/${productId}`),
        currentDocument: { updateTime: ruleSnap.updateTime },
      },
    ];

    if (asgSnap.exists && asgSnap.data?.assignmentMode === 'individual_rule') {
      writes.push({
        delete: getDocumentResourceName(`productPackagingAssignments/${productId}`),
        currentDocument: { updateTime: asgSnap.updateTime },
      });
    }

    const auditId = `pkg_rule_del_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'delete_product_packaging_rule',
      entityType: 'productPackagingRule',
      entityId: productId,
      summary: `Deleted individual packaging rule for ${String(
        ruleSnap.data.productNameSnapshot || productId
      )}.`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });
    writes.push({
      update: {
        name: getDocumentResourceName(`auditLogs/${auditId}`),
        fields: encodedAudit.fields,
      },
      currentDocument: { exists: false },
      updateTransforms: encodedAudit.updateTransforms,
    });

    await store.commitTransaction(actor.idToken, writes, txId);
    return { ok: true, status: 200, data: { productId } };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to delete product packaging rule.'),
    };
  }
}

export async function executeSaveProductPackagingAssignment(
  actor: VerifiedPackagingActor,
  input: {
    productId: string;
    assignmentMode: ProductPackagingAssignmentMode;
    profileId?: string;
  },
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  PackagingServiceResult<{ assignment: ProductPackagingAssignmentRecord }> | PackagingServiceError
> {
  if (!actor.canCreate && !actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Create or Edit Packaging Materials permission is required.',
    };
  }
  const productId = (input?.productId || '').trim();
  if (!PACKAGING_DOC_ID_RE.test(productId)) {
    return { ok: false, status: 400, error: 'Invalid product ID.' };
  }
  if (input.assignmentMode !== 'profile' && input.assignmentMode !== 'individual_rule') {
    return { ok: false, status: 400, error: 'Unsupported packaging assignment mode.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const prodCheck = await resolveErpProductOnServer(actor, productId, txId, store);
    if (!prodCheck.ok) {
      await store.rollbackTransaction(actor.idToken, txId);
      return prodCheck;
    }

    const existingAsg = await store.getDoc(
      actor.idToken,
      `productPackagingAssignments/${productId}`,
      txId
    );
    if (!existingAsg.exists && !actor.canCreate) {
      await store.rollbackTransaction(actor.idToken, txId);
      return {
        ok: false,
        status: 403,
        error: 'Permission denied: Create Packaging Materials permission is required to assign products.',
      };
    }
    if (existingAsg.exists && !actor.canEdit) {
      await store.rollbackTransaction(actor.idToken, txId);
      return {
        ok: false,
        status: 403,
        error: 'Permission denied: Edit Packaging Materials permission is required to change product assignments.',
      };
    }

    let profileSummary: { id: string; code: string; name: string } | undefined;
    if (input.assignmentMode === 'profile') {
      const profileId = (input.profileId || '').trim();
      if (!PACKAGING_DOC_ID_RE.test(profileId)) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 400, error: 'Please select a valid packaging profile.' };
      }
      const profSnap = await store.getDoc(actor.idToken, `packagingProfiles/${profileId}`, txId);
      if (!profSnap.exists || !profSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 404, error: 'Selected packaging profile could not be found.' };
      }
      if (!profSnap.data.active) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: `Profile "${String(profSnap.data.name || profileId)}" is inactive. Activate it before assigning products.`,
        };
      }
      profileSummary = {
        id: profileId,
        code: String(profSnap.data.code || profileId),
        name: String(profSnap.data.name || profileId),
      };
    } else {
      const ruleSnap = await store.getDoc(
        actor.idToken,
        `productPackagingRules/${productId}`,
        txId
      );
      if (!ruleSnap.exists || !ruleSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: `Product "${prodCheck.product.name}" does not have an individual packaging rule yet. Create an individual rule first.`,
        };
      }
      if (!ruleSnap.data.active) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: `Individual rule for "${prodCheck.product.name}" is inactive. Activate the rule before assigning it.`,
        };
      }
    }

    const asgPayload = buildAssignmentPayload({
      product: prodCheck.product,
      assignmentMode: input.assignmentMode,
      profile: profileSummary,
      ruleId: input.assignmentMode === 'individual_rule' ? productId : undefined,
      actor,
      existingAssignmentData: existingAsg.exists ? existingAsg.data : null,
    });

    const auditId = `pkg_asg_set_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const targetDesc =
      input.assignmentMode === 'profile' && profileSummary
        ? `profile ${profileSummary.name} (${profileSummary.code})`
        : 'individual product rule';

    const encodedAsg = encodeFirestorePayloadWithTransforms(asgPayload);
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'set_product_packaging_assignment',
      entityType: 'productPackagingAssignment',
      entityId: productId,
      summary: `Assigned ${prodCheck.product.name} (${prodCheck.product.sku}) to ${targetDesc}.`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });

    await store.commitTransaction(
      actor.idToken,
      [
        {
          update: {
            name: getDocumentResourceName(`productPackagingAssignments/${productId}`),
            fields: encodedAsg.fields,
          },
          currentDocument: existingAsg.exists
            ? { updateTime: existingAsg.updateTime }
            : { exists: false },
          updateTransforms: encodedAsg.updateTransforms,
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
      status: 200,
      data: {
        assignment: {
          ...(asgPayload as unknown as ProductPackagingAssignmentRecord),
          createdAt: typeof asgPayload.createdAt === 'string' ? asgPayload.createdAt : nowIso,
          updatedAt: nowIso,
        },
      },
    };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to update product packaging assignment.'),
    };
  }
}

export async function executeRemoveProductPackagingAssignment(
  actor: VerifiedPackagingActor,
  productId: string,
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<PackagingServiceResult<{ productId: string }> | PackagingServiceError> {
  if (!actor.canDelete) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: Delete Packaging Materials permission is required to remove assignments.',
    };
  }
  if (!PACKAGING_DOC_ID_RE.test(productId || '')) {
    return { ok: false, status: 400, error: 'Invalid product ID.' };
  }

  let txId: string | null = null;
  try {
    txId = await store.beginTransaction(actor.idToken);
    const existingAsg = await store.getDoc(
      actor.idToken,
      `productPackagingAssignments/${productId}`,
      txId
    );
    if (!existingAsg.exists || !existingAsg.data) {
      await store.rollbackTransaction(actor.idToken, txId);
      return { ok: false, status: 404, error: 'Product packaging assignment could not be found.' };
    }

    const auditId = `pkg_asg_del_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encodedAudit = encodeFirestorePayloadWithTransforms({
      id: auditId,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      module: 'packagingMaterials',
      action: 'remove_product_packaging_assignment',
      entityType: 'productPackagingAssignment',
      entityId: productId,
      summary: `Removed packaging assignment for ${String(
        existingAsg.data.productNameSnapshot || productId
      )}.`,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
    });

    await store.commitTransaction(
      actor.idToken,
      [
        {
          delete: getDocumentResourceName(`productPackagingAssignments/${productId}`),
          currentDocument: { updateTime: existingAsg.updateTime },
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

    return { ok: true, status: 200, data: { productId } };
  } catch (err) {
    if (txId) await store.rollbackTransaction(actor.idToken, txId);
    const status =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600 ? err.status : 500;
    return {
      ok: false,
      status,
      error: toSafeUserMessage(err, 'Unable to remove product packaging assignment.'),
    };
  }
}
