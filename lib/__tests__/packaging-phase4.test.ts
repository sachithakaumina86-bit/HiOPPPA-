import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPackagingReports,
  computePackagingReconciliation,
  computeSmartPackagingAlerts,
  computeSuggestedReorderQty,
  DEFAULT_PACKAGING_REPORT_FILTERS,
  formatPackagingReportTableSpec,
  resolvePackagingDatePreset,
} from '@/lib/packaging-phase4-reports';
import { computePackagingDashboardMetrics } from '@/lib/packaging-validation';
import {
  createDefaultDirectorPermissions,
  createFullOwnerPermissions,
  hasModulePermission,
} from '@/lib/rbac';
import {
  DirectorProfile,
  OrderRecord,
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  WalkInSaleRecord,
} from '@/lib/types';

function makeCategories(): PackagingCategoryRecord[] {
  return [
    {
      id: 'pcat_boxes',
      name: 'Boxes / Cartons',
      slug: 'boxes-cartons',
      description: 'Boxes',
      active: true,
      isDefault: true,
      displayOrder: 1,
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'pcat_ribbon',
      name: 'Wrapping Materials',
      slug: 'wrapping-materials',
      description: 'Ribbons',
      active: true,
      isDefault: true,
      displayOrder: 2,
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
}

function makeMaterials(): PackagingMaterialRecord[] {
  return [
    {
      id: 'pmat_box',
      sku: 'BOX-M',
      normalizedSku: 'BOX-M',
      name: 'Medium Gift Box',
      categoryId: 'pcat_boxes',
      categoryName: 'Boxes / Cartons',
      unit: 'pieces',
      openingStock: 50,
      currentStock: 47,
      minimumStock: 10,
      reorderLevel: 20,
      targetMaxStock: 100,
      unitCostLkr: 50,
      totalInventoryValueLkr: 2350,
      valuationMethod: 'weighted_average',
      storageLocation: 'Rack A1',
      status: 'active',
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
    {
      id: 'pmat_low',
      sku: 'RIB-GLD',
      normalizedSku: 'RIB-GLD',
      name: 'Gold Ribbon',
      categoryId: 'pcat_ribbon',
      categoryName: 'Wrapping Materials',
      unit: 'metres',
      openingStock: 10,
      currentStock: 4.5,
      minimumStock: 5,
      reorderLevel: 12,
      unitCostLkr: 20,
      totalInventoryValueLkr: 90,
      valuationMethod: 'weighted_average',
      storageLocation: 'Rack B1',
      status: 'active',
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
    {
      id: 'pmat_zero',
      sku: 'TAG-TY',
      normalizedSku: 'TAG-TY',
      name: 'Thank You Card',
      categoryId: 'pcat_boxes',
      categoryName: 'Boxes / Cartons',
      unit: 'pieces',
      openingStock: 0,
      currentStock: 0,
      minimumStock: 10,
      reorderLevel: 25,
      unitCostLkr: 10,
      totalInventoryValueLkr: 0,
      valuationMethod: 'weighted_average',
      storageLocation: 'Rack C1',
      status: 'active',
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
  ];
}

function makeMovements(): PackagingMovementRecord[] {
  return [
    {
      id: 'm1',
      movementNumber: 'PMV-001',
      materialId: 'pmat_box',
      materialSkuSnapshot: 'BOX-M',
      materialNameSnapshot: 'Medium Gift Box',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes',
      movementType: 'opening_stock',
      quantityIn: 40,
      quantityOut: 0,
      previousBalance: 0,
      newBalance: 40,
      unitCostLkr: 50,
      totalValueLkr: 2000,
      sourceType: 'material_opening',
      sourceRecordId: 'pmat_box',
      transactionDate: '2026-12-05',
      reason: 'Opening stock',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-05T09:00:00.000Z',
    },
    {
      id: 'm2',
      movementNumber: 'PMV-002',
      materialId: 'pmat_box',
      materialSkuSnapshot: 'BOX-M',
      materialNameSnapshot: 'Medium Gift Box',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes',
      movementType: 'stock_receive',
      quantityIn: 12,
      quantityOut: 0,
      previousBalance: 40,
      newBalance: 52,
      unitCostLkr: 50,
      totalValueLkr: 600,
      referenceNumber: 'GRN-2026-11',
      sourceType: 'stock_receiving',
      sourceRecordId: 'rcv_1',
      supplierName: 'Lanka Pack Co',
      transactionDate: '2026-12-10',
      reason: 'Supplier delivery',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'm3',
      movementNumber: 'PMV-003',
      materialId: 'pmat_box',
      materialSkuSnapshot: 'BOX-M',
      materialNameSnapshot: 'Medium Gift Box',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes',
      movementType: 'damaged_material',
      quantityIn: 0,
      quantityOut: 2,
      previousBalance: 52,
      newBalance: 50,
      unitCostLkr: 50,
      totalValueLkr: 100,
      referenceNumber: 'DMG-01',
      sourceType: 'stock_adjustment',
      sourceRecordId: 'adj_1',
      transactionDate: '2026-12-12',
      reason: 'Water damaged box',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-12T11:00:00.000Z',
    },
    {
      id: 'm4',
      movementNumber: 'PMV-004',
      materialId: 'pmat_box',
      materialSkuSnapshot: 'BOX-M',
      materialNameSnapshot: 'Medium Gift Box',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes',
      movementType: 'order_packaging_consumption',
      quantityIn: 0,
      quantityOut: 4,
      previousBalance: 50,
      newBalance: 46,
      unitCostLkr: 50,
      totalValueLkr: 200,
      referenceNumber: 'HO-2026-100',
      sourceType: 'website_order',
      sourceRecordId: 'pcon_1',
      transactionDate: '2026-12-15',
      reason: 'Order packaging confirmed',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-15T12:00:00.000Z',
    },
    {
      id: 'm5',
      movementNumber: 'PMV-005',
      materialId: 'pmat_box',
      materialSkuSnapshot: 'BOX-M',
      materialNameSnapshot: 'Medium Gift Box',
      unitSnapshot: 'pieces',
      categoryIdSnapshot: 'pcat_boxes',
      movementType: 'packaging_consumption_reversal',
      quantityIn: 1,
      quantityOut: 0,
      previousBalance: 46,
      newBalance: 47,
      unitCostLkr: 50,
      totalValueLkr: 50,
      referenceNumber: 'HO-2026-100',
      sourceType: 'consumption_reversal',
      sourceRecordId: 'pcon_1',
      transactionDate: '2026-12-16',
      reason: 'Partial box recovery',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-16T13:00:00.000Z',
    },
    // Intentional mismatch on pmat_low (currentStock 4.5, ledger net = 10 - 2 = 8)
    {
      id: 'm6',
      movementNumber: 'PMV-006',
      materialId: 'pmat_low',
      materialSkuSnapshot: 'RIB-GLD',
      materialNameSnapshot: 'Gold Ribbon',
      unitSnapshot: 'metres',
      categoryIdSnapshot: 'pcat_ribbon',
      movementType: 'opening_stock',
      quantityIn: 10,
      quantityOut: 0,
      previousBalance: 0,
      newBalance: 10,
      unitCostLkr: 20,
      totalValueLkr: 200,
      sourceType: 'material_opening',
      sourceRecordId: 'pmat_low',
      transactionDate: '2026-12-05',
      reason: 'Opening stock',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-05T09:00:00.000Z',
    },
    {
      id: 'm7',
      movementNumber: 'PMV-007',
      materialId: 'pmat_low',
      materialSkuSnapshot: 'RIB-GLD',
      materialNameSnapshot: 'Gold Ribbon',
      unitSnapshot: 'metres',
      categoryIdSnapshot: 'pcat_ribbon',
      movementType: 'pos_packaging_consumption',
      quantityIn: 0,
      quantityOut: 2,
      previousBalance: 10,
      newBalance: 8,
      unitCostLkr: 20,
      totalValueLkr: 40,
      referenceNumber: 'POS-01',
      sourceType: 'walkin_pos_sale',
      sourceRecordId: 'pcon_2',
      transactionDate: '2026-12-17',
      reason: 'POS packaging confirmed',
      performedByUid: 'owner',
      performedByEmail: 'hioppa.lk@gmail.com',
      performedByRole: 'owner',
      createdAt: '2026-12-17T12:00:00.000Z',
    },
  ];
}

function makeConsumptionsAndReversals(): {
  consumptions: PackagingConsumptionRecord[];
  reversals: PackagingConsumptionReversalRecord[];
} {
  const consumptions: PackagingConsumptionRecord[] = [
    {
      id: 'pcon_1',
      consumptionNumber: 'PKG-USE-1',
      sourceType: 'website_order',
      sourceRecordId: 'ord_1',
      sourceReference: 'HO-2026-100',
      sourceStatusSnapshot: 'confirmed',
      customerNameSnapshot: 'Nadeesha',
      sourceItems: [],
      consumedMaterials: [
        {
          materialId: 'pmat_box',
          materialSkuSnapshot: 'BOX-M',
          materialNameSnapshot: 'Medium Gift Box',
          categoryNameSnapshot: 'Boxes / Cartons',
          unitSnapshot: 'pieces',
          quantityConsumed: 4,
          previousBalance: 50,
          newBalance: 46,
          unitCostLkr: 50,
          totalValueLkr: 200,
          movementId: 'm4',
        },
      ],
      materialLineCount: 1,
      totalProductUnits: 4,
      totalCostLkr: 200,
      movementIds: ['m4'],
      transactionDate: '2026-12-15',
      idempotencyKey: 'consume:website_order:ord_1',
      confirmedByUid: 'owner',
      confirmedByEmail: 'hioppa.lk@gmail.com',
      confirmedByRole: 'owner',
      createdAt: '2026-12-15T12:00:00.000Z',
    },
    {
      id: 'pcon_2',
      consumptionNumber: 'PKG-USE-2',
      sourceType: 'walkin_pos_sale',
      sourceRecordId: 'sale_1',
      sourceReference: 'POS-01',
      sourceStatusSnapshot: 'completed',
      customerNameSnapshot: 'Walk-in Guest',
      sourceItems: [],
      consumedMaterials: [
        {
          materialId: 'pmat_low',
          materialSkuSnapshot: 'RIB-GLD',
          materialNameSnapshot: 'Gold Ribbon',
          categoryNameSnapshot: 'Wrapping Materials',
          unitSnapshot: 'metres',
          quantityConsumed: 2,
          previousBalance: 10,
          newBalance: 8,
          unitCostLkr: 20,
          totalValueLkr: 40,
          movementId: 'm7',
        },
      ],
      materialLineCount: 1,
      totalProductUnits: 2,
      totalCostLkr: 40,
      movementIds: ['m7'],
      transactionDate: '2026-12-17',
      idempotencyKey: 'consume:walkin_pos_sale:sale_1',
      confirmedByUid: 'owner',
      confirmedByEmail: 'hioppa.lk@gmail.com',
      confirmedByRole: 'owner',
      createdAt: '2026-12-17T12:00:00.000Z',
    },
  ];

  const reversals: PackagingConsumptionReversalRecord[] = [
    {
      id: 'prev_1',
      reversalNumber: 'PKG-REV-1',
      consumptionId: 'pcon_1',
      consumptionNumber: 'PKG-USE-1',
      sourceType: 'website_order',
      sourceRecordId: 'ord_1',
      sourceReference: 'HO-2026-100',
      reason: 'Customer reduced qty before dispatch',
      recoveredMaterials: [
        {
          materialId: 'pmat_box',
          materialSkuSnapshot: 'BOX-M',
          materialNameSnapshot: 'Medium Gift Box',
          unitSnapshot: 'pieces',
          originalConsumedQty: 4,
          recoveredQty: 1,
          previousBalance: 46,
          newBalance: 47,
          unitCostLkr: 50,
          totalValueLkr: 50,
          movementId: 'm5',
        },
      ],
      recoveredLineCount: 1,
      totalRecoveredCostLkr: 50,
      movementIds: ['m5'],
      transactionDate: '2026-12-16',
      reversedByUid: 'owner',
      reversedByEmail: 'hioppa.lk@gmail.com',
      reversedByRole: 'owner',
      createdAt: '2026-12-16T13:00:00.000Z',
    },
  ];

  return { consumptions, reversals };
}

describe('Packaging Materials Phase 04 — Reports, Alerts, Reconciliation & RBAC', () => {
  it('resolves all date presets accurately', () => {
    const ref = new Date(2026, 11, 18); // 2026-12-18
    assert.deepEqual(resolvePackagingDatePreset('today', '', '', ref).fromDate, '2026-12-18');
    assert.deepEqual(resolvePackagingDatePreset('yesterday', '', '', ref).fromDate, '2026-12-17');
    assert.deepEqual(resolvePackagingDatePreset('last_7_days', '', '', ref).fromDate, '2026-12-12');
    assert.deepEqual(resolvePackagingDatePreset('last_30_days', '', '', ref).fromDate, '2026-11-19');
    assert.deepEqual(resolvePackagingDatePreset('this_month', '', '', ref).fromDate, '2026-12-01');
    const prevMonth = resolvePackagingDatePreset('previous_month', '', '', ref);
    assert.equal(prevMonth.fromDate, '2026-11-01');
    assert.equal(prevMonth.toDate, '2026-11-30');
    const custom = resolvePackagingDatePreset('custom', '2026-12-10', '2026-12-15', ref);
    assert.equal(custom.fromDate, '2026-12-10');
    assert.equal(custom.toDate, '2026-12-15');
  });

  it('builds all 7 reports accurately and distinguishes gross, recovered, and net consumption', () => {
    const { consumptions, reversals } = makeConsumptionsAndReversals();
    const reports = buildPackagingReports({
      materials: makeMaterials(),
      categories: makeCategories(),
      movements: makeMovements(),
      consumptions,
      reversals,
      filters: { ...DEFAULT_PACKAGING_REPORT_FILTERS, datePreset: 'all' },
      now: new Date(2026, 11, 18),
    });

    assert.equal(reports.stockSummaryRows.length, 3);
    assert.equal(reports.movementRows.length, 7);
    assert.equal(reports.receivingRows.length, 1);
    assert.equal(reports.receivingRows[0]?.supplierName, 'Lanka Pack Co');
    assert.equal(reports.adjustmentRows.length, 1);
    assert.equal(reports.consumptionRows.length, 2);
    assert.equal(reports.reversalRows.length, 1);

    // Gross = 200 + 40 = 240; Recovered = 50; Net = 190
    assert.equal(reports.totals.totalGrossValueLkr, 240);
    assert.equal(reports.totals.totalRecoveredValueLkr, 50);
    assert.equal(reports.totals.totalNetValueLkr, 190);

    const boxUsage = reports.usageRows.find((u) => u.materialId === 'pmat_box')!;
    assert.equal(boxUsage.grossConsumedQty, 4);
    assert.equal(boxUsage.recoveredQty, 1);
    assert.equal(boxUsage.netConsumedQty, 3);
    assert.equal(boxUsage.websiteOrderQty, 4);
    assert.equal(boxUsage.posSaleQty, 0);

    // Verify table spec parity for CSV/PDF export
    const usageSpec = formatPackagingReportTableSpec('usage_analysis', reports, 'Rs.');
    assert.equal(usageSpec.rows.length, reports.usageRows.length);
    assert.ok(usageSpec.totalsNote.includes('190.00'));
  });

  it('excludes Phase 03 consumptions and reversals from adjustmentTransactionsThisMonth', () => {
    const metrics = computePackagingDashboardMetrics(
      makeMaterials(),
      makeCategories(),
      makeMovements(),
      new Date(2026, 11, 18)
    );
    assert.equal(metrics.receivedTransactionsThisMonth, 1);
    assert.equal(metrics.receivedValueThisMonthLkr, 600);
    // Only m3 (damaged_material) is an adjustment — m4, m5, m7 are consumption/reversal!
    assert.equal(metrics.adjustmentTransactionsThisMonth, 1);
  });

  it('computes deduplicated smart alerts, pending shortages, and suggested reorder quantities', () => {
    const materials = makeMaterials();
    assert.equal(computeSuggestedReorderQty(materials[0]), 53); // targetMax 100 - 47 = 53
    assert.equal(computeSuggestedReorderQty(materials[1]), 19.5); // max(24, 17, 10) - 4.5 = 19.5

    const rules: ProductPackagingRuleRecord[] = [
      {
        id: 'prod_1',
        productId: 'prod_1',
        productSkuSnapshot: 'SKU-1',
        productNameSnapshot: 'Serum',
        items: [{ materialId: 'pmat_low', quantityPerUnit: 3, unitSnapshot: 'metres' }],
        itemCount: 1,
        active: true,
        createdByUid: 'owner',
        createdByEmail: 'hioppa.lk@gmail.com',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    const assignments: ProductPackagingAssignmentRecord[] = [];
    const profiles: PackagingProfileRecord[] = [];
    const pendingOrders: OrderRecord[] = [
      {
        id: 'ord_pending',
        orderId: 'HO-PEND-1',
        customerId: 'cust_1',
        customerName: 'Asha',
        customerEmail: 'a@test.lk',
        customerPhone: '0770000000',
        addressLine: 'Colombo',
        city: 'Colombo',
        district: 'Colombo',
        items: [
          {
            id: 'oi_1',
            orderId: 'HO-PEND-1',
            customerId: 'cust_1',
            productId: 'prod_1',
            productName: 'Serum',
            variantLabel: 'Standard',
            sku: 'SKU-1',
            quantity: 2,
            unitPrice: 1000,
            lineTotal: 2000,
          },
        ],
        itemCount: 1,
        subtotal: 2000,
        shippingFee: 0,
        discount: 0,
        total: 2000,
        paymentMethod: 'bank_transfer',
        paymentStatus: 'pending',
        orderStatus: 'confirmed',
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: '2026-12-18T00:00:00.000Z',
      },
    ];
    const pendingSales: WalkInSaleRecord[] = [];

    const smart = computeSmartPackagingAlerts({
      materials,
      orders: pendingOrders,
      walkInSales: pendingSales,
      consumptions: [],
      profiles,
      rules,
      assignments,
    });

    assert.equal(smart.outOfStockCount, 1);
    assert.equal(smart.minimumStockCount, 1);
    assert.equal(smart.lowStockCount, 0);
    // Needs 2 * 3 = 6m of pmat_low, only 4.5m available => short 1.5m!
    assert.equal(smart.pendingShortageCount, 1);
    const shortage = smart.alerts.find((a) => a.kind === 'pending_shortage')!;
    assert.equal(shortage.shortageQty, 1.5);

    // Every alert dedupeKey is unique
    assert.equal(new Set(smart.alerts.map((a) => a.dedupeKey)).size, smart.alerts.length);
  });

  it('reconciles materials against ledger movements and flags discrepancies without mutating stock', () => {
    const rec = computePackagingReconciliation({
      materials: makeMaterials(),
      movements: makeMovements(),
    });
    assert.equal(rec.balancedCount, 2); // pmat_box (47 == 40+12-2-4+1) and pmat_zero (0 == 0)
    assert.equal(rec.discrepancyCount, 1); // pmat_low (recorded 4.5 vs ledger 8)
    const lowRow = rec.rows.find((r) => r.materialId === 'pmat_low')!;
    assert.equal(lowRow.isBalanced, false);
    assert.equal(lowRow.ledgerNetBalance, 8);
    assert.equal(lowRow.difference, -3.5);
  });

  it('verifies Owner and Director RBAC permission matrix across packaging, orders, and walk-in sales', () => {
    const owner = createFullOwnerPermissions();
    assert.equal(owner.packagingMaterials.view, true);
    assert.equal(owner.packagingMaterials.export, true);
    assert.equal(owner.packagingMaterials.delete, true);

    const defaultDir: DirectorProfile = {
      uid: 'dir-1',
      email: 'dir@hioppa.lk',
      displayName: 'Director One',
      role: 'director',
      active: true,
      permissions: createDefaultDirectorPermissions(),
      createdByUid: 'owner',
      createdByEmail: 'hioppa.lk@gmail.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    // Default Director gets NO auto-granted packaging or walk-in sales permissions
    assert.equal(hasModulePermission('director', defaultDir, 'packagingMaterials', 'view'), false);
    assert.equal(hasModulePermission('director', defaultDir, 'packagingMaterials', 'edit'), false);
    assert.equal(hasModulePermission('director', defaultDir, 'packagingMaterials', 'delete'), false);
    assert.equal(hasModulePermission('director', defaultDir, 'packagingMaterials', 'export'), false);
    assert.equal(hasModulePermission('director', defaultDir, 'walkInSales', 'view'), false);
    // Owner always has full access
    assert.equal(hasModulePermission('owner', null, 'packagingMaterials', 'delete'), true);
    assert.equal(hasModulePermission('owner', null, 'packagingMaterials', 'export'), true);
  });
});
