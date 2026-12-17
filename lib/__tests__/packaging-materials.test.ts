import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { POST as categoriesPostRoute } from '@/app/api/packaging/categories/route';
import { POST as materialsPostRoute } from '@/app/api/packaging/materials/route';
import { POST as movementsPostRoute } from '@/app/api/packaging/movements/route';
import {
  decodeFirestoreFields,
  FirestoreCommitWrite,
  FirestoreRestError,
} from '@/lib/firestore-rest';
import {
  authenticatePackagingActor,
  executeCreatePackagingMaterial,
  executePackagingStockAdjustment,
  executePackagingStockReceive,
  executeSavePackagingCategory,
  executeSeedDefaultCategories,
  executeToggleCategoryStatus,
  executeToggleMaterialStatus,
  executeUpdatePackagingMaterial,
  PackagingRestStore,
  VerifiedPackagingActor,
} from '@/lib/packaging-server';
import {
  computePackagingDashboardMetrics,
  computeReceivingValuation,
  DEFAULT_PACKAGING_CATEGORIES,
  getPackagingStockHealth,
  normalizePackagingSku,
  reconcileMaterialBalance,
  validateAndPlanStockAdjustment,
  validatePackagingCategoryInput,
  validatePackagingMaterialInput,
  validateStockReceivingInput,
  validateUnitQuantityPrecision,
} from '@/lib/packaging-validation';
import {
  createDefaultDirectorPermissions,
  createFullOwnerPermissions,
  hasModulePermission,
  MODULE_DEFINITIONS,
  sanitizeDirectorPermissions,
} from '@/lib/rbac';
import {
  DirectorProfile,
  PackagingCategoryRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
} from '@/lib/types';

function makeOwnerActor(): VerifiedPackagingActor {
  return {
    uid: 'owner-uid-1',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'mock-owner-token',
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canExport: true,
  };
}

function makeDirectorActor(
  overrides: Partial<VerifiedPackagingActor> = {}
): VerifiedPackagingActor {
  return {
    uid: 'dir-uid-1',
    email: 'ops.director@hioppa.lk',
    role: 'director',
    idToken: 'mock-director-token',
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canExport: false,
    ...overrides,
  };
}

interface StoredDoc {
  data: Record<string, unknown>;
  updateTime: string;
}

class InMemoryPackagingRestStore implements PackagingRestStore {
  docs = new Map<string, StoredDoc>();
  private txSeq = 0;
  private versionSeq = 0;
  abortNextCommits = 0;

  seedDoc(path: string, data: Record<string, unknown>) {
    this.versionSeq += 1;
    this.docs.set(path, {
      data: { ...data },
      updateTime: `2026-12-17T00:00:0${this.versionSeq}.000Z`,
    });
  }

  getDocData(path: string): Record<string, unknown> | undefined {
    return this.docs.get(path)?.data;
  }

  listCollection(collectionId: string): Record<string, unknown>[] {
    const prefix = `${collectionId}/`;
    const out: Record<string, unknown>[] = [];
    for (const [k, v] of this.docs.entries()) {
      if (k.startsWith(prefix)) {
        out.push(v.data);
      }
    }
    return out;
  }

  beginTransaction = async (): Promise<string> => {
    this.txSeq += 1;
    return `tx_${this.txSeq}`;
  };

  rollbackTransaction = async (): Promise<void> => {
    return;
  };

  getDoc = async (
    _idToken: string,
    relativePath: string
  ): Promise<{ exists: boolean; data: Record<string, unknown> | null; updateTime?: string }> => {
    const existing = this.docs.get(relativePath);
    if (!existing) {
      return { exists: false, data: null };
    }
    return {
      exists: true,
      data: { ...existing.data },
      updateTime: existing.updateTime,
    };
  };

  runQuery = async (
    _idToken: string,
    structuredQuery: Record<string, unknown>
  ): Promise<Array<{ id: string; data: Record<string, unknown>; updateTime?: string }>> => {
    const fromArr = structuredQuery.from as Array<{ collectionId: string }> | undefined;
    const collectionId = fromArr?.[0]?.collectionId || '';
    const prefix = `${collectionId}/`;

    const whereClause = structuredQuery.where as
      | {
          fieldFilter?: {
            field?: { fieldPath?: string };
            op?: string;
            value?: { stringValue?: string };
          };
        }
      | undefined;

    const filterField = whereClause?.fieldFilter?.field?.fieldPath;
    const filterValue = whereClause?.fieldFilter?.value?.stringValue;
    const limit = typeof structuredQuery.limit === 'number' ? structuredQuery.limit : 500;

    const results: Array<{ id: string; data: Record<string, unknown>; updateTime?: string }> = [];
    for (const [path, entry] of this.docs.entries()) {
      if (!path.startsWith(prefix)) continue;
      const docId = path.slice(prefix.length);
      if (filterField && filterValue !== undefined) {
        if (entry.data[filterField] !== filterValue) continue;
      }
      results.push({
        id: docId,
        data: { ...entry.data },
        updateTime: entry.updateTime,
      });
      if (results.length >= limit) break;
    }
    return results;
  };

  commitTransaction = async (
    _idToken: string,
    writes: FirestoreCommitWrite[]
  ): Promise<{ commitTime?: string }> => {
    if (this.abortNextCommits > 0) {
      this.abortNextCommits -= 1;
      throw new FirestoreRestError('Simulated concurrent transaction conflict', 409, 'ABORTED');
    }

    const staged = new Map<string, StoredDoc>();
    const deletes = new Set<string>();
    const nowIso = new Date().toISOString();

    for (const write of writes) {
      if (write.update) {
        const marker = '/documents/';
        const idx = write.update.name.indexOf(marker);
        const relPath = idx >= 0 ? write.update.name.slice(idx + marker.length) : write.update.name;
        const current = this.docs.get(relPath);

        if (write.currentDocument?.exists === false && current) {
          throw new FirestoreRestError(`Document already exists: ${relPath}`, 409, 'ALREADY_EXISTS');
        }
        if (
          write.currentDocument?.updateTime &&
          (!current || current.updateTime !== write.currentDocument.updateTime)
        ) {
          throw new FirestoreRestError(`Precondition failed for ${relPath}`, 409, 'FAILED_PRECONDITION');
        }

        const decoded = decodeFirestoreFields(write.update.fields);
        for (const t of write.updateTransforms || []) {
          if (t.setToServerValue === 'REQUEST_TIME') {
            decoded[t.fieldPath] = nowIso;
          }
        }
        this.versionSeq += 1;
        staged.set(relPath, {
          data: decoded,
          updateTime: `2026-12-17T00:00:${String(this.versionSeq).padStart(2, '0')}.000Z`,
        });
      } else if (write.delete) {
        const marker = '/documents/';
        const idx = write.delete.indexOf(marker);
        const relPath = idx >= 0 ? write.delete.slice(idx + marker.length) : write.delete;
        deletes.add(relPath);
      }
    }

    for (const [k, v] of staged.entries()) {
      this.docs.set(k, v);
    }
    for (const delPath of deletes) {
      this.docs.delete(delPath);
    }

    return { commitTime: nowIso };
  };
}

describe('Packaging Materials Inventory – Phase 01 Validation & Precision', () => {
  it('enforces whole numbers for discrete units and allows up to 3 decimals for continuous units', () => {
    assert.equal(validateUnitQuantityPrecision(10, 'pieces', 'Qty').ok, true);
    assert.equal(validateUnitQuantityPrecision(10.5, 'pieces', 'Qty').ok, false);
    assert.equal(validateUnitQuantityPrecision(2.25, 'boxes', 'Qty').ok, false);

    const kgValid = validateUnitQuantityPrecision(12.3456, 'kg', 'Qty');
    assert.equal(kgValid.ok, true);
    if (kgValid.ok) {
      assert.equal(kgValid.value, 12.346);
    }

    const gramsZero = validateUnitQuantityPrecision(0, 'grams', 'Opening Stock', { allowZero: true });
    assert.equal(gramsZero.ok, true);

    const negativeCheck = validateUnitQuantityPrecision(-1, 'rolls', 'Qty', { allowZero: true });
    assert.equal(negativeCheck.ok, false);
  });

  it('validates packaging category inputs and slugs cleanly', () => {
    const ok = validatePackagingCategoryInput({
      name: 'Insulated Gel Coolers',
      description: 'Thermal foil pouches',
      displayOrder: 15,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.value.slug, 'insulated-gel-coolers');
      assert.equal(ok.value.active, true);
    }

    const tooShort = validatePackagingCategoryInput({ name: 'A' });
    assert.equal(tooShort.ok, false);
  });

  it('validates threshold hierarchy and SKU normalization on material inputs', () => {
    assert.equal(normalizePackagingSku(' pkg  box m '), 'PKG-BOX-M');

    const badThreshold = validatePackagingMaterialInput({
      name: 'Shipping Box Small',
      sku: 'box-sm-01',
      categoryId: 'pcat_boxes_cartons',
      unit: 'boxes',
      openingStock: 50,
      minimumStock: 30,
      reorderLevel: 10, // Invalid: lower than minimumStock
      unitCostLkr: 85,
      storageLocation: 'Rack A1',
    });
    assert.equal(badThreshold.ok, false);

    const badMax = validatePackagingMaterialInput({
      name: 'Shipping Box Small',
      sku: 'box-sm-01',
      categoryId: 'pcat_boxes_cartons',
      unit: 'boxes',
      openingStock: 50,
      minimumStock: 10,
      reorderLevel: 25,
      targetMaxStock: 20, // Invalid: lower than reorderLevel
      unitCostLkr: 85,
      storageLocation: 'Rack A1',
    });
    assert.equal(badMax.ok, false);
  });

  it('computes Weighted Average Cost accurately on stock receiving', () => {
    // Starting: 100 pcs @ LKR 50 = LKR 5,000
    // Receive:  100 pcs @ LKR 80 = LKR 8,000
    // New Total: 200 pcs @ LKR 13,000 => WAC LKR 65.00
    const val = computeReceivingValuation({
      previousStock: 100,
      previousUnitCostLkr: 50,
      previousTotalValueLkr: 5000,
      receivedQty: 100,
      receivedUnitCostLkr: 80,
      unit: 'pieces',
    });

    assert.equal(val.previousBalance, 100);
    assert.equal(val.newBalance, 200);
    assert.equal(val.movementTotalValueLkr, 8000);
    assert.equal(val.newTotalInventoryValueLkr, 13000);
    assert.equal(val.newUnitCostLkr, 65);
  });

  it('blocks receiving unit mismatches, inactive materials, and negative stock adjustments', () => {
    const mat: PackagingMaterialRecord = {
      id: 'pmat_1',
      sku: 'BAG-KRAFT-M',
      normalizedSku: 'BAG-KRAFT-M',
      name: 'Kraft Shopping Bag Medium',
      categoryId: 'pcat_shopping_bags',
      categoryName: 'Shopping Bags',
      unit: 'pieces',
      openingStock: 20,
      currentStock: 20,
      minimumStock: 10,
      reorderLevel: 15,
      unitCostLkr: 45,
      totalInventoryValueLkr: 900,
      valuationMethod: 'weighted_average',
      storageLocation: 'Matara Shelf B2',
      status: 'active',
      createdByUid: 'owner-uid-1',
      createdByEmail: 'hioppa.lk@gmail.com',
    };

    const mismatch = validateStockReceivingInput(
      {
        materialId: 'pmat_1',
        quantity: 50,
        unit: 'boxes', // Mismatch!
        unitCostLkr: 45,
        receivedDate: '2026-12-17',
        idempotencyKey: 'idem_mismatch_001',
      },
      mat
    );
    assert.equal(mismatch.ok, false);

    const inactiveReceive = validateStockReceivingInput(
      {
        materialId: 'pmat_1',
        quantity: 50,
        unit: 'pieces',
        unitCostLkr: 45,
        receivedDate: '2026-12-17',
        idempotencyKey: 'idem_inactive_001',
      },
      { ...mat, status: 'inactive' }
    );
    assert.equal(inactiveReceive.ok, false);

    const negativeAdj = validateAndPlanStockAdjustment(
      {
        materialId: 'pmat_1',
        adjustmentType: 'damaged_material',
        quantity: 25, // > 20 currentStock
        unit: 'pieces',
        adjustmentDate: '2026-12-17',
        reason: 'Water leak damaged cartons',
        idempotencyKey: 'idem_neg_001',
      },
      mat
    );
    assert.equal(negativeAdj.ok, false);
  });

  it('plans physical count corrections accurately in both directions', () => {
    const mat = {
      id: 'pmat_2',
      unit: 'rolls' as const,
      status: 'active' as const,
      currentStock: 15,
      unitCostLkr: 400,
      totalInventoryValueLkr: 6000,
    };

    const down = validateAndPlanStockAdjustment(
      {
        materialId: 'pmat_2',
        adjustmentType: 'physical_count_correction',
        quantity: 12,
        unit: 'rolls',
        adjustmentDate: '2026-12-17',
        reason: 'Weekly shelf verification count',
        idempotencyKey: 'idem_count_down_1',
      },
      mat
    );
    assert.equal(down.ok, true);
    if (down.ok) {
      assert.equal(down.value.quantityIn, 0);
      assert.equal(down.value.quantityOut, 3);
      assert.equal(down.value.newBalance, 12);
      assert.equal(down.value.newTotalInventoryValueLkr, 4800);
    }

    const up = validateAndPlanStockAdjustment(
      {
        materialId: 'pmat_2',
        adjustmentType: 'physical_count_correction',
        quantity: 18,
        unit: 'rolls',
        adjustmentDate: '2026-12-17',
        reason: 'Found unopened pack under bench',
        idempotencyKey: 'idem_count_up_1',
      },
      mat
    );
    assert.equal(up.ok, true);
    if (up.ok) {
      assert.equal(up.value.quantityIn, 3);
      assert.equal(up.value.quantityOut, 0);
      assert.equal(up.value.newBalance, 18);
      assert.equal(up.value.newTotalInventoryValueLkr, 7200);
    }
  });
});

describe('Packaging Materials Inventory – Server Atomic Transactions & Integrity', () => {
  it('seeds 12 default categories idempotently and prevents duplicate category names', async () => {
    const store = new InMemoryPackagingRestStore();
    const owner = makeOwnerActor();

    const firstSeed = await executeSeedDefaultCategories(owner, store);
    assert.equal(firstSeed.ok, true);
    if (firstSeed.ok) {
      assert.equal(firstSeed.data.seededCount, DEFAULT_PACKAGING_CATEGORIES.length);
    }

    const secondSeed = await executeSeedDefaultCategories(owner, store);
    assert.equal(secondSeed.ok, true);
    if (secondSeed.ok) {
      assert.equal(secondSeed.data.seededCount, 0);
    }

    const dupCat = await executeSavePackagingCategory(
      owner,
      {
        mode: 'create',
        input: { name: 'Courier Bags', description: 'Duplicate check' },
      },
      store
    );
    assert.equal(dupCat.ok, false);
    if (!dupCat.ok) {
      assert.equal(dupCat.status, 409);
    }

    const customCat = await executeSavePackagingCategory(
      owner,
      {
        mode: 'create',
        input: { name: 'Korean Ribbons', description: 'Branded satin ribbon' },
      },
      store
    );
    assert.equal(customCat.ok, true);
    if (customCat.ok) {
      const toggleOff = await executeToggleCategoryStatus(
        owner,
        customCat.data.category.id,
        false,
        store
      );
      assert.equal(toggleOff.ok, true);
      if (toggleOff.ok) {
        assert.equal(toggleOff.data.active, false);
      }
    }
  });

  it('creates materials with opening_stock ledger, enforces unique SKU, locks unit on edit, and supports status toggles', async () => {
    const store = new InMemoryPackagingRestStore();
    const owner = makeOwnerActor();
    await executeSeedDefaultCategories(owner, store);
    store.seedDoc('suppliers/sup_korea_pack', {
      id: 'sup_korea_pack',
      companyName: 'Seoul Packaging Co.',
      country: 'South Korea',
      status: 'active',
    });

    const created = await executeCreatePackagingMaterial(
      owner,
      {
        name: 'Double Wall Mailer Box M',
        sku: 'PKG-BOX-200',
        categoryId: 'pcat_boxes_cartons',
        unit: 'boxes',
        openingStock: 80,
        minimumStock: 20,
        reorderLevel: 35,
        targetMaxStock: 200,
        unitCostLkr: 140,
        supplierId: 'sup_korea_pack',
        storageLocation: 'Rack B-01',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    assert.equal(created.data.material.currentStock, 80);
    assert.equal(created.data.material.totalInventoryValueLkr, 11200);
    assert.equal(created.data.material.supplierName, 'Seoul Packaging Co.');
    assert.ok(created.data.openingMovement);
    assert.equal(created.data.openingMovement?.movementType, 'opening_stock');
    assert.equal(created.data.openingMovement?.quantityIn, 80);

    // Duplicate SKU must return 409
    const dupSku = await executeCreatePackagingMaterial(
      owner,
      {
        name: 'Another Mailer Box',
        sku: ' pkg box 200 ',
        categoryId: 'pcat_boxes_cartons',
        unit: 'boxes',
        openingStock: 10,
        minimumStock: 5,
        reorderLevel: 10,
        unitCostLkr: 100,
        storageLocation: 'Rack B-02',
      },
      store
    );
    assert.equal(dupSku.ok, false);
    if (!dupSku.ok) {
      assert.equal(dupSku.status, 409);
    }

    // Attempt unit change via edit must fail
    const badUnitEdit = await executeUpdatePackagingMaterial(
      owner,
      created.data.material.id,
      {
        name: 'Double Wall Mailer Box M',
        sku: 'PKG-BOX-200',
        categoryId: 'pcat_boxes_cartons',
        unit: 'pieces', // Locked!
        minimumStock: 20,
        reorderLevel: 35,
        unitCostLkr: 140,
        storageLocation: 'Rack B-01',
      },
      store
    );
    assert.equal(badUnitEdit.ok, false);

    // Valid metadata edit updates description/storage without altering stock
    const goodEdit = await executeUpdatePackagingMaterial(
      owner,
      created.data.material.id,
      {
        name: 'Double Wall Mailer Box M (v2)',
        sku: 'PKG-BOX-200',
        categoryId: 'pcat_boxes_cartons',
        unit: 'boxes',
        minimumStock: 25,
        reorderLevel: 40,
        unitCostLkr: 999, // Unit cost ignored during metadata edit
        storageLocation: 'Matara Zone C',
      },
      store
    );
    assert.equal(goodEdit.ok, true);
    if (goodEdit.ok) {
      assert.equal(goodEdit.data.material.currentStock, 80);
      assert.equal(goodEdit.data.material.storageLocation, 'Matara Zone C');
    }

    const deactivated = await executeToggleMaterialStatus(
      owner,
      created.data.material.id,
      'inactive',
      store
    );
    assert.equal(deactivated.ok, true);
    if (deactivated.ok) {
      assert.equal(deactivated.data.status, 'inactive');
    }
  });

  it('maintains ledger reconciliation through receiving, damaged write-offs, idempotency, and retry recovery', async () => {
    const store = new InMemoryPackagingRestStore();
    const owner = makeOwnerActor();
    await executeSeedDefaultCategories(owner, store);

    const created = await executeCreatePackagingMaterial(
      owner,
      {
        name: 'Branded Bubble Wrap 50m Roll',
        sku: 'PKG-BW-50',
        categoryId: 'pcat_bubble_wrap',
        unit: 'metres',
        openingStock: 50,
        minimumStock: 10,
        reorderLevel: 25,
        unitCostLkr: 100,
        storageLocation: 'Shelf D1',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const matId = created.data.material.id;

    // Simulate 1 transient ABORTED conflict during receiving; must recover automatically
    store.abortNextCommits = 1;
    const receiveKey = 'idem_receive_bubble_001';
    const received = await executePackagingStockReceive(
      owner,
      {
        materialId: matId,
        quantity: 50,
        unit: 'metres',
        unitCostLkr: 120,
        supplierReference: 'PO-PACK-771',
        receivedDate: '2026-12-17',
        idempotencyKey: receiveKey,
      },
      store
    );
    assert.equal(received.ok, true);
    if (!received.ok) return;
    assert.equal(received.data.material.currentStock, 100);
    assert.equal(received.data.material.unitCostLkr, 110);
    assert.equal(received.data.material.totalInventoryValueLkr, 11000);

    // Duplicate receiving submission with same idempotencyKey must fail with 409
    const duplicateReceive = await executePackagingStockReceive(
      owner,
      {
        materialId: matId,
        quantity: 50,
        unit: 'metres',
        unitCostLkr: 120,
        receivedDate: '2026-12-17',
        idempotencyKey: receiveKey,
      },
      store
    );
    assert.equal(duplicateReceive.ok, false);
    if (!duplicateReceive.ok) {
      assert.equal(duplicateReceive.status, 409);
    }

    // Adjustment: write off 12.5 metres damaged
    const damagedKey = 'idem_adjust_damaged_001';
    const adjusted = await executePackagingStockAdjustment(
      owner,
      {
        materialId: matId,
        adjustmentType: 'damaged_material',
        quantity: 12.5,
        unit: 'metres',
        adjustmentDate: '2026-12-17',
        reason: 'Forklift edge tear on outer roll',
        idempotencyKey: damagedKey,
      },
      store
    );
    assert.equal(adjusted.ok, true);
    if (!adjusted.ok) return;
    assert.equal(adjusted.data.material.currentStock, 87.5);
    assert.equal(adjusted.data.movement.quantityOut, 12.5);
    assert.equal(adjusted.data.movement.newBalance, 87.5);

    // Duplicate adjustment with same idempotencyKey must fail with 409
    const duplicateAdjust = await executePackagingStockAdjustment(
      owner,
      {
        materialId: matId,
        adjustmentType: 'damaged_material',
        quantity: 12.5,
        unit: 'metres',
        adjustmentDate: '2026-12-17',
        reason: 'Forklift edge tear on outer roll',
        idempotencyKey: damagedKey,
      },
      store
    );
    assert.equal(duplicateAdjust.ok, false);
    if (!duplicateAdjust.ok) {
      assert.equal(duplicateAdjust.status, 409);
    }

    // Verify full ledger reconciliation matches material.currentStock
    const allMovements = store.listCollection(
      'packagingMovements'
    ) as unknown as PackagingMovementRecord[];
    const matMovements = allMovements.filter((m) => m.materialId === matId);
    assert.equal(matMovements.length, 3);

    const recon = reconcileMaterialBalance(matMovements, 'metres');
    const latestMat = store.getDocData(
      `packagingMaterials/${matId}`
    ) as unknown as PackagingMaterialRecord;
    assert.equal(recon.totalIn, 100);
    assert.equal(recon.totalOut, 12.5);
    assert.equal(recon.netBalance, latestMat.currentStock);

    // Verify Audit Logs created for material create, receive, and adjust
    const auditLogs = store.listCollection('auditLogs');
    assert.ok(auditLogs.length >= 3);
  });

  it('computes unit-grouped KPI summaries without mixing incompatible physical units', () => {
    const categories: PackagingCategoryRecord[] = [
      {
        id: 'pcat_boxes_cartons',
        name: 'Boxes / Cartons',
        slug: 'boxes-cartons',
        active: true,
        isDefault: true,
        displayOrder: 1,
        createdByUid: 'u1',
        createdByEmail: 'hioppa.lk@gmail.com',
      },
    ];
    const materials: PackagingMaterialRecord[] = [
      {
        id: 'm1',
        sku: 'BOX-1',
        normalizedSku: 'BOX-1',
        name: 'Box 1',
        categoryId: 'pcat_boxes_cartons',
        categoryName: 'Boxes',
        unit: 'boxes',
        openingStock: 100,
        currentStock: 0,
        minimumStock: 10,
        reorderLevel: 20,
        unitCostLkr: 50,
        totalInventoryValueLkr: 0,
        valuationMethod: 'weighted_average',
        storageLocation: 'A1',
        status: 'active',
        createdByUid: 'u1',
        createdByEmail: 'hioppa.lk@gmail.com',
      },
      {
        id: 'm2',
        sku: 'TAPE-1',
        normalizedSku: 'TAPE-1',
        name: 'Tape 1',
        categoryId: 'pcat_packing_tape',
        categoryName: 'Packing Tape',
        unit: 'rolls',
        openingStock: 30,
        currentStock: 15,
        minimumStock: 10,
        reorderLevel: 20,
        unitCostLkr: 200,
        totalInventoryValueLkr: 3000,
        valuationMethod: 'weighted_average',
        storageLocation: 'B1',
        status: 'active',
        createdByUid: 'u1',
        createdByEmail: 'hioppa.lk@gmail.com',
      },
      {
        id: 'm3',
        sku: 'ROLL-2',
        normalizedSku: 'ROLL-2',
        name: 'Tape 2',
        categoryId: 'pcat_packing_tape',
        categoryName: 'Packing Tape',
        unit: 'rolls',
        openingStock: 25,
        currentStock: 25,
        minimumStock: 5,
        reorderLevel: 10,
        unitCostLkr: 300,
        totalInventoryValueLkr: 7500,
        valuationMethod: 'weighted_average',
        storageLocation: 'B2',
        status: 'active',
        createdByUid: 'u1',
        createdByEmail: 'hioppa.lk@gmail.com',
      },
    ];

    assert.equal(getPackagingStockHealth(materials[0]), 'out_of_stock');
    assert.equal(getPackagingStockHealth(materials[1]), 'low');
    assert.equal(getPackagingStockHealth(materials[2]), 'healthy');

    const metrics = computePackagingDashboardMetrics(
      materials,
      categories,
      [],
      new Date('2026-12-17T10:00:00Z')
    );

    assert.equal(metrics.activeMaterialCount, 3);
    assert.equal(metrics.outOfStockCount, 1);
    assert.equal(metrics.lowStockCount, 2); // m1 (out_of_stock) + m2 (low)
    assert.equal(metrics.totalInventoryValueLkr, 10500);
    assert.equal(metrics.unitBreakdown.length, 2);

    const rollsGroup = metrics.unitBreakdown.find((u) => u.unit === 'rolls');
    assert.ok(rollsGroup);
    assert.equal(rollsGroup?.totalQuantity, 40); // 15 + 25 rolls (never mixed with boxes)
    assert.equal(rollsGroup?.totalValueLkr, 10500);
  });
});

describe('Packaging Materials Inventory – RBAC & API Route Security', () => {
  it('defaults Director packagingMaterials permissions to NO_ACCESS and supports Owner delegation', () => {
    const modDef = MODULE_DEFINITIONS.find((m) => m.key === 'packagingMaterials');
    assert.ok(modDef);
    assert.equal(modDef?.ownerOnly, false);

    const defaultPerms = createDefaultDirectorPermissions();
    assert.deepEqual(defaultPerms.packagingMaterials, {
      view: false,
      create: false,
      edit: false,
      delete: false,
      approve: false,
      export: false,
    });

    const ownerPerms = createFullOwnerPermissions();
    assert.equal(ownerPerms.packagingMaterials.view, true);

    const unauthorizedDirector: DirectorProfile = {
      uid: 'd1',
      email: 'dir@hioppa.lk',
      displayName: 'Director',
      role: 'director',
      active: true,
      permissions: defaultPerms,
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
    };
    assert.equal(
      hasModulePermission('director', unauthorizedDirector, 'packagingMaterials', 'view'),
      false
    );
    assert.equal(hasModulePermission('owner', null, 'packagingMaterials', 'edit'), true);

    // sanitizeDirectorPermissions cannot escalate actions when view is false
    const sanitized = sanitizeDirectorPermissions({
      packagingMaterials: { view: false, create: true, edit: true },
    });
    assert.equal(sanitized.packagingMaterials.view, false);
    assert.equal(sanitized.packagingMaterials.create, false);
    assert.equal(sanitized.packagingMaterials.edit, false);
  });

  it('blocks view-only Director from creating categories, receiving stock, or adjusting stock', async () => {
    const store = new InMemoryPackagingRestStore();
    const owner = makeOwnerActor();
    await executeSeedDefaultCategories(owner, store);

    const created = await executeCreatePackagingMaterial(
      owner,
      {
        name: 'Thermal Waybill Roll',
        sku: 'LBL-THM-100',
        categoryId: 'pcat_shipping_labels',
        unit: 'rolls',
        openingStock: 10,
        minimumStock: 2,
        reorderLevel: 5,
        unitCostLkr: 550,
        storageLocation: 'Shelf E1',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const viewOnlyDirector = makeDirectorActor({ canView: true, canCreate: false, canEdit: false });

    const catRes = await executeSavePackagingCategory(
      viewOnlyDirector,
      { mode: 'create', input: { name: 'Forbidden Category' } },
      store
    );
    assert.equal(catRes.ok, false);
    if (!catRes.ok) assert.equal(catRes.status, 403);

    const recvRes = await executePackagingStockReceive(
      viewOnlyDirector,
      {
        materialId: created.data.material.id,
        quantity: 5,
        unit: 'rolls',
        unitCostLkr: 550,
        receivedDate: '2026-12-17',
        idempotencyKey: 'idem_forbidden_recv',
      },
      store
    );
    assert.equal(recvRes.ok, false);
    if (!recvRes.ok) assert.equal(recvRes.status, 403);

    // Director with create=true, edit=false can receive stock but CANNOT run stock adjustments
    const createOnlyDirector = makeDirectorActor({ canView: true, canCreate: true, canEdit: false });
    const adjRes = await executePackagingStockAdjustment(
      createOnlyDirector,
      {
        materialId: created.data.material.id,
        adjustmentType: 'decrease_adjustment',
        quantity: 1,
        unit: 'rolls',
        adjustmentDate: '2026-12-17',
        reason: 'Attempted unauthorized adjustment',
        idempotencyKey: 'idem_forbidden_adj',
      },
      store
    );
    assert.equal(adjRes.ok, false);
    if (!adjRes.ok) assert.equal(adjRes.status, 403);
  });

  it('rejects unauthenticated requests across all Packaging API routes with 401', async () => {
    const authRes = await authenticatePackagingActor(
      new NextRequest('http://localhost/api/packaging/materials', { method: 'POST' }),
      'create'
    );
    assert.equal(authRes.ok, false);
    if (!authRes.ok) assert.equal(authRes.status, 401);

    const catRouteRes = await categoriesPostRoute(
      new NextRequest('http://localhost/api/packaging/categories', {
        method: 'POST',
        body: JSON.stringify({ action: 'seed_defaults' }),
      })
    );
    assert.equal(catRouteRes.status, 401);

    const matRouteRes = await materialsPostRoute(
      new NextRequest('http://localhost/api/packaging/materials', {
        method: 'POST',
        body: JSON.stringify({ action: 'create' }),
      })
    );
    assert.equal(matRouteRes.status, 401);

    const movRouteRes = await movementsPostRoute(
      new NextRequest('http://localhost/api/packaging/movements', {
        method: 'POST',
        body: JSON.stringify({ action: 'receive' }),
      })
    );
    assert.equal(movRouteRes.status, 401);
  });
});
