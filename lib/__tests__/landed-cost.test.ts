import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allocateCentsByWeights,
  calculateLandedCostSnapshot,
  convertToLkr,
  sanitizeDocumentRefs,
} from '../landed-cost-engine';
import {
  buildLandedCostReport,
  serializeReportToSafeCsv,
} from '../landed-cost-export';
import {
  executeCancelShipment,
  executeCreateCostCategory,
  executeCreateShipment,
  executeFinalizeShipment,
  executeUpdateShipment,
  LandedCostRestStore,
  listLandedCostData,
  logLandedCostExport,
  VerifiedLandedCostActor,
} from '../landed-cost-server';
import { decodeFirestoreFields, FirestoreCommitWrite } from '../firestore-rest';
import { createDefaultDirectorPermissions } from '../rbac';
import { DirectorPermissions } from '../types';

function createInMemoryStore(seed: Record<string, Record<string, unknown>> = {}) {
  const docs = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(seed)) docs.set(k, { ...v });

  let txSeq = 0;
  const extractRelPath = (resourceName: string): string => {
    const marker = '/documents/';
    const idx = resourceName.indexOf(marker);
    return idx >= 0 ? resourceName.slice(idx + marker.length) : resourceName;
  };

  const store: LandedCostRestStore = {
    async beginTransaction() {
      txSeq += 1;
      return `tx_${txSeq}`;
    },
    async rollbackTransaction() {
      // no-op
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
          if (w.currentDocument?.exists === false && docs.has(path)) {
            throw new Error(`Precondition failed: ${path} already exists`);
          }
          if (w.currentDocument?.exists === true && !docs.has(path)) {
            throw new Error(`Precondition failed: ${path} missing`);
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
        }
      }
      return { commitTime: nowIso };
    },
    async runQuery(_token, structuredQuery) {
      const from = (structuredQuery.from as Array<{ collectionId: string }> | undefined)?.[0];
      const collectionId = from?.collectionId || '';
      const prefix = `${collectionId}/`;
      const limit = Number(structuredQuery.limit || 200);
      const out: Array<{ id: string; data: Record<string, unknown>; path: string }> = [];
      for (const [path, data] of docs.entries()) {
        if (!path.startsWith(prefix)) continue;
        const id = path.slice(prefix.length);
        if (id.includes('/')) continue;
        out.push({ id, data: { ...data }, path });
        if (out.length >= limit) break;
      }
      return out;
    },
  };

  const getAudits = () =>
    Array.from(docs.entries())
      .filter(([k]) => k.startsWith('auditLogs/'))
      .map(([, v]) => v);

  return { docs, store, getAudits };
}

function makeOwner(): VerifiedLandedCostActor {
  return {
    uid: 'ZQEOjsH02zPEHpF8YHozBbz0QlJ3',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'owner-token',
    permissions: null,
  };
}

function makeDirector(overrides: Partial<DirectorPermissions> = {}): VerifiedLandedCostActor {
  return {
    uid: 'director-uid-lc',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'director-token',
    permissions: { ...createDefaultDirectorPermissions(), ...overrides },
  };
}

describe('Landed Cost & Shipment Cost Calculator', () => {
  it('1. Converts foreign currency to LKR accurately and passes LKR at 1:1', () => {
    assert.equal(convertToLkr(1000, 'USD', 302.5), 302500);
    assert.equal(convertToLkr(500000, 'KRW', 0.22), 110000);
    assert.equal(convertToLkr(45000, 'LKR', 999), 45000);
    assert.throws(() => convertToLkr(100, 'USD', 0));
    assert.throws(() => convertToLkr(-5, 'USD', 300));
  });

  it('2. Largest Remainder cent allocation sums exactly with zero rounding drift', () => {
    const split3 = allocateCentsByWeights(10000, [1, 1, 1]);
    assert.equal(split3.allocatedCents.reduce((a, b) => a + b, 0), 10000);
    assert.deepEqual(split3.allocatedCents, [3334, 3333, 3333]);
    assert.equal(split3.roundingAdjustmentCents, 1);

    const split7 = allocateCentsByWeights(100, [1, 1, 1, 1, 1, 1, 1]);
    assert.equal(split7.allocatedCents.reduce((a, b) => a + b, 0), 100);
    assert.equal(split7.allocatedCents.filter((c) => c === 15).length, 2);
    assert.equal(split7.allocatedCents.filter((c) => c === 14).length, 5);
  });

  it('3. Calculates all four allocation methods and exact per-unit landed costs', () => {
    const res = calculateLandedCostSnapshot({
      currency: 'USD',
      exchangeRateToLkr: 300,
      items: [
        {
          lineId: 'l1',
          productId: 'prod_a',
          productName: 'Serum A',
          sku: 'SER-A',
          quantity: 10,
          unitPriceForeign: 10, // 30,000 LKR
          unitWeightKg: 0.5, // total 5 kg
          unitVolumeCbm: 0.002, // total 0.02 CBM
        },
        {
          lineId: 'l2',
          productId: 'prod_b',
          productName: 'Cream B',
          sku: 'CRM-B',
          quantity: 30,
          unitPriceForeign: 5, // 45,000 LKR
          unitWeightKg: 0.5, // total 15 kg
          unitVolumeCbm: 0.001, // total 0.03 CBM
        },
      ],
      expenses: [
        {
          expenseId: 'e_qty',
          group: 'local',
          categoryId: 'loc_warehouse',
          categoryLabel: 'Warehouse Handling',
          description: 'Unloading',
          currency: 'LKR',
          exchangeRateToLkr: 1,
          amountForeign: 4000, // 10/40 = 1000, 30/40 = 3000
          allocationMethod: 'quantity',
        },
        {
          expenseId: 'e_val',
          group: 'import',
          categoryId: 'imp_customs_duty',
          categoryLabel: 'Customs Duty',
          description: 'CusDec #1',
          currency: 'LKR',
          exchangeRateToLkr: 1,
          amountForeign: 15000, // 30/75 = 6000, 45/75 = 9000
          allocationMethod: 'value',
        },
        {
          expenseId: 'e_wt',
          group: 'international',
          categoryId: 'intl_freight',
          categoryLabel: 'Air Freight',
          description: 'AWB',
          currency: 'USD',
          exchangeRateToLkr: 300,
          amountForeign: 100, // 30,000 LKR; 5/20 = 7500, 15/20 = 22500
          allocationMethod: 'weight',
        },
        {
          expenseId: 'e_vol',
          group: 'custom',
          categoryId: 'cust_cold',
          categoryLabel: 'Cold Storage',
          description: 'Reefer fee',
          currency: 'LKR',
          exchangeRateToLkr: 1,
          amountForeign: 5000, // 0.02/0.05 = 2000, 0.03/0.05 = 3000
          allocationMethod: 'volume',
        },
      ],
      calculatedAt: '2026-12-20T09:00:00Z',
    });

    const snap = res.snapshot;
    assert.equal(snap.totalProductPurchaseLkr, 75000);
    assert.equal(snap.totalInternationalLkr, 30000);
    assert.equal(snap.totalImportLkr, 15000);
    assert.equal(snap.totalLocalLkr, 4000);
    assert.equal(snap.totalCustomLkr, 5000);
    assert.equal(snap.totalShipmentExpensesLkr, 54000);
    assert.equal(snap.totalLandedCostLkr, 129000);

    const a = snap.productBreakdowns.find((p) => p.lineId === 'l1')!;
    const b = snap.productBreakdowns.find((p) => p.lineId === 'l2')!;
    assert.equal(a.allocatedLocalLkr, 1000);
    assert.equal(a.allocatedImportLkr, 6000);
    assert.equal(a.allocatedInternationalLkr, 7500);
    assert.equal(a.allocatedCustomLkr, 2000);
    assert.equal(a.totalLandedCostLkr, 46500);
    assert.equal(a.landedCostPerUnitLkr, 4650);

    assert.equal(b.allocatedLocalLkr, 3000);
    assert.equal(b.allocatedImportLkr, 9000);
    assert.equal(b.allocatedInternationalLkr, 22500);
    assert.equal(b.allocatedCustomLkr, 3000);
    assert.equal(b.totalLandedCostLkr, 82500);
    assert.equal(b.landedCostPerUnitLkr, 2750);

    assert.equal(a.totalLandedCostLkr + b.totalLandedCostLkr, snap.totalLandedCostLkr);
  });

  it('4. Rejects zero quantities, negative prices, missing weight/volume, duplicate products, and unsafe URLs', () => {
    const baseItem = {
      lineId: 'l1',
      productId: 'p1',
      productName: 'Mask',
      sku: 'MSK-1',
      quantity: 10,
      unitPriceForeign: 2,
    };

    assert.throws(() =>
      calculateLandedCostSnapshot({
        currency: 'USD',
        exchangeRateToLkr: 300,
        items: [{ ...baseItem, quantity: 0 }],
        expenses: [],
      })
    );

    assert.throws(() =>
      calculateLandedCostSnapshot({
        currency: 'USD',
        exchangeRateToLkr: 300,
        items: [{ ...baseItem, unitPriceForeign: -1 }],
        expenses: [],
      })
    );

    assert.throws(() =>
      calculateLandedCostSnapshot({
        currency: 'USD',
        exchangeRateToLkr: 300,
        items: [baseItem],
        expenses: [
          {
            expenseId: 'e1',
            group: 'international',
            categoryId: 'intl_freight',
            categoryLabel: 'Freight',
            description: 'Missing weight',
            currency: 'LKR',
            exchangeRateToLkr: 1,
            amountForeign: 1000,
            allocationMethod: 'weight',
          },
        ],
      })
    );

    assert.throws(() =>
      calculateLandedCostSnapshot({
        currency: 'USD',
        exchangeRateToLkr: 300,
        items: [baseItem],
        expenses: [
          {
            expenseId: 'e2',
            group: 'import',
            categoryId: 'imp_port_terminal',
            categoryLabel: 'Port',
            description: 'Missing volume',
            currency: 'LKR',
            exchangeRateToLkr: 1,
            amountForeign: 1000,
            allocationMethod: 'volume',
          },
        ],
      })
    );

    assert.throws(() =>
      calculateLandedCostSnapshot({
        currency: 'USD',
        exchangeRateToLkr: 300,
        items: [baseItem, { ...baseItem, lineId: 'l2' }],
        expenses: [],
      })
    );

    assert.throws(() =>
      sanitizeDocumentRefs([{ id: 'd1', label: 'Bad', url: 'javascript:alert(1)' }])
    );
    assert.throws(() =>
      sanitizeDocumentRefs([{ id: 'd2', label: 'Bad', url: 'data:text/html,<script/>' }])
    );
    assert.equal(
      sanitizeDocumentRefs([{ id: 'd3', label: 'BL', url: 'https://example.com/bl.pdf' }]).length,
      1
    );
  });

  it('5. Enforces Owner/Director RBAC strictly on all operations', async () => {
    const { store, getAudits } = createInMemoryStore();
    const noPermDirector = makeDirector();

    const listDenied = await listLandedCostData(noPermDirector, store);
    assert.equal(listDenied.ok, false);
    if (!listDenied.ok) assert.equal(listDenied.status, 403);

    const createDenied = await executeCreateShipment(
      noPermDirector,
      {
        shipmentReference: 'SHP-DENY-1',
        supplierId: 'sup_1',
        supplierName: 'Korea Co',
        originCountry: 'South Korea',
        shippingMethod: 'sea_freight',
        currency: 'USD',
        exchangeRateToLkr: 300,
        shipmentDate: '2026-12-20',
        items: [{ lineId: 'l1', productId: 'p1', productName: 'Item', sku: 'I1', quantity: 5, unitPriceForeign: 10 }],
        expenses: [],
      },
      store
    );
    assert.equal(createDenied.ok, false);
    if (!createDenied.ok) assert.equal(createDenied.status, 403);

    const catDenied = await executeCreateCostCategory(
      noPermDirector,
      { group: 'custom', label: 'Cold Fee', defaultAllocationMethod: 'value' },
      store
    );
    assert.equal(catDenied.ok, false);
    if (!catDenied.ok) assert.equal(catDenied.status, 403);

    const exportDenied = await logLandedCostExport(
      noPermDirector,
      { reportType: 'shipment_summary', format: 'csv' },
      store
    );
    assert.equal(exportDenied.ok, false);
    if (!exportDenied.ok) assert.equal(exportDenied.status, 403);

    assert.equal(getAudits().length, 0);
  });

  it('6. Prevents duplicate shipment references, handles idempotent requestKey, and locks finalized snapshots', async () => {
    const { store, getAudits } = createInMemoryStore();
    const owner = makeOwner();

    const payload = {
      requestKey: 'req_unique_123',
      shipmentReference: 'SHP-KR-2026-001',
      supplierId: 'sup_1',
      supplierName: 'Seoul Beauty Export',
      originCountry: 'South Korea',
      shippingMethod: 'air_freight',
      currency: 'KRW',
      exchangeRateToLkr: 0.22,
      shipmentDate: '2026-12-15',
      items: [
        { lineId: 'l1', productId: 'p1', productName: 'Toner', sku: 'TNR-1', quantity: 100, unitPriceForeign: 5000 },
      ],
      expenses: [
        {
          expenseId: 'e1',
          group: 'international',
          categoryId: 'intl_freight',
          categoryLabel: 'Air Freight',
          description: 'DHL',
          currency: 'LKR',
          exchangeRateToLkr: 1,
          amountForeign: 20000,
          allocationMethod: 'quantity',
        },
      ],
    };

    const created = await executeCreateShipment(owner, payload, store);
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.shipment.calculationSnapshot.totalLandedCostLkr, 130000);
    assert.equal(created.shipment.revision, 1);

    // Same requestKey returns idempotent duplicate without creating a second doc
    const idemp = await executeCreateShipment(owner, payload, store);
    assert.equal(idemp.ok, true);
    if (idemp.ok) assert.equal(idemp.duplicate, true);

    // Different requestKey with same shipmentReference (case-insensitive) rejected 409
    const dupRef = await executeCreateShipment(
      owner,
      { ...payload, requestKey: 'req_other', shipmentReference: 'shp-kr-2026-001' },
      store
    );
    assert.equal(dupRef.ok, false);
    if (!dupRef.ok) {
      assert.equal(dupRef.status, 409);
      assert.equal(dupRef.code, 'DUPLICATE_REFERENCE');
    }

    // Stale expectedRevision rejected
    const stale = await executeUpdateShipment(
      owner,
      { ...payload, shipmentId: created.shipment.id, expectedRevision: 99 },
      store
    );
    assert.equal(stale.ok, false);
    if (!stale.ok) assert.equal(stale.code, 'REVISION_CONFLICT');

    // Director with edit (no approve) cannot finalize
    const editOnlyDir = makeDirector({
      landedCosts: { view: true, create: true, edit: true, delete: false, approve: false, export: false },
    });
    const finDenied = await executeFinalizeShipment(
      editOnlyDir,
      { shipmentId: created.shipment.id, expectedRevision: 1 },
      store
    );
    assert.equal(finDenied.ok, false);
    if (!finDenied.ok) assert.equal(finDenied.status, 403);

    // Owner finalizes and locks historical snapshot
    const finalized = await executeFinalizeShipment(
      owner,
      { shipmentId: created.shipment.id, expectedRevision: 1 },
      store
    );
    assert.equal(finalized.ok, true);
    if (!finalized.ok) return;
    assert.equal(finalized.shipment.status, 'finalized');
    assert.equal(finalized.shipment.revision, 2);

    // Editing or cancelling finalized shipment is rejected
    const editLocked = await executeUpdateShipment(
      owner,
      { ...payload, shipmentId: created.shipment.id, expectedRevision: 2, exchangeRateToLkr: 0.3 },
      store
    );
    assert.equal(editLocked.ok, false);
    if (!editLocked.ok) assert.equal(editLocked.code, 'SHIPMENT_LOCKED');

    const cancelLocked = await executeCancelShipment(
      owner,
      { shipmentId: created.shipment.id, reason: 'Trying to cancel finalized' },
      store
    );
    assert.equal(cancelLocked.ok, false);
    if (!cancelLocked.ok) assert.equal(cancelLocked.status, 409);

    assert.equal(getAudits().length, 2);
  });

  it('7. Neutralizes CSV formulas in exported Landed Cost reports', async () => {
    const { store } = createInMemoryStore();
    const owner = makeOwner();
    const res = await executeCreateShipment(
      owner,
      {
        shipmentReference: '=CMD|calc',
        supplierId: 'sup_1',
        supplierName: '+MALICIOUS',
        originCountry: '@Korea',
        shippingMethod: 'sea_freight',
        currency: 'USD',
        exchangeRateToLkr: 300,
        shipmentDate: '2026-12-20',
        items: [
          {
            lineId: 'l1',
            productId: 'p1',
            productName: '-Injected Product',
            sku: 'SKU-1',
            quantity: 2,
            unitPriceForeign: 10,
          },
        ],
        expenses: [],
      },
      store
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;

    const report = buildLandedCostReport('product_landed_cost', [res.shipment], res.shipment);
    const csv = serializeReportToSafeCsv(report);
    assert.equal(csv.includes("'=CMD|calc"), true);
    assert.equal(csv.includes("'-Injected Product"), true);
  });
});
