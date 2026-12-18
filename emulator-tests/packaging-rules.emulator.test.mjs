import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'gen-lang-client-0373530500';
const OWNER_UID = 'ZQEOjsH02zPEHpF8YHozBbz0QlJ3';
const OWNER_EMAIL = 'hioppa.lk@gmail.com';
const RULES_PATH = path.resolve(import.meta.dirname, '..', 'firestore.rules');

const DIR_DELETE_ONLY = {
  uid: 'dir-delete-only',
  email: 'dir.delete@hioppa.test',
  permissions: {
    packagingMaterials: { view: true, create: false, edit: false, delete: true, export: false },
  },
};

const DIR_VIEW_ONLY = {
  uid: 'dir-view-only',
  email: 'dir.view@hioppa.test',
  permissions: {
    packagingMaterials: { view: true, create: false, edit: false, delete: false, export: false },
  },
};

const DIR_CREATE_ONLY = {
  uid: 'dir-create-only',
  email: 'dir.create@hioppa.test',
  permissions: {
    packagingMaterials: { view: true, create: true, edit: false, delete: false, export: false },
  },
};

const DIR_EDIT_ONLY = {
  uid: 'dir-edit-only',
  email: 'dir.edit@hioppa.test',
  permissions: {
    packagingMaterials: { view: true, create: false, edit: true, delete: false, export: false },
  },
};

const DIR_NO_ACCESS = {
  uid: 'dir-no-access',
  email: 'dir.none@hioppa.test',
  permissions: {
    packagingMaterials: { view: false, create: false, edit: false, delete: false, export: false },
  },
};

function makeMaterialDoc(id, overrides = {}) {
  const unitCostLkr = overrides.unitCostLkr ?? 50;
  const currentStock = overrides.currentStock ?? 40;
  return {
    id,
    sku: `SKU-${id.toUpperCase()}`.slice(0, 48),
    normalizedSku: `SKU-${id.toUpperCase()}`.slice(0, 48),
    name: `Material ${id}`,
    categoryId: 'pcat_boxes_cartons',
    categoryName: 'Boxes / Cartons',
    unit: 'pieces',
    openingStock: 50,
    currentStock,
    minimumStock: 5,
    reorderLevel: 10,
    unitCostLkr,
    totalInventoryValueLkr: Number((currentStock * unitCostLkr).toFixed(2)),
    valuationMethod: 'weighted_average',
    storageLocation: 'Rack A1',
    status: 'active',
    createdByUid: OWNER_UID,
    createdByEmail: OWNER_EMAIL,
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    updatedAt: new Date('2026-12-18T00:00:00.000Z'),
    ...overrides,
  };
}

function makeConsumptionDoc(id, materialIds, overrides = {}) {
  const qtyPerMat = overrides.qtyPerMat ?? 2;
  const unitCost = overrides.unitCost ?? 50;
  const consumedMaterials = materialIds.map((materialId) => ({
    materialId,
    sku: `SKU-${materialId.toUpperCase()}`,
    name: `Material ${materialId}`,
    unitSnapshot: 'pieces',
    quantityConsumed: qtyPerMat,
    unitCostLkr: unitCost,
    totalValueLkr: Number((qtyPerMat * unitCost).toFixed(2)),
  }));
  const movementIds = materialIds.map((m) => `pmov_use_${id}_${m}`);
  const totalCostLkr = Number((materialIds.length * qtyPerMat * unitCost).toFixed(2));
  return {
    id,
    consumptionNumber: `PKG-USE-${id.slice(-6).toUpperCase()}`,
    sourceType: 'website_order',
    sourceRecordId: `ord_${id}`,
    sourceReference: `HO-${id}`,
    sourceStatusSnapshot: 'confirmed',
    customerNameSnapshot: 'Test Customer',
    sourceItems: [{ productId: 'prod_1', sku: 'P1', name: 'Serum', quantity: 1 }],
    consumedMaterials,
    materialLineCount: consumedMaterials.length,
    totalProductUnits: 1,
    totalCostLkr,
    movementIds,
    transactionDate: '2026-12-18',
    idempotencyKey: `idem_${id}`,
    confirmedByUid: OWNER_UID,
    confirmedByEmail: OWNER_EMAIL,
    confirmedByRole: 'owner',
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    ...overrides,
  };
}

function buildAtomicReversalBatch(db, actor, consumption, recoveries) {
  const batch = writeBatch(db);
  const revId = `prev_${consumption.id}`;
  const recoveredMaterials = [];
  const movementIds = [];
  let totalRecoveredCostLkr = 0;

  for (const rec of recoveries) {
    const movId = rec.movId ?? `pmov_rev_${consumption.id}_${rec.materialId}`;
    const prevBal = rec.prevBal;
    const qty = rec.qty;
    const newBal = Number((prevBal + qty).toFixed(3));
    const unitCost = rec.unitCost ?? 50;
    const recVal = rec.overrideMoveVal ?? Number((qty * unitCost).toFixed(2));
    const prevVal = Number((prevBal * unitCost).toFixed(2));
    const newMatVal = rec.overrideMatVal ?? Number((prevVal + recVal).toFixed(2));
    const matNewBal = rec.overrideMatStock ?? newBal;

    movementIds.push(movId);
    totalRecoveredCostLkr = Number((totalRecoveredCostLkr + recVal).toFixed(2));

    batch.update(doc(db, 'packagingMaterials', rec.materialId), {
      currentStock: matNewBal,
      totalInventoryValueLkr: newMatVal,
      lastReversalId: rec.overrideLastRevId ?? revId,
      lastReversalMovementId: rec.overrideLastMovId ?? movId,
      updatedByUid: actor.uid,
      updatedByEmail: actor.email,
      updatedAt: serverTimestamp(),
    });

    if (!rec.skipMovement) {
      batch.set(doc(db, 'packagingMovements', movId), {
        id: movId,
        movementNumber: `PMV-REV-${rec.materialId.slice(-4).toUpperCase()}`,
        materialId: rec.materialId,
        materialSkuSnapshot: `SKU-${rec.materialId.toUpperCase()}`.slice(0, 48),
        materialNameSnapshot: `Material ${rec.materialId}`,
        unitSnapshot: 'pieces',
        categoryIdSnapshot: 'pcat_boxes_cartons',
        movementType: 'packaging_consumption_reversal',
        quantityIn: qty,
        quantityOut: 0,
        previousBalance: prevBal,
        newBalance: newBal,
        unitCostLkr: unitCost,
        totalValueLkr: recVal,
        referenceNumber: consumption.sourceReference,
        sourceType: 'consumption_reversal',
        sourceRecordId: consumption.id,
        storageLocation: 'Rack A1',
        transactionDate: '2026-12-18',
        reason: 'Order cancelled before dispatch',
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        performedByRole: actor.role,
        createdAt: serverTimestamp(),
      });
    }

    recoveredMaterials.push({
      materialId: rec.materialId,
      recoveredQty: qty,
      previousBalance: prevBal,
      newBalance: newBal,
      unitCostLkr: unitCost,
      totalValueLkr: recVal,
      movementId: movId,
    });
  }

  const finalRevId = recoveries[0]?.overrideRevDocId ?? revId;
  if (!recoveries[0]?.skipReversalDoc) {
    batch.set(doc(db, 'packagingConsumptionReversals', finalRevId), {
      id: finalRevId,
      reversalNumber: `PKG-REV-${consumption.id.slice(-6).toUpperCase()}`,
      consumptionId: consumption.id,
      consumptionNumber: consumption.consumptionNumber,
      sourceType: consumption.sourceType,
      sourceRecordId: consumption.sourceRecordId,
      sourceReference: consumption.sourceReference,
      reason: 'Order cancelled before dispatch',
      recoveredMaterials,
      recoveredLineCount: recoveredMaterials.length,
      totalRecoveredCostLkr,
      movementIds,
      transactionDate: '2026-12-18',
      reversedByUid: actor.uid,
      reversedByEmail: actor.email,
      reversedByRole: actor.role,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'auditLogs', `pkg_rev_${finalRevId}`), {
    id: `pkg_rev_${finalRevId}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    module: 'packagingMaterials',
    action: 'reverse_packaging_consumption',
    entityType: 'packagingConsumptionReversal',
    entityId: finalRevId,
    summary: `Reversed ${consumption.consumptionNumber}`,
    createdAt: serverTimestamp(),
  });

  return batch;
}

describe('HI OPPA Packaging Materials – Firestore Rules Emulator Tests', () => {
  let testEnv;

  before(async () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host: '127.0.0.1', port: 8080 },
    });
  });

  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const d of [
        DIR_DELETE_ONLY,
        DIR_VIEW_ONLY,
        DIR_CREATE_ONLY,
        DIR_EDIT_ONLY,
        DIR_NO_ACCESS,
      ]) {
        await setDoc(doc(db, 'directorProfiles', d.uid), {
          uid: d.uid,
          email: d.email,
          role: 'director',
          active: true,
          permissions: d.permissions,
        });
      }

      await setDoc(doc(db, 'packagingMaterials', 'mat_1'), makeMaterialDoc('mat_1'));
      await setDoc(doc(db, 'packagingMaterials', 'mat_2'), makeMaterialDoc('mat_2'));
      await setDoc(doc(db, 'packagingProfiles', 'prof_1'), {
        id: 'prof_1',
        code: 'PROF-1',
        normalizedCode: 'PROF-1',
        name: 'Standard Pack',
        normalizedName: 'standard pack',
        items: [{ materialId: 'mat_1', unitSnapshot: 'pieces', quantityPerUnit: 1 }],
        itemCount: 1,
        active: true,
        createdByUid: OWNER_UID,
        createdByEmail: OWNER_EMAIL,
        createdAt: new Date('2026-12-18T00:00:00.000Z'),
        updatedAt: new Date('2026-12-18T00:00:00.000Z'),
      });
      await setDoc(doc(db, 'productPackagingAssignments', 'prod_existing'), {
        id: 'prod_existing',
        productId: 'prod_existing',
        productSkuSnapshot: 'SKU-EX',
        productNameSnapshot: 'Existing Product',
        assignmentMode: 'profile',
        profileId: 'prof_1',
        createdByUid: OWNER_UID,
        createdByEmail: OWNER_EMAIL,
        createdAt: new Date('2026-12-18T00:00:00.000Z'),
        updatedAt: new Date('2026-12-18T00:00:00.000Z'),
      });
      await setDoc(
        doc(db, 'packagingConsumptions', 'pcon_1'),
        makeConsumptionDoc('pcon_1', ['mat_1', 'mat_2'])
      );
      await setDoc(doc(db, 'packagingMovements', 'pmov_existing'), {
        id: 'pmov_existing',
        movementNumber: 'PMV-RCV-0001',
        materialId: 'mat_1',
        materialSkuSnapshot: 'SKU-MAT_1',
        materialNameSnapshot: 'Material mat_1',
        unitSnapshot: 'pieces',
        categoryIdSnapshot: 'pcat_boxes_cartons',
        movementType: 'stock_receive',
        quantityIn: 10,
        quantityOut: 0,
        previousBalance: 30,
        newBalance: 40,
        unitCostLkr: 50,
        totalValueLkr: 500,
        sourceType: 'stock_receiving',
        sourceRecordId: 'pmov_existing',
        transactionDate: '2026-12-18',
        reason: 'Initial receipt',
        performedByUid: OWNER_UID,
        performedByEmail: OWNER_EMAIL,
        performedByRole: 'owner',
        createdAt: new Date('2026-12-18T00:00:00.000Z'),
      });
    });
  });

  it('Owner: full reversal succeeds and immutable ledgers reject update/delete', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID, { email: OWNER_EMAIL }).firestore();
    const con = makeConsumptionDoc('pcon_1', ['mat_1', 'mat_2']);
    const batch = buildAtomicReversalBatch(
      ownerDb,
      { uid: OWNER_UID, email: OWNER_EMAIL, role: 'owner' },
      con,
      [
        { materialId: 'mat_1', prevBal: 40, qty: 2 },
        { materialId: 'mat_2', prevBal: 40, qty: 2 },
      ]
    );
    await assertSucceeds(batch.commit());

    // Immutable ledger protections even for Owner
    await assertFails(updateDoc(doc(ownerDb, 'packagingMovements', 'pmov_existing'), { reason: 'tamper' }));
    await assertFails(deleteDoc(doc(ownerDb, 'packagingMovements', 'pmov_existing')));
    await assertFails(updateDoc(doc(ownerDb, 'packagingConsumptions', 'pcon_1'), { totalCostLkr: 0 }));
    await assertFails(deleteDoc(doc(ownerDb, 'packagingConsumptions', 'pcon_1')));
    await assertFails(updateDoc(doc(ownerDb, 'packagingConsumptionReversals', 'prev_pcon_1'), { reason: 'tamper' }));
    await assertFails(deleteDoc(doc(ownerDb, 'packagingConsumptionReversals', 'prev_pcon_1')));
  });

  it('Owner: stock receiving and adjustments succeed', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID, { email: OWNER_EMAIL }).firestore();
    const batch = writeBatch(ownerDb);
    batch.update(doc(ownerDb, 'packagingMaterials', 'mat_1'), {
      currentStock: 35,
      totalInventoryValueLkr: 1750,
      updatedByUid: OWNER_UID,
      updatedByEmail: OWNER_EMAIL,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(ownerDb, 'packagingMovements', 'pmov_adj_1'), {
      id: 'pmov_adj_1',
      movementNumber: 'PMV-ADJ-0001',
      materialId: 'mat_1',
      materialSkuSnapshot: 'SKU-MAT_1',
      materialNameSnapshot: 'Material mat_1',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes_cartons',
      movementType: 'damaged_material',
      quantityIn: 0,
      quantityOut: 5,
      previousBalance: 40,
      newBalance: 35,
      unitCostLkr: 50,
      totalValueLkr: 250,
      sourceType: 'stock_adjustment',
      sourceRecordId: 'pmov_adj_1',
      transactionDate: '2026-12-18',
      reason: 'Damaged in storage',
      performedByUid: OWNER_UID,
      performedByEmail: OWNER_EMAIL,
      performedByRole: 'owner',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('Delete-only Director: valid atomic partial reversal succeeds', async () => {
    const db = testEnv
      .authenticatedContext(DIR_DELETE_ONLY.uid, { email: DIR_DELETE_ONLY.email })
      .firestore();
    const con = makeConsumptionDoc('pcon_1', ['mat_1', 'mat_2']);
    const batch = buildAtomicReversalBatch(
      db,
      { uid: DIR_DELETE_ONLY.uid, email: DIR_DELETE_ONLY.email, role: 'director' },
      con,
      [{ materialId: 'mat_1', prevBal: 40, qty: 1 }]
    );
    await assertSucceeds(batch.commit());

    const matSnap = await getDoc(doc(db, 'packagingMaterials', 'mat_1'));
    assert.equal(matSnap.data()?.currentStock, 41);
    assert.equal(matSnap.data()?.lastReversalId, 'prev_pcon_1');
  });

  it('Delete-only Director: direct stock increase, missing docs, replay, excessive delta, and adjustments fail', async () => {
    const db = testEnv
      .authenticatedContext(DIR_DELETE_ONLY.uid, { email: DIR_DELETE_ONLY.email })
      .firestore();
    const con = makeConsumptionDoc('pcon_1', ['mat_1', 'mat_2']);
    const actor = { uid: DIR_DELETE_ONLY.uid, email: DIR_DELETE_ONLY.email, role: 'director' };

    // 1. Direct stock increase without reversal/movement docs
    await assertFails(
      updateDoc(doc(db, 'packagingMaterials', 'mat_1'), {
        currentStock: 99,
        totalInventoryValueLkr: 4950,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: serverTimestamp(),
      })
    );

    // 2. Missing movement doc
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_1', prevBal: 40, qty: 1, skipMovement: true },
      ]).commit()
    );

    // 3. Missing reversal doc
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_1', prevBal: 40, qty: 1, skipReversalDoc: true },
      ]).commit()
    );

    // 4. Excessive stock increase beyond movement quantityIn
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_1', prevBal: 40, qty: 1, overrideMatStock: 50 },
      ]).commit()
    );

    // 5. Excessive inventory value increase beyond movement value
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_1', prevBal: 40, qty: 1, overrideMatVal: 9999 },
      ]).commit()
    );

    // 6. Non-deterministic reversal ID rejected
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_1', prevBal: 40, qty: 1, overrideRevDocId: 'prev_fake_id', overrideLastRevId: 'prev_fake_id' },
      ]).commit()
    );

    // 7. Normal stock decrease adjustment forbidden
    await assertFails(
      setDoc(doc(db, 'packagingMovements', 'pmov_bad_adj'), {
        id: 'pmov_bad_adj',
        movementNumber: 'PMV-ADJ-0099',
        materialId: 'mat_1',
        materialSkuSnapshot: 'SKU-MAT_1',
        materialNameSnapshot: 'Material mat_1',
        unitSnapshot: 'pieces',
        categoryIdSnapshot: 'pcat_boxes_cartons',
        movementType: 'decrease_adjustment',
        quantityIn: 0,
        quantityOut: 1,
        previousBalance: 40,
        newBalance: 39,
        unitCostLkr: 50,
        totalValueLkr: 50,
        sourceType: 'stock_adjustment',
        sourceRecordId: 'pmov_bad_adj',
        transactionDate: '2026-12-18',
        reason: 'Forbidden adjustment attempt',
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        performedByRole: 'director',
        createdAt: serverTimestamp(),
      })
    );

    // 8. Valid reversal succeeds once, duplicate reversal fails
    await assertSucceeds(
      buildAtomicReversalBatch(db, actor, con, [{ materialId: 'mat_1', prevBal: 40, qty: 1 }]).commit()
    );
    await assertFails(
      buildAtomicReversalBatch(db, actor, con, [
        { materialId: 'mat_2', prevBal: 40, qty: 1, movId: 'pmov_rev_dup_mat2' },
      ]).commit()
    );
  });

  it('Director boundaries: view-only, create-only, edit-only, and no-access enforced', async () => {
    const viewDb = testEnv
      .authenticatedContext(DIR_VIEW_ONLY.uid, { email: DIR_VIEW_ONLY.email })
      .firestore();
    await assertSucceeds(getDoc(doc(viewDb, 'packagingMaterials', 'mat_1')));
    await assertFails(
      updateDoc(doc(viewDb, 'packagingMaterials', 'mat_1'), {
        storageLocation: 'Rack B9',
        updatedAt: serverTimestamp(),
      })
    );

    const noAccessDb = testEnv
      .authenticatedContext(DIR_NO_ACCESS.uid, { email: DIR_NO_ACCESS.email })
      .firestore();
    await assertFails(getDoc(doc(noAccessDb, 'packagingMaterials', 'mat_1')));

    const createDb = testEnv
      .authenticatedContext(DIR_CREATE_ONLY.uid, { email: DIR_CREATE_ONLY.email })
      .firestore();
    await assertFails(
      updateDoc(doc(createDb, 'productPackagingAssignments', 'prod_existing'), {
        profileId: 'prof_1',
        updatedAt: serverTimestamp(),
      })
    );

    const editDb = testEnv
      .authenticatedContext(DIR_EDIT_ONLY.uid, { email: DIR_EDIT_ONLY.email })
      .firestore();
    await assertFails(
      setDoc(doc(editDb, 'productPackagingAssignments', 'prod_new'), {
        id: 'prod_new',
        productId: 'prod_new',
        productSkuSnapshot: 'SKU-NEW',
        productNameSnapshot: 'New Product',
        assignmentMode: 'profile',
        profileId: 'prof_1',
        createdByUid: DIR_EDIT_ONLY.uid,
        createdByEmail: DIR_EDIT_ONLY.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Transaction access-call limits: 1, 8, and 9 distinct materials reversed by delete-only Director', async () => {
    const runLimitCase = async (count) => {
      const matIds = Array.from({ length: count }, (_, i) => `lim_mat_${i + 1}`);
      const conId = `pcon_lim_${count}`;
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const sdb = ctx.firestore();
        for (const mId of matIds) {
          await setDoc(doc(sdb, 'packagingMaterials', mId), makeMaterialDoc(mId, { currentStock: 20 }));
        }
        await setDoc(doc(sdb, 'packagingConsumptions', conId), makeConsumptionDoc(conId, matIds));
      });

      const db = testEnv
        .authenticatedContext(DIR_DELETE_ONLY.uid, { email: DIR_DELETE_ONLY.email })
        .firestore();
      const con = makeConsumptionDoc(conId, matIds);
      const batch = buildAtomicReversalBatch(
        db,
        { uid: DIR_DELETE_ONLY.uid, email: DIR_DELETE_ONLY.email, role: 'director' },
        con,
        matIds.map((materialId) => ({ materialId, prevBal: 20, qty: 1 }))
      );
      return batch.commit();
    };

    // 1 distinct material -> expected PASS (4 shared + 2 = 6 access calls <= 20)
    await assertSucceeds(runLimitCase(1));

    // 8 distinct materials -> theoretical boundary (4 shared + 16 = 20 access calls)
    try {
      await runLimitCase(8);
      console.log('[LIMIT TEST] 8 materials: SUCCEEDED');
    } catch (err) {
      console.log('[LIMIT TEST] 8 materials: FAILED ->', err?.message || err);
    }

    // 9 distinct materials -> expected FAIL if Firestore enforces 20 transaction-wide calls
    try {
      await runLimitCase(9);
      console.log('[LIMIT TEST] 9 materials: SUCCEEDED');
    } catch (err) {
      console.log('[LIMIT TEST] 9 materials: FAILED ->', err?.message || err);
    }
  });
});
