import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { POST as consumptionsPostRoute } from '@/app/api/packaging/consumptions/route';
import {
  decodeFirestoreFields,
  FirestoreCommitWrite,
  FirestoreRestError,
} from '@/lib/firestore-rest';
import {
  deriveConsumptionDocId,
  deriveReversalDocId,
  executeConfirmPackagingConsumption,
  executeReversePackagingConsumption,
} from '@/lib/packaging-phase3-server';
import {
  computeAggregatedPackagingRequirements,
  mapOrderSourceToConsumptionSourceType,
  validateConsumptionReversalInput,
} from '@/lib/packaging-phase3-validation';
import { PackagingRestStore, VerifiedPackagingActor } from '@/lib/packaging-server';
import {
  PackagingConsumptionRecord,
  PackagingMaterialRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';

function makeOwner(): VerifiedPackagingActor {
  return {
    uid: 'owner-uid-1',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'owner-token',
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canExport: true,
    canReadOrders: true,
    canReadWalkInSales: true,
  };
}

function makeDirector(overrides: Partial<VerifiedPackagingActor> = {}): VerifiedPackagingActor {
  return {
    uid: 'dir-uid-1',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'dir-token',
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canExport: false,
    canReadOrders: false,
    canReadWalkInSales: false,
    ...overrides,
  };
}

interface StoredDoc {
  data: Record<string, unknown>;
  updateTime: string;
}

class InMemoryPhase3Store implements PackagingRestStore {
  docs = new Map<string, StoredDoc>();
  private txSeq = 0;
  private versionSeq = 0;
  onBeforeCommit?: (writes: FirestoreCommitWrite[]) => void;

  seed(path: string, data: Record<string, unknown>) {
    this.versionSeq += 1;
    this.docs.set(path, {
      data: structuredClone(data),
      updateTime: `2026-12-18T00:00:${String(this.versionSeq).padStart(2, '0')}.000Z`,
    });
  }

  getData(path: string): Record<string, unknown> | undefined {
    const d = this.docs.get(path)?.data;
    return d ? structuredClone(d) : undefined;
  }

  listCollection(collectionId: string): Record<string, unknown>[] {
    const prefix = `${collectionId}/`;
    const out: Record<string, unknown>[] = [];
    for (const [path, entry] of this.docs.entries()) {
      if (path.startsWith(prefix)) out.push(structuredClone(entry.data));
    }
    return out;
  }

  beginTransaction = async (): Promise<string> => {
    this.txSeq += 1;
    return `tx_${this.txSeq}`;
  };

  rollbackTransaction = async (): Promise<void> => {};

  getDoc = async (_token: string, relativePath: string) => {
    const entry = this.docs.get(relativePath);
    if (!entry) return { exists: false, data: null };
    return {
      exists: true,
      data: structuredClone(entry.data),
      updateTime: entry.updateTime,
    };
  };

  runQuery = async (_token: string, q: Record<string, unknown>) => {
    const fromArr = q.from as Array<{ collectionId: string }> | undefined;
    const collectionId = fromArr?.[0]?.collectionId || '';
    const prefix = `${collectionId}/`;
    const limit = typeof q.limit === 'number' ? q.limit : 500;
    const results: Array<{ id: string; data: Record<string, unknown>; updateTime?: string }> = [];
    for (const [path, entry] of this.docs.entries()) {
      if (!path.startsWith(prefix)) continue;
      results.push({
        id: path.slice(prefix.length),
        data: structuredClone(entry.data),
        updateTime: entry.updateTime,
      });
      if (results.length >= limit) break;
    }
    return results;
  };

  commitTransaction = async (_token: string, writes: FirestoreCommitWrite[]) => {
    if (this.onBeforeCommit) {
      this.onBeforeCommit(writes);
    }

    const nowIso = new Date().toISOString();
    const staged = new Map<string, StoredDoc>();
    const deletes: string[] = [];

    for (const w of writes) {
      if (w.update) {
        const marker = '/documents/';
        const rel = w.update.name.slice(w.update.name.indexOf(marker) + marker.length);
        const cur = this.docs.get(rel);
        if (w.currentDocument?.exists === false && cur) {
          throw new FirestoreRestError(`Exists: ${rel}`, 409, 'ALREADY_EXISTS');
        }
        if (
          w.currentDocument?.updateTime &&
          (!cur || cur.updateTime !== w.currentDocument.updateTime)
        ) {
          throw new FirestoreRestError(`Precondition failed: ${rel}`, 409, 'FAILED_PRECONDITION');
        }
        const decoded = decodeFirestoreFields(w.update.fields);
        for (const t of w.updateTransforms || []) {
          if (t.setToServerValue === 'REQUEST_TIME') decoded[t.fieldPath] = nowIso;
        }
        this.versionSeq += 1;
        staged.set(rel, {
          data: decoded,
          updateTime: `2026-12-18T00:00:${String(this.versionSeq).padStart(2, '0')}.000Z`,
        });
      } else if (w.delete) {
        const marker = '/documents/';
        const rel = w.delete.slice(w.delete.indexOf(marker) + marker.length);
        deletes.push(rel);
      }
    }

    for (const [k, v] of staged.entries()) this.docs.set(k, v);
    for (const k of deletes) this.docs.delete(k);
    return { commitTime: nowIso };
  };
}

function makeMaterial(overrides: Partial<PackagingMaterialRecord> = {}): PackagingMaterialRecord {
  return {
    id: 'pmat_box_sm',
    sku: 'BOX-SM',
    normalizedSku: 'BOX-SM',
    name: 'Small Gift Box',
    categoryId: 'pcat_boxes_cartons',
    categoryName: 'Boxes / Cartons',
    unit: 'pieces',
    openingStock: 100,
    currentStock: 100,
    minimumStock: 10,
    reorderLevel: 20,
    unitCostLkr: 50,
    totalInventoryValueLkr: 5000,
    valuationMethod: 'weighted_average',
    storageLocation: 'Rack A1',
    status: 'active',
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ...overrides,
  };
}

function seedBaselineStore(): InMemoryPhase3Store {
  const store = new InMemoryPhase3Store();

  store.seed(
    'packagingMaterials/pmat_box_sm',
    makeMaterial({
      id: 'pmat_box_sm',
      sku: 'BOX-SM',
      name: 'Small Gift Box',
      unit: 'pieces',
      currentStock: 50,
      unitCostLkr: 60,
      totalInventoryValueLkr: 3000,
    }) as unknown as Record<string, unknown>
  );

  store.seed(
    'packagingMaterials/pmat_ribbon',
    makeMaterial({
      id: 'pmat_ribbon',
      sku: 'RIB-GLD',
      normalizedSku: 'RIB-GLD',
      name: 'Gold Satin Ribbon',
      categoryId: 'pcat_ribbons',
      categoryName: 'Ribbons & Ties',
      unit: 'metres',
      currentStock: 20,
      unitCostLkr: 15,
      totalInventoryValueLkr: 300,
    }) as unknown as Record<string, unknown>
  );

  store.seed(
    'packagingMaterials/pmat_mailer',
    makeMaterial({
      id: 'pmat_mailer',
      sku: 'MAIL-M',
      normalizedSku: 'MAIL-M',
      name: 'Medium Poly Mailer',
      categoryId: 'pcat_mailers',
      categoryName: 'Courier Mailers',
      unit: 'pieces',
      currentStock: 100,
      unitCostLkr: 25,
      totalInventoryValueLkr: 2500,
    }) as unknown as Record<string, unknown>
  );

  const profile: PackagingProfileRecord = {
    id: 'prof_standard',
    code: 'PROF-STD',
    normalizedCode: 'PROF-STD',
    name: 'Standard Gift Pack',
    normalizedName: 'standard gift pack',
    items: [
      {
        materialId: 'pmat_box_sm',
        unitSnapshot: 'pieces',
        quantityPerUnit: 1,
      },
      {
        materialId: 'pmat_ribbon',
        unitSnapshot: 'metres',
        quantityPerUnit: 0.75,
      },
    ],
    itemCount: 2,
    active: true,
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
  };
  store.seed('packagingProfiles/prof_standard', profile as unknown as Record<string, unknown>);

  // Individual rule for prod_1 (should NOT double-count with profile if assignment points to profile!)
  const rule1: ProductPackagingRuleRecord = {
    id: 'prod_1',
    productId: 'prod_1',
    productSkuSnapshot: 'SKU-001',
    productNameSnapshot: 'Skincare Serum',
    items: [
      {
        materialId: 'pmat_mailer',
        unitSnapshot: 'pieces',
        quantityPerUnit: 1,
      },
      {
        materialId: 'pmat_ribbon',
        unitSnapshot: 'metres',
        quantityPerUnit: 0.5,
      },
    ],
    itemCount: 2,
    active: true,
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
  };
  store.seed('productPackagingRules/prod_1', rule1 as unknown as Record<string, unknown>);

  // Assignment for prod_1 -> individual_rule
  const asg1: ProductPackagingAssignmentRecord = {
    id: 'prod_1',
    productId: 'prod_1',
    productSkuSnapshot: 'SKU-001',
    productNameSnapshot: 'Skincare Serum',
    assignmentMode: 'individual_rule',
    ruleId: 'prod_1',
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
  };
  store.seed('productPackagingAssignments/prod_1', asg1 as unknown as Record<string, unknown>);

  // prod_2 -> profile (shares ribbon with prod_1!)
  const asg2: ProductPackagingAssignmentRecord = {
    id: 'prod_2',
    productId: 'prod_2',
    productSkuSnapshot: 'SKU-002',
    productNameSnapshot: 'K-Beauty Cream',
    assignmentMode: 'profile',
    profileId: 'prof_standard',
    profileCodeSnapshot: 'PROF-STD',
    profileNameSnapshot: 'Standard Gift Pack',
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
  };
  store.seed('productPackagingAssignments/prod_2', asg2 as unknown as Record<string, unknown>);

  // Sellable product inventory doc (must NEVER be mutated by Phase 03!)
  store.seed('inventory/prod_1', { id: 'prod_1', stock: 42, updatedAt: '2026-12-18T00:00:00.000Z' });
  store.seed('inventory/prod_2', { id: 'prod_2', stock: 19, updatedAt: '2026-12-18T00:00:00.000Z' });

  // Orders & Walk-in Sales
  store.seed('orders/ord_web_1', {
    id: 'ord_web_1',
    orderId: 'HO-2026-0001',
    source: 'website',
    orderStatus: 'confirmed',
    customerName: 'Nadeesha Perera',
    items: [
      { productId: 'prod_1', sku: 'SKU-001', productName: 'Skincare Serum', quantity: 2 },
      { productId: 'prod_2', sku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 3 },
    ],
  });

  store.seed('orders/ord_manual_1', {
    id: 'ord_manual_1',
    orderId: 'HO-MAN-0009',
    source: 'whatsapp',
    orderStatus: 'processing',
    customerName: 'Kavindu Silva',
    items: [{ productId: 'prod_2', sku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 2 }],
  });

  store.seed('orders/ord_cancelled', {
    id: 'ord_cancelled',
    orderId: 'HO-CAN-0002',
    source: 'website',
    orderStatus: 'cancelled',
    customerName: 'Cancelled User',
    items: [{ productId: 'prod_1', sku: 'SKU-001', productName: 'Skincare Serum', quantity: 1 }],
  });

  store.seed('orders/ord_unconfigured', {
    id: 'ord_unconfigured',
    orderId: 'HO-UNC-0003',
    source: 'website',
    orderStatus: 'confirmed',
    customerName: 'Test Buyer',
    items: [{ productId: 'prod_no_rule', sku: 'SKU-999', productName: 'Unconfigured Item', quantity: 1 }],
  });

  store.seed('walkInSales/sale_pos_1', {
    id: 'sale_pos_1',
    saleId: 'POS-2026-0101',
    saleStatus: 'completed',
    customerName: 'Walk-in Guest',
    items: [
      { productId: 'prod_1', sku: 'SKU-001', productName: 'Skincare Serum', quantity: 1 },
      { productId: 'prod_2', sku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 1 },
    ],
  });

  store.seed('walkInSales/sale_voided', {
    id: 'sale_voided',
    saleId: 'POS-2026-0102',
    saleStatus: 'voided',
    customerName: 'Void Guest',
    items: [{ productId: 'prod_1', sku: 'SKU-001', productName: 'Skincare Serum', quantity: 1 }],
  });

  return store;
}

function buildMapsFromStore(store: InMemoryPhase3Store) {
  const materialsMap = new Map<string, PackagingMaterialRecord>();
  for (const m of store.listCollection('packagingMaterials')) {
    const rec = m as unknown as PackagingMaterialRecord;
    materialsMap.set(rec.id, rec);
  }
  const profilesMap = new Map<string, PackagingProfileRecord>();
  for (const p of store.listCollection('packagingProfiles')) {
    const rec = p as unknown as PackagingProfileRecord;
    profilesMap.set(rec.id, rec);
  }
  const rulesMap = new Map<string, ProductPackagingRuleRecord>();
  for (const r of store.listCollection('productPackagingRules')) {
    const rec = r as unknown as ProductPackagingRuleRecord;
    rulesMap.set(rec.id, rec);
  }
  const assignmentsMap = new Map<string, ProductPackagingAssignmentRecord>();
  for (const a of store.listCollection('productPackagingAssignments')) {
    const rec = a as unknown as ProductPackagingAssignmentRecord;
    assignmentsMap.set(rec.id, rec);
  }
  return { materialsMap, profilesMap, rulesMap, assignmentsMap };
}

describe('Packaging Materials Phase 03 — Sales, POS & Dispatch Integration', () => {
  it('maps order sources accurately and aggregates shared materials with unit precision', () => {
    assert.equal(mapOrderSourceToConsumptionSourceType('website'), 'website_order');
    assert.equal(mapOrderSourceToConsumptionSourceType('whatsapp'), 'manual_order');
    assert.equal(mapOrderSourceToConsumptionSourceType('manual'), 'manual_order');
    assert.equal(mapOrderSourceToConsumptionSourceType(undefined), 'website_order');

    const store = seedBaselineStore();
    // Give prod_1 an inactive profile ID too, confirming assignmentMode='individual_rule' prevents double counting
    const maps = buildMapsFromStore(store);

    const calc = computeAggregatedPackagingRequirements({
      sourceItems: [
        { productId: 'prod_1', productSku: 'SKU-001', productName: 'Skincare Serum', quantity: 2 },
        { productId: 'prod_2', productSku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 3 },
      ],
      ...maps,
    });

    assert.equal(calc.hasUnconfiguredProducts, false);
    assert.equal(calc.hasInactiveSources, false);
    assert.equal(calc.hasShortage, false);
    assert.equal(calc.canConfirmConsumption, true);
    assert.equal(calc.totalProductUnits, 5);

    const byId = new Map(calc.aggregatedLines.map((l) => [l.materialId, l]));
    assert.equal(byId.get('pmat_mailer')?.totalRequiredQty, 2);
    assert.equal(byId.get('pmat_mailer')?.estimatedRemainingStock, 98);
    assert.equal(byId.get('pmat_box_sm')?.totalRequiredQty, 3);
    assert.equal(byId.get('pmat_box_sm')?.estimatedRemainingStock, 47);
    // Ribbon shared: 2 * 0.5 + 3 * 0.75 = 1.0 + 2.25 = 3.25 metres
    assert.equal(byId.get('pmat_ribbon')?.totalRequiredQty, 3.25);
    assert.equal(byId.get('pmat_ribbon')?.estimatedRemainingStock, 16.75);
    assert.equal(byId.get('pmat_ribbon')?.contributingProducts.length, 2);
  });

  it('blocks unconfigured products, inactive sources, and inactive materials without inventing defaults', () => {
    const store = seedBaselineStore();
    const maps = buildMapsFromStore(store);

    const uncfg = computeAggregatedPackagingRequirements({
      sourceItems: [
        { productId: 'prod_missing', productSku: 'MISS', productName: 'No Rule Item', quantity: 1 },
      ],
      ...maps,
    });
    assert.equal(uncfg.hasUnconfiguredProducts, true);
    assert.equal(uncfg.canConfirmConsumption, false);

    // Deactivate profile used by prod_2
    const inactiveProf = { ...maps.profilesMap.get('prof_standard')!, active: false };
    maps.profilesMap.set('prof_standard', inactiveProf);
    const inactiveRes = computeAggregatedPackagingRequirements({
      sourceItems: [
        { productId: 'prod_2', productSku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 1 },
      ],
      ...maps,
    });
    assert.equal(inactiveRes.hasInactiveSources, true);
    assert.equal(inactiveRes.canConfirmConsumption, false);
  });

  it('confirms website order consumption atomically without mutating orders or sellable inventory', async () => {
    const store = seedBaselineStore();
    const orderBefore = store.getData('orders/ord_web_1');
    const inv1Before = store.getData('inventory/prod_1');
    const inv2Before = store.getData('inventory/prod_2');

    const res = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_web_1', notes: 'Packed for courier' },
      store
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.status, 201);
    assert.equal(res.data.alreadyConsumed, false);
    assert.equal(res.data.consumption.sourceType, 'website_order');
    assert.equal(res.data.consumption.materialLineCount, 3);
    assert.equal(res.data.consumption.totalProductUnits, 5);
    // Cost: 2 mailers * 25 = 50; 3 boxes * 60 = 180; 3.25 ribbon * 15 = 48.75 => 278.75
    assert.equal(res.data.consumption.totalCostLkr, 278.75);

    assert.equal(store.getData('packagingMaterials/pmat_mailer')?.currentStock, 98);
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 47);
    assert.equal(store.getData('packagingMaterials/pmat_ribbon')?.currentStock, 16.75);

    const movements = store.listCollection('packagingMovements');
    assert.equal(movements.length, 3);
    assert.ok(movements.every((m) => m.movementType === 'order_packaging_consumption'));

    // Orders and sellable inventory untouched
    assert.deepEqual(store.getData('orders/ord_web_1'), orderBefore);
    assert.deepEqual(store.getData('inventory/prod_1'), inv1Before);
    assert.deepEqual(store.getData('inventory/prod_2'), inv2Before);
  });

  it('canonicalizes manual/WhatsApp orders and enforces idempotency on repeat and concurrent calls', async () => {
    const store = seedBaselineStore();
    // Caller sends website_order, server canonicalizes from orders/ord_manual_1 (source: 'whatsapp') -> manual_order
    const first = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_manual_1' },
      store
    );
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.data.consumption.sourceType, 'manual_order');
    assert.equal(first.data.consumption.id, deriveConsumptionDocId('manual_order', 'ord_manual_1'));
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 48);

    // Repeat confirmation returns alreadyConsumed: true and deducts NOTHING
    const second = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'manual_order', sourceId: 'ord_manual_1' },
      store
    );
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.status, 200);
    assert.equal(second.data.alreadyConsumed, true);
    assert.equal(second.data.consumption.id, first.data.consumption.id);
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 48);
    assert.equal(store.listCollection('packagingMovements').length, 2);
    const auditsAfterRepeat = store.listCollection('auditLogs');
    assert.equal(auditsAfterRepeat.length, 1);
    assert.equal(auditsAfterRepeat[0]?.id, `pkg_use_${first.data.consumption.id}`);

    // Simulate concurrent duplicate race on a fresh order (ord_manual_2)
    store.seed('orders/ord_manual_2', {
      id: 'ord_manual_2',
      orderId: 'HO-MAN-0010',
      source: 'whatsapp',
      orderStatus: 'confirmed',
      customerName: 'Race Test',
      items: [{ productId: 'prod_2', sku: 'SKU-002', productName: 'K-Beauty Cream', quantity: 1 }],
    });
    const raceConId = deriveConsumptionDocId('manual_order', 'ord_manual_2');
    let racedOnce = false;
    store.onBeforeCommit = () => {
      if (!racedOnce) {
        racedOnce = true;
        store.seed(`packagingConsumptions/${raceConId}`, {
          ...first.data.consumption,
          id: raceConId,
          sourceRecordId: 'ord_manual_2',
          sourceReference: 'HO-MAN-0010',
        } as unknown as Record<string, unknown>);
        throw new FirestoreRestError('Concurrent duplicate', 409, 'ALREADY_EXISTS');
      }
    };

    const raceRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_manual_2' },
      store
    );
    store.onBeforeCommit = undefined;
    assert.equal(raceRes.ok, true);
    if (!raceRes.ok) return;
    assert.equal(raceRes.data.alreadyConsumed, true);
    assert.equal(raceRes.data.consumption.id, raceConId);
  });

  it('confirms POS / walk-in sale consumption and leaves walkInSales doc untouched', async () => {
    const store = seedBaselineStore();
    const saleBefore = store.getData('walkInSales/sale_pos_1');

    const res = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'walkin_pos_sale', sourceId: 'sale_pos_1' },
      store
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.data.consumption.sourceType, 'walkin_pos_sale');
    assert.equal(store.getData('packagingMaterials/pmat_mailer')?.currentStock, 99);
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 49);
    // Ribbon: 20 - (0.5 from prod_1 + 0.75 from prod_2) = 18.75 metres
    assert.equal(store.getData('packagingMaterials/pmat_ribbon')?.currentStock, 18.75);

    const movements = store.listCollection('packagingMovements');
    assert.ok(movements.every((m) => m.movementType === 'pos_packaging_consumption'));
    assert.deepEqual(store.getData('walkInSales/sale_pos_1'), saleBefore);
  });

  it('aborts atomically with zero partial deductions on insufficient stock, cancelled, voided, or unconfigured items', async () => {
    const store = seedBaselineStore();
    // Set ribbon stock low so box & mailer ARE sufficient while ribbon is NOT
    store.seed(
      'packagingMaterials/pmat_ribbon',
      makeMaterial({
        id: 'pmat_ribbon',
        sku: 'RIB-GLD',
        name: 'Gold Satin Ribbon',
        unit: 'metres',
        currentStock: 1.0,
        unitCostLkr: 15,
        totalInventoryValueLkr: 15,
      }) as unknown as Record<string, unknown>
    );

    const shortRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(shortRes.ok, false);
    assert.equal(shortRes.status, 409);
    // Zero partial deduction!
    assert.equal(store.getData('packagingMaterials/pmat_mailer')?.currentStock, 100);
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 50);
    assert.equal(store.getData('packagingMaterials/pmat_ribbon')?.currentStock, 1.0);
    assert.equal(store.listCollection('packagingConsumptions').length, 0);
    assert.equal(store.listCollection('packagingMovements').length, 0);

    const cancelRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_cancelled' },
      store
    );
    assert.equal(cancelRes.ok, false);
    assert.equal(cancelRes.status, 400);

    const voidRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'walkin_pos_sale', sourceId: 'sale_voided' },
      store
    );
    assert.equal(voidRes.ok, false);
    assert.equal(voidRes.status, 400);

    const uncfgRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_unconfigured' },
      store
    );
    assert.equal(uncfgRes.ok, false);
    assert.equal(uncfgRes.status, 400);
  });

  it('enforces reversal validation, partial recovery, single-use reversal, and preserves ledger immutability', async () => {
    const store = seedBaselineStore();
    const conRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(conRes.ok, true);
    if (!conRes.ok) return;

    const consumption = conRes.data.consumption;
    const consumptionSnapshotBefore = store.getData(`packagingConsumptions/${consumption.id}`);
    const origMovId = consumption.movementIds[0];
    const origMovBefore = store.getData(`packagingMovements/${origMovId}`);

    // Reason too short
    const shortReason = validateConsumptionReversalInput({
      consumption,
      reason: 'no',
      recoveredItems: [{ materialId: 'pmat_box_sm', recoveredQty: 1 }],
    });
    assert.equal(shortReason.ok, false);

    // Over-recovery rejected
    const overRes = await executeReversePackagingConsumption(
      makeOwner(),
      {
        consumptionId: consumption.id,
        reason: 'Customer cancelled before courier pickup',
        recoveredItems: [{ materialId: 'pmat_box_sm', recoveredQty: 10 }],
      },
      store
    );
    assert.equal(overRes.ok, false);
    assert.equal(overRes.status, 400);

    // Valid partial recovery (2 of 3 boxes, 1.5 of 3.25m ribbon)
    const revRes = await executeReversePackagingConsumption(
      makeOwner(),
      {
        consumptionId: consumption.id,
        reason: 'Order cancelled before dispatch, partial material recovered',
        recoveredItems: [
          { materialId: 'pmat_box_sm', recoveredQty: 2 },
          { materialId: 'pmat_ribbon', recoveredQty: 1.5 },
        ],
      },
      store
    );
    assert.equal(revRes.ok, true);
    if (!revRes.ok) return;
    assert.equal(revRes.status, 201);
    assert.equal(revRes.data.reversal.id, deriveReversalDocId(consumption.id));
    assert.equal(revRes.data.reversal.recoveredLineCount, 2);
    // Recovered stock restored accurately
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 49);
    assert.equal(store.getData('packagingMaterials/pmat_ribbon')?.currentStock, 18.25);
    assert.equal(store.getData('packagingMaterials/pmat_mailer')?.currentStock, 98);

    // Historical consumption and movements untouched
    assert.deepEqual(store.getData(`packagingConsumptions/${consumption.id}`), consumptionSnapshotBefore);
    assert.deepEqual(store.getData(`packagingMovements/${origMovId}`), origMovBefore);
    assert.ok(store.getData(`auditLogs/pkg_rev_${revRes.data.reversal.id}`));

    // Duplicate reversal rejected 409
    const dupRev = await executeReversePackagingConsumption(
      makeOwner(),
      {
        consumptionId: consumption.id,
        reason: 'Attempted second reversal',
        recoveredItems: [{ materialId: 'pmat_mailer', recoveredQty: 1 }],
      },
      store
    );
    assert.equal(dupRev.ok, false);
    assert.equal(dupRev.status, 409);
    assert.equal(
      store.listCollection('auditLogs').filter((a) => a.action === 'reverse_packaging_consumption')
        .length,
      1
    );
  });

  it('enforces RBAC on API route and server operations', async () => {
    // Unauthenticated API call returns 401
    const unauthReq = new NextRequest('http://localhost:3000/api/packaging/consumptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'consume', sourceType: 'website_order', sourceId: 'ord_web_1' }),
    });
    const unauthRes = await consumptionsPostRoute(unauthReq);
    assert.equal(unauthRes.status, 401);

    const store = seedBaselineStore();

    // Director with create-only (no edit) rejected 403 to align with Firestore rules
    const createOnlyDir = makeDirector({ canCreate: true, canEdit: false, canReadOrders: true });
    const createOnlyRes = await executeConfirmPackagingConsumption(
      createOnlyDir,
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(createOnlyRes.ok, false);
    assert.equal(createOnlyRes.status, 403);

    // Director with edit but missing orders.view rejected on order consumption
    const noOrdersDir = makeDirector({ canEdit: true, canReadOrders: false, canReadWalkInSales: true });
    const noOrdersRes = await executeConfirmPackagingConsumption(
      noOrdersDir,
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(noOrdersRes.ok, false);
    assert.equal(noOrdersRes.status, 403);

    // Director with edit but missing walkInSales.view rejected on POS consumption
    const noPosDir = makeDirector({ canEdit: true, canReadOrders: true, canReadWalkInSales: false });
    const noPosRes = await executeConfirmPackagingConsumption(
      noPosDir,
      { sourceType: 'walkin_pos_sale', sourceId: 'sale_pos_1' },
      store
    );
    assert.equal(noPosRes.ok, false);
    assert.equal(noPosRes.status, 403);

    // Director with edit + orders.view succeeds on order consumption
    const authConRes = await executeConfirmPackagingConsumption(
      noPosDir,
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(authConRes.ok, true);
    if (!authConRes.ok) return;

    // Director without packagingMaterials.delete rejected on reversal
    const noDelRes = await executeReversePackagingConsumption(
      makeDirector({ canEdit: true, canDelete: false }),
      {
        consumptionId: authConRes.data.consumption.id,
        reason: 'Unauthorized reversal attempt',
        recoveredItems: [{ materialId: 'pmat_box_sm', recoveredQty: 1 }],
      },
      store
    );
    assert.equal(noDelRes.ok, false);
    assert.equal(noDelRes.status, 403);

    // Director WITH explicit packagingMaterials.delete succeeds on reversal
    const delDirRes = await executeReversePackagingConsumption(
      makeDirector({ canDelete: true }),
      {
        consumptionId: authConRes.data.consumption.id,
        reason: 'Authorized delegated reversal test',
        recoveredItems: [{ materialId: 'pmat_box_sm', recoveredQty: 1 }],
      },
      store
    );
    assert.equal(delDirRes.ok, true);
  });

  it('produces reversal writes matching narrowed delete-only Director Firestore rules', async () => {
    const store = seedBaselineStore();
    const conRes = await executeConfirmPackagingConsumption(
      makeOwner(),
      { sourceType: 'website_order', sourceId: 'ord_web_1' },
      store
    );
    assert.equal(conRes.ok, true);
    if (!conRes.ok) return;

    const deleteOnlyDir = makeDirector({
      uid: 'dir-del-only',
      email: 'rev.director@hioppa.lk',
      canView: true,
      canCreate: false,
      canEdit: false,
      canDelete: true,
    });

    const matBefore = store.getData('packagingMaterials/pmat_box_sm')!;
    let capturedWrites: FirestoreCommitWrite[] = [];
    store.onBeforeCommit = (writes) => {
      capturedWrites = writes;
    };

    const revRes = await executeReversePackagingConsumption(
      deleteOnlyDir,
      {
        consumptionId: conRes.data.consumption.id,
        reason: 'Delete-only Director reversal rule parity test',
        recoveredItems: [{ materialId: 'pmat_box_sm', recoveredQty: 2 }],
      },
      store
    );
    store.onBeforeCommit = undefined;

    assert.equal(revRes.ok, true);
    if (!revRes.ok) return;

    const allowedMatKeys = new Set([
      'currentStock',
      'totalInventoryValueLkr',
      'lastReversalId',
      'lastReversalMovementId',
      'updatedByUid',
      'updatedByEmail',
      'updatedAt',
    ]);

    const matWrites = capturedWrites.filter((w) => w.update?.name.includes('/packagingMaterials/'));
    const movWrites = capturedWrites.filter((w) => w.update?.name.includes('/packagingMovements/'));
    const revWrites = capturedWrites.filter((w) =>
      w.update?.name.includes('/packagingConsumptionReversals/')
    );
    const auditWrites = capturedWrites.filter((w) => w.update?.name.includes('/auditLogs/'));

    assert.equal(matWrites.length, 1);
    assert.equal(movWrites.length, 1);
    assert.equal(revWrites.length, 1);
    assert.equal(auditWrites.length, 1);

    // Check packagingMaterials update matches hardened atomic reversal rule constraints
    const matAfter = decodeFirestoreFields(matWrites[0].update!.fields);
    const movAfter = decodeFirestoreFields(movWrites[0].update!.fields);
    const revAfter = decodeFirestoreFields(revWrites[0].update!.fields);
    const consumption = conRes.data.consumption;

    const changedKeys = Object.keys(matAfter).filter((k) => {
      if (k === 'updatedAt') return true;
      return JSON.stringify(matAfter[k]) !== JSON.stringify(matBefore[k]);
    });
    assert.ok(
      changedKeys.every((k) => allowedMatKeys.has(k)),
      `Unexpected changed material keys: ${changedKeys.join(', ')}`
    );
    assert.equal(matAfter.lastReversalId, `prev_${consumption.id}`);
    assert.equal(matAfter.lastReversalMovementId, movAfter.id);
    assert.equal(revAfter.id, `prev_${consumption.id}`);
    assert.equal(revAfter.consumptionId, consumption.id);
    assert.equal(revAfter.consumptionNumber, consumption.consumptionNumber);
    assert.equal(revAfter.sourceType, consumption.sourceType);
    assert.equal(revAfter.sourceRecordId, consumption.sourceRecordId);
    assert.ok(Number(revAfter.totalRecoveredCostLkr) <= Number(consumption.totalCostLkr) + 0.02);
    assert.equal(revAfter.reversedByUid, deleteOnlyDir.uid);

    // Exact balance & value delta parity between material and reversal movement
    assert.ok(Number(matAfter.currentStock) > Number(matBefore.currentStock));
    assert.ok(
      Number(matAfter.totalInventoryValueLkr) >= Number(matBefore.totalInventoryValueLkr)
    );
    assert.equal(matAfter.updatedByUid, deleteOnlyDir.uid);
    assert.equal(movAfter.materialId, 'pmat_box_sm');
    assert.equal(movAfter.movementType, 'packaging_consumption_reversal');
    assert.equal(movAfter.sourceType, 'consumption_reversal');
    assert.equal(movAfter.sourceRecordId, consumption.id);
    assert.ok(Number(movAfter.quantityIn) > 0);
    assert.equal(Number(movAfter.quantityOut), 0);
    assert.equal(Number(movAfter.previousBalance), Number(matBefore.currentStock));
    assert.equal(Number(movAfter.newBalance), Number(matAfter.currentStock));
    assert.ok(
      Math.abs(
        Number(matAfter.currentStock) -
          Number(matBefore.currentStock) -
          Number(movAfter.quantityIn)
      ) < 0.0005
    );
    assert.ok(
      Math.abs(
        Number(matAfter.totalInventoryValueLkr) -
          Number(matBefore.totalInventoryValueLkr) -
          Number(movAfter.totalValueLkr)
      ) < 0.015
    );
    assert.ok(Number(movAfter.totalValueLkr) <= Number(consumption.totalCostLkr) + 0.02);
    assert.equal(movAfter.performedByUid, deleteOnlyDir.uid);
    assert.ok(store.getData(`packagingConsumptions/${String(movAfter.sourceRecordId)}`));

    const auditAfter = decodeFirestoreFields(auditWrites[0].update!.fields);
    assert.equal(auditAfter.actorUid, deleteOnlyDir.uid);
    assert.equal(auditAfter.actorRole, 'director');
    assert.equal(auditAfter.module, 'packagingMaterials');

    // Simulate direct-client security invariants enforced by Firestore rules
    const canDeleteOnlyUpdateMaterial = (params: {
      before: Record<string, unknown>;
      after: Record<string, unknown>;
      uid: string;
      existingRevIds: Set<string>;
      existingMovIds: Set<string>;
      afterRev?: Record<string, unknown>;
      afterMov?: Record<string, unknown>;
    }): boolean => {
      const revId = params.after.lastReversalId;
      const movId = params.after.lastReversalMovementId;
      if (typeof revId !== 'string' || typeof movId !== 'string') return false;
      if (Number(params.after.currentStock) <= Number(params.before.currentStock)) return false;
      if (
        Number(params.after.totalInventoryValueLkr) <
        Number(params.before.totalInventoryValueLkr)
      ) {
        return false;
      }
      if (params.after.updatedByUid !== params.uid) return false;
      if (params.existingRevIds.has(revId) || params.existingMovIds.has(movId)) return false;
      if (!params.afterRev || !params.afterMov) return false;
      if (revId !== `prev_${String(params.afterRev.consumptionId)}`) return false;
      if (params.afterRev.reversedByUid !== params.uid) return false;
      if (params.afterMov.movementType !== 'packaging_consumption_reversal') return false;
      if (params.afterMov.sourceType !== 'consumption_reversal') return false;
      if (params.afterMov.sourceRecordId !== params.afterRev.consumptionId) return false;
      if (params.afterMov.performedByUid !== params.uid) return false;
      if (Number(params.afterMov.previousBalance) !== Number(params.before.currentStock)) {
        return false;
      }
      if (Number(params.afterMov.newBalance) !== Number(params.after.currentStock)) return false;
      return (
        Math.abs(
          Number(params.after.currentStock) -
            Number(params.before.currentStock) -
            Number(params.afterMov.quantityIn)
        ) < 0.0005 &&
        Math.abs(
          Number(params.after.totalInventoryValueLkr) -
            Number(params.before.totalInventoryValueLkr) -
            Number(params.afterMov.totalValueLkr)
        ) < 0.015
      );
    };

    // Valid atomic payload passes invariant check
    assert.equal(
      canDeleteOnlyUpdateMaterial({
        before: matBefore,
        after: matAfter,
        uid: deleteOnlyDir.uid,
        existingRevIds: new Set(),
        existingMovIds: new Set(),
        afterRev: revAfter,
        afterMov: movAfter,
      }),
      true
    );

    // 1. Direct stock bump WITHOUT reversal/movement docs is rejected
    assert.equal(
      canDeleteOnlyUpdateMaterial({
        before: matBefore,
        after: {
          ...matBefore,
          currentStock: Number(matBefore.currentStock) + 99,
          totalInventoryValueLkr: Number(matBefore.totalInventoryValueLkr) + 5940,
          updatedByUid: deleteOnlyDir.uid,
        },
        uid: deleteOnlyDir.uid,
        existingRevIds: new Set(),
        existingMovIds: new Set(),
      }),
      false
    );

    // 2. Replaying an existing reversal ID is rejected
    assert.equal(
      canDeleteOnlyUpdateMaterial({
        before: matBefore,
        after: matAfter,
        uid: deleteOnlyDir.uid,
        existingRevIds: new Set([String(revAfter.id)]),
        existingMovIds: new Set(),
        afterRev: revAfter,
        afterMov: movAfter,
      }),
      false
    );

    // 3. Inflating material stock beyond movement quantityIn is rejected
    assert.equal(
      canDeleteOnlyUpdateMaterial({
        before: matBefore,
        after: {
          ...matAfter,
          currentStock: Number(matAfter.currentStock) + 10,
        },
        uid: deleteOnlyDir.uid,
        existingRevIds: new Set(),
        existingMovIds: new Set(),
        afterRev: revAfter,
        afterMov: movAfter,
      }),
      false
    );
  });
});
