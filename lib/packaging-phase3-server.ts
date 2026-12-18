import crypto from 'node:crypto';
import {
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  isRetryableTransactionError,
  SERVER_TIMESTAMP_SENTINEL,
} from './firestore-rest';
import {
  computeAggregatedPackagingRequirements,
  generatePackagingConsumptionNumber,
  mapOrderSourceToConsumptionSourceType,
  ReversalRecoveryInputItem,
  VALID_CONSUMPTION_SOURCE_TYPES,
  validateConsumptionReversalInput,
} from './packaging-phase3-validation';
import {
  defaultPackagingRestStore,
  deriveMovementDocId,
  PackagingRestStore,
  PackagingServiceError,
  PackagingServiceResult,
  preservePackagingTimestamps,
  VALID_PACKAGING_DOC_ID_RE,
  VerifiedPackagingActor,
} from './packaging-server';
import {
  formatPackagingQuantity,
  generatePackagingMovementNumber,
  roundCurrencyLkr,
  roundPackagingQty,
} from './packaging-validation';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  OrderItem,
  PackagingConsumedMaterialLine,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingConsumptionSourceItemSnapshot,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingMovementType,
  PackagingProfileRecord,
  PackagingRecoveredMaterialLine,
  PackagingSourceItemInput,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  WalkInSaleItem,
} from './types';

export function deriveConsumptionDocId(
  sourceType: PackagingConsumptionSourceType,
  sourceRecordId: string
): string {
  const canonical = `${sourceType}:${sourceRecordId.trim()}`;
  const digest = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 28);
  return `pcon_${digest}`;
}

export function deriveReversalDocId(consumptionId: string): string {
  return `prev_${consumptionId.trim()}`;
}

function toRecordMap<T extends { id: string }>(
  rows: Array<{ id: string; data: Record<string, unknown> }>
): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) {
    if (!row.data) continue;
    map.set(row.id, { ...(row.data as unknown as T), id: row.id });
  }
  return map;
}

function checkSourceReadPermission(
  actor: VerifiedPackagingActor,
  sourceType: PackagingConsumptionSourceType
): PackagingServiceError | null {
  if (actor.role === 'owner') return null;
  if (sourceType === 'walkin_pos_sale') {
    if (!actor.canReadWalkInSales) {
      return {
        ok: false,
        status: 403,
        error:
          'Permission denied: Walk-in Sales view permission is required to confirm POS packaging consumption.',
      };
    }
    return null;
  }
  if (!actor.canReadOrders) {
    return {
      ok: false,
      status: 403,
      error:
        'Permission denied: Orders view permission is required to confirm order packaging consumption.',
    };
  }
  return null;
}

export async function executeConfirmPackagingConsumption(
  actor: VerifiedPackagingActor,
  input: {
    sourceType: PackagingConsumptionSourceType;
    sourceId: string;
    notes?: string;
  },
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{
      consumption: PackagingConsumptionRecord;
      alreadyConsumed: boolean;
    }>
  | PackagingServiceError
> {
  if (!actor.canEdit) {
    return {
      ok: false,
      status: 403,
      error:
        'Permission denied: Edit Packaging Materials permission is required to confirm packaging consumption.',
    };
  }

  const rawSourceType = String(input?.sourceType || '').trim() as PackagingConsumptionSourceType;
  if (!VALID_CONSUMPTION_SOURCE_TYPES.has(rawSourceType)) {
    return { ok: false, status: 400, error: 'Unsupported packaging consumption source type.' };
  }

  const sourceId = sanitizeSingleLine(input?.sourceId || '', 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(sourceId)) {
    return { ok: false, status: 400, error: 'Invalid source order or sale ID.' };
  }

  const sourcePermError = checkSourceReadPermission(actor, rawSourceType);
  if (sourcePermError) return sourcePermError;

  const isOrderSource = rawSourceType === 'website_order' || rawSourceType === 'manual_order';
  const cleanNotes = sanitizePlainText(input?.notes || '', 500);
  const maxAttempts = 4;
  let resolvedCanonicalSourceType: PackagingConsumptionSourceType = rawSourceType;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let txId: string | undefined;
    try {
      txId = await store.beginTransaction(actor.idToken);

      const sourcePath = isOrderSource ? `orders/${sourceId}` : `walkInSales/${sourceId}`;
      const sourceSnap = await store.getDoc(actor.idToken, sourcePath, txId);
      if (!sourceSnap.exists || !sourceSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 404,
          error: isOrderSource
            ? `Order "${sourceId}" could not be found.`
            : `Walk-in / POS sale "${sourceId}" could not be found.`,
        };
      }

      const sourceData = sourceSnap.data;

      // Normalize canonical source type from authoritative server record
      const canonicalSourceType: PackagingConsumptionSourceType = isOrderSource
        ? mapOrderSourceToConsumptionSourceType(
            typeof sourceData.source === 'string' ? sourceData.source : undefined
          )
        : 'walkin_pos_sale';
      resolvedCanonicalSourceType = canonicalSourceType;

      const consumptionId = deriveConsumptionDocId(canonicalSourceType, sourceId);

      // Idempotency check FIRST inside transaction
      const existingConSnap = await store.getDoc(
        actor.idToken,
        `packagingConsumptions/${consumptionId}`,
        txId
      );
      if (existingConSnap.exists && existingConSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        const existingRecord: PackagingConsumptionRecord = {
          ...(existingConSnap.data as unknown as PackagingConsumptionRecord),
          id: consumptionId,
        };
        return {
          ok: true,
          status: 200,
          data: {
            consumption: existingRecord,
            alreadyConsumed: true,
          },
        };
      }

      // Check source status eligibility
      let sourceStatusSnapshot = '';
      let sourceReference = sourceId;
      let customerNameSnapshot = 'Customer';
      let sourceItems: PackagingSourceItemInput[] = [];

      if (isOrderSource) {
        const orderStatus = String(sourceData.orderStatus || '').trim();
        if (orderStatus === 'cancelled') {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 400,
            error: 'Cannot consume packaging materials for a cancelled order.',
          };
        }
        sourceStatusSnapshot = orderStatus || 'pending';
        sourceReference = sanitizeSingleLine(String(sourceData.orderId || sourceId), 100);
        customerNameSnapshot =
          sanitizeSingleLine(String(sourceData.customerName || 'Customer'), 120) || 'Customer';

        const rawItems = Array.isArray(sourceData.items) ? (sourceData.items as OrderItem[]) : [];
        sourceItems = rawItems.map((it) => ({
          productId: String(it.productId || '').trim(),
          productSku: String(it.sku || it.productId || '').trim(),
          productName: String(it.productName || it.productId || '').trim(),
          variantLabel: it.variantLabel ? String(it.variantLabel) : undefined,
          quantity: Number(it.quantity || 0),
        }));
      } else {
        const saleStatus = String(sourceData.saleStatus || '').trim();
        if (saleStatus === 'voided') {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 400,
            error: 'Cannot consume packaging materials for a voided POS / walk-in sale.',
          };
        }
        sourceStatusSnapshot = saleStatus || 'completed';
        sourceReference = sanitizeSingleLine(String(sourceData.saleId || sourceId), 100);
        customerNameSnapshot =
          sanitizeSingleLine(String(sourceData.customerName || 'Walk-in Guest'), 120) ||
          'Walk-in Guest';

        const rawItems = Array.isArray(sourceData.items)
          ? (sourceData.items as WalkInSaleItem[])
          : [];
        sourceItems = rawItems.map((it) => ({
          productId: String(it.productId || '').trim(),
          productSku: String(it.sku || it.productId || '').trim(),
          productName: String(it.productName || it.productId || '').trim(),
          variantLabel: it.variantLabel ? String(it.variantLabel) : undefined,
          quantity: Number(it.quantity || 0),
        }));
      }

      if (sourceItems.length === 0) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: 'Source order or sale contains no line items for packaging calculation.',
        };
      }

      // Fetch Phase 02 configuration inside transaction context (read all required docs cleanly)
      const [matRows, profRows, ruleRows, asgRows] = await Promise.all([
        store.runQuery(actor.idToken, {
          from: [{ collectionId: 'packagingMaterials' }],
          limit: 500,
        }),
        store.runQuery(actor.idToken, {
          from: [{ collectionId: 'packagingProfiles' }],
          limit: 300,
        }),
        store.runQuery(actor.idToken, {
          from: [{ collectionId: 'productPackagingRules' }],
          limit: 500,
        }),
        store.runQuery(actor.idToken, {
          from: [{ collectionId: 'productPackagingAssignments' }],
          limit: 500,
        }),
      ]);

      // Build authoritative maps
      const materialsMap = toRecordMap<PackagingMaterialRecord>(matRows);
      const profilesMap = toRecordMap<PackagingProfileRecord>(profRows);
      const rulesMap = toRecordMap<ProductPackagingRuleRecord>(ruleRows);
      const assignmentsMap = toRecordMap<ProductPackagingAssignmentRecord>(asgRows);

      // Recompute strictly on the server (never trust browser quantities!)
      const prelimCalc = computeAggregatedPackagingRequirements({
        sourceItems,
        materialsMap,
        rulesMap,
        profilesMap,
        assignmentsMap,
      });

      if (prelimCalc.hasUnconfiguredProducts) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: prelimCalc.blockingReasons[0] || 'One or more products lack packaging rules.',
        };
      }

      if (prelimCalc.hasInactiveSources) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error:
            prelimCalc.blockingReasons[0] ||
            'One or more products reference an inactive packaging profile or rule.',
        };
      }

      if (prelimCalc.aggregatedLines.length === 0) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 400,
          error: 'No packaging materials resolved for this order or sale.',
        };
      }

      // Lock & re-read every required material inside the Firestore transaction for strict ACID atomicity
      const lockedMatSnaps = new Map<
        string,
        { record: PackagingMaterialRecord; raw: Record<string, unknown>; updateTime?: string }
      >();

      for (const line of prelimCalc.aggregatedLines) {
        const snap = await store.getDoc(
          actor.idToken,
          `packagingMaterials/${line.materialId}`,
          txId
        );
        if (!snap.exists || !snap.data) {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 400,
            error: `Required packaging material "${line.materialName}" (${line.materialId}) no longer exists in the catalogue.`,
          };
        }
        const record: PackagingMaterialRecord = {
          ...(snap.data as unknown as PackagingMaterialRecord),
          id: line.materialId,
        };
        if (record.status !== 'active') {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 400,
            error: `Packaging material "${record.name}" (${record.sku}) is inactive. Reactivate it before confirming consumption.`,
          };
        }
        lockedMatSnaps.set(line.materialId, {
          record,
          raw: snap.data,
          updateTime: snap.updateTime,
        });
      }

      // Re-validate stock sufficiency strictly against the transaction-locked reads
      const shortages: string[] = [];
      for (const line of prelimCalc.aggregatedLines) {
        const locked = lockedMatSnaps.get(line.materialId)!;
        const unit = locked.record.unit;
        const required = roundPackagingQty(line.totalRequiredQty, unit);
        const available = roundPackagingQty(Number(locked.record.currentStock || 0), unit);
        if (required > available + 1e-9) {
          const shortBy = roundPackagingQty(required - available, unit);
          shortages.push(
            `${locked.record.name} (${locked.record.sku}): need ${formatPackagingQuantity(required, unit)}, available ${formatPackagingQuantity(available, unit)}, short ${formatPackagingQuantity(shortBy, unit)}`
          );
        }
      }

      if (shortages.length > 0) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error: `Insufficient packaging stock — transaction aborted with zero deductions: ${shortages.join('; ')}.`,
        };
      }

      // Build atomic commit writes
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const consumptionNumber = generatePackagingConsumptionNumber('PKG-USE');
      const movementType: PackagingMovementType =
        canonicalSourceType === 'walkin_pos_sale'
          ? 'pos_packaging_consumption'
          : 'order_packaging_consumption';
      const idempotencyKey = `consume:${canonicalSourceType}:${sourceId}`;

      const writes: FirestoreCommitWrite[] = [];
      const consumedMaterials: PackagingConsumedMaterialLine[] = [];
      const movementIds: string[] = [];
      let totalCostLkr = 0;

      for (const line of prelimCalc.aggregatedLines) {
        const locked = lockedMatSnaps.get(line.materialId)!;
        const mat = locked.record;
        const unit = mat.unit;
        const qtyOut = roundPackagingQty(line.totalRequiredQty, unit);
        const previousBalance = roundPackagingQty(Number(mat.currentStock || 0), unit);
        const newBalance = roundPackagingQty(previousBalance - qtyOut, unit);

        if (newBalance < 0) {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 409,
            error: `Negative stock blocked for "${mat.name}" (${mat.sku}). Transaction aborted.`,
          };
        }

        const unitCostLkr = roundCurrencyLkr(Number(mat.unitCostLkr || 0));
        const prevTotalVal = roundCurrencyLkr(
          Number.isFinite(mat.totalInventoryValueLkr)
            ? Number(mat.totalInventoryValueLkr)
            : previousBalance * unitCostLkr
        );
        const lineValueLkr = roundCurrencyLkr(qtyOut * unitCostLkr);
        const newTotalVal =
          newBalance === 0 ? 0 : Math.max(0, roundCurrencyLkr(prevTotalVal - lineValueLkr));
        totalCostLkr = roundCurrencyLkr(totalCostLkr + lineValueLkr);

        const movId = deriveMovementDocId(`consume:${consumptionId}:${mat.id}`);
        movementIds.push(movId);
        const movNumber = generatePackagingMovementNumber('PMV-USE');

        const nextMatPayload = preservePackagingTimestamps(
          {
            ...locked.raw,
            id: mat.id,
            currentStock: newBalance,
            totalInventoryValueLkr: newTotalVal,
            updatedByUid: actor.uid,
            updatedByEmail: actor.email,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          },
          ['createdAt']
        );

        const movementPayload: Record<string, unknown> = {
          id: movId,
          movementNumber: movNumber,
          materialId: mat.id,
          materialSkuSnapshot: mat.sku,
          materialNameSnapshot: mat.name,
          unitSnapshot: unit,
          categoryIdSnapshot: mat.categoryId,
          movementType,
          quantityIn: 0,
          quantityOut: qtyOut,
          previousBalance,
          newBalance,
          unitCostLkr,
          totalValueLkr: lineValueLkr,
          referenceNumber: sourceReference,
          sourceType: canonicalSourceType,
          sourceRecordId: consumptionId,
          storageLocation: mat.storageLocation,
          transactionDate: todayIso,
          reason:
            canonicalSourceType === 'walkin_pos_sale'
              ? `POS / Walk-in packaging confirmed (${sourceReference})`
              : `Order packaging confirmed (${sourceReference})`,
          ...(cleanNotes ? { notes: cleanNotes } : {}),
          idempotencyKey: `${idempotencyKey}:${mat.id}`.slice(0, 128),
          performedByUid: actor.uid,
          performedByEmail: actor.email,
          performedByRole: actor.role,
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        };

        const encodedMat = encodeFirestorePayloadWithTransforms(nextMatPayload);
        const encodedMov = encodeFirestorePayloadWithTransforms(movementPayload);

        writes.push(
          {
            update: {
              name: getDocumentResourceName(`packagingMaterials/${mat.id}`),
              fields: encodedMat.fields,
            },
            currentDocument: { updateTime: locked.updateTime },
            updateTransforms: encodedMat.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`packagingMovements/${movId}`),
              fields: encodedMov.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedMov.updateTransforms,
          }
        );

        consumedMaterials.push({
          materialId: mat.id,
          materialSkuSnapshot: mat.sku,
          materialNameSnapshot: mat.name,
          categoryNameSnapshot: mat.categoryName,
          unitSnapshot: unit,
          quantityConsumed: qtyOut,
          previousBalance,
          newBalance,
          unitCostLkr,
          totalValueLkr: lineValueLkr,
          movementId: movId,
        });
      }

      const sourceItemSnapshots: PackagingConsumptionSourceItemSnapshot[] =
        prelimCalc.productBreakdowns.map((b) => ({
          productId: b.productId,
          productSku: b.productSku,
          productName: b.productName,
          ...(b.variantLabel ? { variantLabel: b.variantLabel } : {}),
          quantity: b.quantity,
          resolvedSourceType: b.resolvedSourceType,
          ...(b.profileId ? { profileId: b.profileId } : {}),
          ...(b.profileCode ? { profileCode: b.profileCode } : {}),
          ...(b.profileName ? { profileName: b.profileName } : {}),
        }));

      const consumptionPayload: Record<string, unknown> = {
        id: consumptionId,
        consumptionNumber,
        sourceType: canonicalSourceType,
        sourceRecordId: sourceId,
        sourceReference,
        sourceStatusSnapshot,
        customerNameSnapshot,
        sourceItems: sourceItemSnapshots,
        consumedMaterials,
        materialLineCount: consumedMaterials.length,
        totalProductUnits: prelimCalc.totalProductUnits,
        totalCostLkr,
        movementIds,
        transactionDate: todayIso,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        idempotencyKey,
        confirmedByUid: actor.uid,
        confirmedByEmail: actor.email,
        confirmedByRole: actor.role,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const auditId = `pkg_use_${consumptionId}`;
      const auditPayload: Record<string, unknown> = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action:
          canonicalSourceType === 'walkin_pos_sale'
            ? 'confirm_pos_packaging_consumption'
            : 'confirm_order_packaging_consumption',
        entityType: 'packagingConsumption',
        entityId: consumptionId,
        summary: `Confirmed packaging consumption ${consumptionNumber} for ${sourceReference} (${consumedMaterials.length} material(s), LKR ${totalCostLkr.toFixed(2)}).`.slice(
          0,
          490
        ),
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedCon = encodeFirestorePayloadWithTransforms(consumptionPayload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      writes.push(
        {
          update: {
            name: getDocumentResourceName(`packagingConsumptions/${consumptionId}`),
            fields: encodedCon.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedCon.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`auditLogs/${auditId}`),
            fields: encodedAudit.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedAudit.updateTransforms,
        }
      );

      await store.commitTransaction(actor.idToken, writes, txId);

      const responseRecord: PackagingConsumptionRecord = {
        ...(consumptionPayload as unknown as PackagingConsumptionRecord),
        id: consumptionId,
        createdAt: nowIso,
      };

      return {
        ok: true,
        status: 201,
        data: {
          consumption: responseRecord,
          alreadyConsumed: false,
        },
      };
    } catch (err) {
      if (txId) {
        await store.rollbackTransaction(actor.idToken, txId);
      }

      // If concurrent duplicate won the race on packagingConsumptions/{consumptionId}, return original idempotently!
      if (isRetryableTransactionError(err) || (err instanceof FirestoreRestError && err.status === 409)) {
        try {
          const checkId = deriveConsumptionDocId(resolvedCanonicalSourceType, sourceId);
          const alreadySnap = await store.getDoc(
            actor.idToken,
            `packagingConsumptions/${checkId}`
          );
          if (alreadySnap.exists && alreadySnap.data) {
            return {
              ok: true,
              status: 200,
              data: {
                consumption: {
                  ...(alreadySnap.data as unknown as PackagingConsumptionRecord),
                  id: checkId,
                },
                alreadyConsumed: true,
              },
            };
          }
        } catch {
          // Fall through to retry loop
        }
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
        error: toSafeUserMessage(err, 'Unable to confirm packaging consumption.'),
      };
    }
  }

  return {
    ok: false,
    status: 409,
    error: 'Concurrent inventory modification conflict. Please refresh and retry.',
  };
}

export async function executeReversePackagingConsumption(
  actor: VerifiedPackagingActor,
  input: {
    consumptionId: string;
    reason: string;
    recoveredItems: ReversalRecoveryInputItem[];
    notes?: string;
  },
  store: PackagingRestStore = defaultPackagingRestStore
): Promise<
  | PackagingServiceResult<{ reversal: PackagingConsumptionReversalRecord }>
  | PackagingServiceError
> {
  // Reversal / recovery requires Owner OR specifically delegated packagingMaterials.delete permission.
  if (actor.role !== 'owner' && !actor.canDelete) {
    return {
      ok: false,
      status: 403,
      error:
        'Permission denied: Owner access or explicitly delegated Packaging Materials Delete permission is required to reverse packaging consumption.',
    };
  }

  const consumptionId = sanitizeSingleLine(input?.consumptionId || '', 128);
  if (!VALID_PACKAGING_DOC_ID_RE.test(consumptionId)) {
    return { ok: false, status: 400, error: 'Invalid packaging consumption ID.' };
  }

  const reversalId = deriveReversalDocId(consumptionId);
  const cleanNotes = sanitizePlainText(input?.notes || '', 500);
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let txId: string | undefined;
    try {
      txId = await store.beginTransaction(actor.idToken);

      const [conSnap, existingRevSnap] = await Promise.all([
        store.getDoc(actor.idToken, `packagingConsumptions/${consumptionId}`, txId),
        store.getDoc(actor.idToken, `packagingConsumptionReversals/${reversalId}`, txId),
      ]);

      if (!conSnap.exists || !conSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 404,
          error: `Packaging consumption record "${consumptionId}" could not be found.`,
        };
      }

      if (existingRevSnap.exists && existingRevSnap.data) {
        await store.rollbackTransaction(actor.idToken, txId);
        return {
          ok: false,
          status: 409,
          error:
            'This packaging consumption has already been reversed once. Duplicate reversals are blocked to preserve ledger accuracy.',
        };
      }

      const consumption: PackagingConsumptionRecord = {
        ...(conSnap.data as unknown as PackagingConsumptionRecord),
        id: consumptionId,
      };

      const validated = validateConsumptionReversalInput({
        consumption,
        reason: input?.reason || '',
        recoveredItems: input?.recoveredItems || [],
      });

      if (!validated.ok) {
        await store.rollbackTransaction(actor.idToken, txId);
        return { ok: false, status: 400, error: validated.error };
      }

      // Lock all materials being recovered
      const lockedMats = new Map<
        string,
        { record: PackagingMaterialRecord; raw: Record<string, unknown>; updateTime?: string }
      >();
      for (const item of validated.value.items) {
        const snap = await store.getDoc(
          actor.idToken,
          `packagingMaterials/${item.materialId}`,
          txId
        );
        if (!snap.exists || !snap.data) {
          await store.rollbackTransaction(actor.idToken, txId);
          return {
            ok: false,
            status: 404,
            error: `Packaging material "${item.materialNameSnapshot}" (${item.materialId}) could not be found.`,
          };
        }
        lockedMats.set(item.materialId, {
          record: {
            ...(snap.data as unknown as PackagingMaterialRecord),
            id: item.materialId,
          },
          raw: snap.data,
          updateTime: snap.updateTime,
        });
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const reversalNumber = generatePackagingConsumptionNumber('PKG-REV');
      const writes: FirestoreCommitWrite[] = [];
      const recoveredMaterials: PackagingRecoveredMaterialLine[] = [];
      const movementIds: string[] = [];
      let totalRecoveredCostLkr = 0;

      for (const item of validated.value.items) {
        const locked = lockedMats.get(item.materialId)!;
        const mat = locked.record;
        const unit = mat.unit;
        const recoveredQty = roundPackagingQty(item.recoveredQty, unit);
        const previousBalance = roundPackagingQty(Number(mat.currentStock || 0), unit);
        const newBalance = roundPackagingQty(previousBalance + recoveredQty, unit);

        const prevVal = roundCurrencyLkr(
          Number.isFinite(mat.totalInventoryValueLkr)
            ? Number(mat.totalInventoryValueLkr)
            : previousBalance * Number(mat.unitCostLkr || 0)
        );
        const recVal = roundCurrencyLkr(recoveredQty * item.unitCostLkr);
        const newVal = roundCurrencyLkr(prevVal + recVal);
        totalRecoveredCostLkr = roundCurrencyLkr(totalRecoveredCostLkr + recVal);

        const movId = deriveMovementDocId(`reverse:${reversalId}:${mat.id}`);
        movementIds.push(movId);
        const movNumber = generatePackagingMovementNumber('PMV-REV');

        const nextMatPayload = preservePackagingTimestamps(
          {
            ...locked.raw,
            id: mat.id,
            currentStock: newBalance,
            totalInventoryValueLkr: newVal,
            lastReversalId: reversalId,
            lastReversalMovementId: movId,
            updatedByUid: actor.uid,
            updatedByEmail: actor.email,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          },
          ['createdAt']
        );

        const movementPayload: Record<string, unknown> = {
          id: movId,
          movementNumber: movNumber,
          materialId: mat.id,
          materialSkuSnapshot: mat.sku,
          materialNameSnapshot: mat.name,
          unitSnapshot: unit,
          categoryIdSnapshot: mat.categoryId,
          movementType: 'packaging_consumption_reversal',
          quantityIn: recoveredQty,
          quantityOut: 0,
          previousBalance,
          newBalance,
          unitCostLkr: item.unitCostLkr,
          totalValueLkr: recVal,
          referenceNumber: consumption.sourceReference,
          sourceType: 'consumption_reversal',
          sourceRecordId: consumptionId,
          storageLocation: mat.storageLocation,
          transactionDate: todayIso,
          reason: `Reversal of ${consumption.consumptionNumber}: ${validated.value.reason}`.slice(
            0,
            300
          ),
          ...(cleanNotes ? { notes: cleanNotes } : {}),
          idempotencyKey: `reverse:${consumptionId}:${mat.id}`.slice(0, 128),
          performedByUid: actor.uid,
          performedByEmail: actor.email,
          performedByRole: actor.role,
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        };

        const encodedMat = encodeFirestorePayloadWithTransforms(nextMatPayload);
        const encodedMov = encodeFirestorePayloadWithTransforms(movementPayload);

        writes.push(
          {
            update: {
              name: getDocumentResourceName(`packagingMaterials/${mat.id}`),
              fields: encodedMat.fields,
            },
            currentDocument: { updateTime: locked.updateTime },
            updateTransforms: encodedMat.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`packagingMovements/${movId}`),
              fields: encodedMov.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedMov.updateTransforms,
          }
        );

        recoveredMaterials.push({
          materialId: mat.id,
          materialSkuSnapshot: mat.sku,
          materialNameSnapshot: mat.name,
          unitSnapshot: unit,
          originalConsumedQty: item.originalConsumedQty,
          recoveredQty,
          previousBalance,
          newBalance,
          unitCostLkr: item.unitCostLkr,
          totalValueLkr: recVal,
          movementId: movId,
        });
      }

      const reversalPayload: Record<string, unknown> = {
        id: reversalId,
        reversalNumber,
        consumptionId,
        consumptionNumber: consumption.consumptionNumber,
        sourceType: consumption.sourceType,
        sourceRecordId: consumption.sourceRecordId,
        sourceReference: consumption.sourceReference,
        reason: validated.value.reason,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        recoveredMaterials,
        recoveredLineCount: recoveredMaterials.length,
        totalRecoveredCostLkr,
        movementIds,
        transactionDate: todayIso,
        reversedByUid: actor.uid,
        reversedByEmail: actor.email,
        reversedByRole: actor.role,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const auditId = `pkg_rev_${reversalId}`;
      const auditPayload: Record<string, unknown> = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'packagingMaterials',
        action: 'reverse_packaging_consumption',
        entityType: 'packagingConsumptionReversal',
        entityId: reversalId,
        summary: `Reversed ${consumption.consumptionNumber} (${consumption.sourceReference}): recovered ${recoveredMaterials.length} material(s), LKR ${totalRecoveredCostLkr.toFixed(2)}. Reason: ${validated.value.reason}`.slice(
          0,
          490
        ),
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedRev = encodeFirestorePayloadWithTransforms(reversalPayload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      writes.push(
        {
          update: {
            name: getDocumentResourceName(`packagingConsumptionReversals/${reversalId}`),
            fields: encodedRev.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedRev.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`auditLogs/${auditId}`),
            fields: encodedAudit.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedAudit.updateTransforms,
        }
      );

      await store.commitTransaction(actor.idToken, writes, txId);

      return {
        ok: true,
        status: 201,
        data: {
          reversal: {
            ...(reversalPayload as unknown as PackagingConsumptionReversalRecord),
            id: reversalId,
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
        error: toSafeUserMessage(err, 'Unable to reverse packaging consumption.'),
      };
    }
  }

  return {
    ok: false,
    status: 409,
    error: 'Concurrent inventory modification conflict. Please refresh and retry.',
  };
}
