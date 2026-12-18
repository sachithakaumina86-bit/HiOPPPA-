import {
  computeAggregatedPackagingRequirements,
  formatConsumptionSourceLabel,
} from './packaging-phase3-validation';
import {
  formatPackagingQuantity,
  getPackagingStockHealth,
  PACKAGING_MOVEMENT_LABELS,
  reconcileMaterialBalance,
  roundCurrencyLkr,
  roundPackagingQty,
} from './packaging-validation';
import {
  OrderRecord,
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingMovementType,
  PackagingProfileRecord,
  PackagingUnit,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  WalkInSaleRecord,
} from './types';

export type PackagingReportType =
  | 'stock_summary'
  | 'stock_movement'
  | 'stock_receiving'
  | 'stock_adjustment'
  | 'consumption'
  | 'reversal'
  | 'usage_analysis';

export type PackagingDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'custom';

export interface PackagingReportFilters {
  datePreset: PackagingDatePreset;
  fromDate: string;
  toDate: string;
  materialId: string;
  categoryId: string;
  movementType: 'all' | PackagingMovementType;
  sourceType: 'all' | PackagingConsumptionSourceType | 'material_opening' | 'stock_receiving' | 'stock_adjustment' | 'consumption_reversal';
  stockStatus: 'all' | 'healthy' | 'low' | 'critical' | 'out_of_stock' | 'inactive';
}

export const DEFAULT_PACKAGING_REPORT_FILTERS: PackagingReportFilters = {
  datePreset: 'last_30_days',
  fromDate: '',
  toDate: '',
  materialId: 'all',
  categoryId: 'all',
  movementType: 'all',
  sourceType: 'all',
  stockStatus: 'all',
};

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolvePackagingDatePreset(
  preset: PackagingDatePreset,
  customFrom = '',
  customTo = '',
  now = new Date()
): { fromDate: string; toDate: string; label: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case 'all':
      return { fromDate: '', toDate: '', label: 'All Time' };
    case 'today': {
      const iso = toLocalIsoDate(today);
      return { fromDate: iso, toDate: iso, label: `Today (${iso})` };
    }
    case 'yesterday': {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const iso = toLocalIsoDate(y);
      return { fromDate: iso, toDate: iso, label: `Yesterday (${iso})` };
    }
    case 'last_7_days': {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      const from = toLocalIsoDate(start);
      const to = toLocalIsoDate(today);
      return { fromDate: from, toDate: to, label: `Last 7 Days (${from} to ${to})` };
    }
    case 'last_30_days': {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      const from = toLocalIsoDate(start);
      const to = toLocalIsoDate(today);
      return { fromDate: from, toDate: to, label: `Last 30 Days (${from} to ${to})` };
    }
    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const from = toLocalIsoDate(start);
      const to = toLocalIsoDate(today);
      return { fromDate: from, toDate: to, label: `This Month (${from} to ${to})` };
    }
    case 'previous_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      const from = toLocalIsoDate(start);
      const to = toLocalIsoDate(end);
      return { fromDate: from, toDate: to, label: `Previous Month (${from} to ${to})` };
    }
    case 'custom':
      return {
        fromDate: customFrom.trim(),
        toDate: customTo.trim(),
        label:
          customFrom || customTo
            ? `${customFrom || 'Start'} to ${customTo || 'Today'}`
            : 'Custom Range',
      };
  }
}

function inDateRange(raw: string | undefined, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!raw) return false;
  const day = String(raw).slice(0, 10);
  if (fromDate && day < fromDate) return false;
  if (toDate && day > toDate) return false;
  return true;
}

const ADJUSTMENT_MOVEMENT_TYPES = new Set<PackagingMovementType>([
  'increase_adjustment',
  'decrease_adjustment',
  'physical_count_correction',
  'damaged_material',
  'expired_unusable',
  'other_adjustment',
]);

export interface StockSummaryReportRow {
  materialId: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: PackagingUnit;
  currentStock: number;
  minimumStock: number;
  reorderLevel: number;
  stockStatus: 'healthy' | 'low' | 'critical' | 'out_of_stock' | 'inactive';
  lastReceivedDate: string;
  lastMovementDate: string;
  inventoryValueLkr: number;
}

export interface MaterialUsageAnalysisRow {
  materialId: string;
  sku: string;
  name: string;
  categoryName: string;
  unit: PackagingUnit;
  usageEventCount: number;
  grossConsumedQty: number;
  websiteOrderQty: number;
  manualOrderQty: number;
  posSaleQty: number;
  recoveredQty: number;
  netConsumedQty: number;
  grossValueLkr: number;
  recoveredValueLkr: number;
  netValueLkr: number;
}

export interface CategoryUsageRow {
  categoryName: string;
  consumptionLines: number;
  grossValueLkr: number;
  recoveredValueLkr: number;
  netValueLkr: number;
}

export interface DailyConsumptionTrendRow {
  date: string;
  consumptionCount: number;
  grossValueLkr: number;
  recoveredValueLkr: number;
  netValueLkr: number;
}

export interface BuiltPackagingReports {
  dateRange: { fromDate: string; toDate: string; label: string };
  stockSummaryRows: StockSummaryReportRow[];
  movementRows: PackagingMovementRecord[];
  receivingRows: PackagingMovementRecord[];
  adjustmentRows: PackagingMovementRecord[];
  consumptionRows: Array<PackagingConsumptionRecord & { status: 'consumed' | 'reversed'; reversalNumber?: string }>;
  reversalRows: PackagingConsumptionReversalRecord[];
  usageRows: MaterialUsageAnalysisRow[];
  categoryUsageRows: CategoryUsageRow[];
  dailyTrendRows: DailyConsumptionTrendRow[];
  totals: {
    totalGrossValueLkr: number;
    totalRecoveredValueLkr: number;
    totalNetValueLkr: number;
    totalReceivedValueLkr: number;
    totalInventoryValueLkr: number;
  };
}

export function buildPackagingReports(params: {
  materials: PackagingMaterialRecord[];
  categories: PackagingCategoryRecord[];
  movements: PackagingMovementRecord[];
  consumptions: PackagingConsumptionRecord[];
  reversals: PackagingConsumptionReversalRecord[];
  filters: PackagingReportFilters;
  now?: Date;
}): BuiltPackagingReports {
  const { materials, movements, consumptions, reversals, filters, now = new Date() } = params;
  const dateRange = resolvePackagingDatePreset(
    filters.datePreset,
    filters.fromDate,
    filters.toDate,
    now
  );

  const materialsMap = new Map(materials.map((m) => [m.id, m]));
  const reversalByConId = new Map(reversals.map((r) => [r.consumptionId, r]));

  // Precompute last received & last movement dates across full history
  const lastReceivedMap = new Map<string, string>();
  const lastMovementMap = new Map<string, string>();
  for (const m of movements) {
    const dt = (m.transactionDate || m.createdAt || '').slice(0, 10);
    if (!dt) continue;
    const prevMov = lastMovementMap.get(m.materialId);
    if (!prevMov || dt > prevMov) lastMovementMap.set(m.materialId, dt);
    if (m.movementType === 'stock_receive') {
      const prevRec = lastReceivedMap.get(m.materialId);
      if (!prevRec || dt > prevRec) lastReceivedMap.set(m.materialId, dt);
    }
  }

  // A. Stock Summary Report
  const stockSummaryRows: StockSummaryReportRow[] = materials
    .filter((mat) => {
      if (filters.materialId !== 'all' && mat.id !== filters.materialId) return false;
      if (filters.categoryId !== 'all' && mat.categoryId !== filters.categoryId) return false;
      const status = mat.status === 'inactive' ? 'inactive' : getPackagingStockHealth(mat);
      if (filters.stockStatus !== 'all' && status !== filters.stockStatus) return false;
      if (filters.datePreset !== 'all' && (dateRange.fromDate || dateRange.toDate)) {
        const lastMov = lastMovementMap.get(mat.id) || mat.updatedAt || mat.createdAt;
        // Include materials with no date restriction when filtering stock summary only if updated/moved in range
        if (lastMov && !inDateRange(lastMov, dateRange.fromDate, dateRange.toDate)) {
          return false;
        }
      }
      return true;
    })
    .map((mat) => {
      const status: StockSummaryReportRow['stockStatus'] =
        mat.status === 'inactive' ? 'inactive' : getPackagingStockHealth(mat);
      return {
        materialId: mat.id,
        sku: mat.sku,
        name: mat.name,
        categoryId: mat.categoryId,
        categoryName: mat.categoryName,
        unit: mat.unit,
        currentStock: roundPackagingQty(mat.currentStock, mat.unit),
        minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
        reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
        stockStatus: status,
        lastReceivedDate: lastReceivedMap.get(mat.id) || '—',
        lastMovementDate: lastMovementMap.get(mat.id) || '—',
        inventoryValueLkr: roundCurrencyLkr(
          Number.isFinite(mat.totalInventoryValueLkr)
            ? mat.totalInventoryValueLkr
            : mat.currentStock * mat.unitCostLkr
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Filter helper for movement records
  const filterMovement = (m: PackagingMovementRecord): boolean => {
    if (filters.materialId !== 'all' && m.materialId !== filters.materialId) return false;
    if (filters.categoryId !== 'all' && m.categoryIdSnapshot !== filters.categoryId) return false;
    if (filters.movementType !== 'all' && m.movementType !== filters.movementType) return false;
    if (filters.sourceType !== 'all' && m.sourceType !== filters.sourceType) return false;
    if (!inDateRange(m.transactionDate || m.createdAt, dateRange.fromDate, dateRange.toDate)) {
      return false;
    }
    return true;
  };

  // B. Stock Movement Report
  const movementRows = movements
    .filter(filterMovement)
    .sort((a, b) =>
      (b.createdAt || b.transactionDate || '').localeCompare(a.createdAt || a.transactionDate || '')
    );

  // C. Stock Receiving Report
  const receivingRows = movements
    .filter((m) => m.movementType === 'stock_receive' && filterMovement(m))
    .sort((a, b) =>
      (b.transactionDate || b.createdAt || '').localeCompare(a.transactionDate || a.createdAt || '')
    );

  // D. Stock Adjustment Report
  const adjustmentRows = movements
    .filter((m) => ADJUSTMENT_MOVEMENT_TYPES.has(m.movementType) && filterMovement(m))
    .sort((a, b) =>
      (b.createdAt || b.transactionDate || '').localeCompare(a.createdAt || a.transactionDate || '')
    );

  // E. Packaging Consumption Report
  const consumptionRows = consumptions
    .filter((c) => {
      if (
        filters.sourceType !== 'all' &&
        (filters.sourceType === 'website_order' ||
          filters.sourceType === 'manual_order' ||
          filters.sourceType === 'walkin_pos_sale') &&
        c.sourceType !== filters.sourceType
      ) {
        return false;
      }
      if (!inDateRange(c.transactionDate || c.createdAt, dateRange.fromDate, dateRange.toDate)) {
        return false;
      }
      if (filters.materialId !== 'all') {
        if (!c.consumedMaterials.some((m) => m.materialId === filters.materialId)) return false;
      }
      if (filters.categoryId !== 'all') {
        const hasCat = c.consumedMaterials.some(
          (m) => materialsMap.get(m.materialId)?.categoryId === filters.categoryId
        );
        if (!hasCat) return false;
      }
      return true;
    })
    .map((c) => {
      const rev = reversalByConId.get(c.id);
      return {
        ...c,
        status: rev ? ('reversed' as const) : ('consumed' as const),
        reversalNumber: rev?.reversalNumber,
      };
    })
    .sort((a, b) => (b.createdAt || b.transactionDate).localeCompare(a.createdAt || a.transactionDate));

  // F. Packaging Reversal Report
  const reversalRows = reversals
    .filter((r) => {
      if (
        filters.sourceType !== 'all' &&
        (filters.sourceType === 'website_order' ||
          filters.sourceType === 'manual_order' ||
          filters.sourceType === 'walkin_pos_sale') &&
        r.sourceType !== filters.sourceType
      ) {
        return false;
      }
      if (!inDateRange(r.transactionDate || r.createdAt, dateRange.fromDate, dateRange.toDate)) {
        return false;
      }
      if (filters.materialId !== 'all') {
        if (!r.recoveredMaterials.some((m) => m.materialId === filters.materialId)) return false;
      }
      if (filters.categoryId !== 'all') {
        const hasCat = r.recoveredMaterials.some(
          (m) => materialsMap.get(m.materialId)?.categoryId === filters.categoryId
        );
        if (!hasCat) return false;
      }
      return true;
    })
    .sort((a, b) => (b.createdAt || b.transactionDate).localeCompare(a.createdAt || a.transactionDate));

  // G. Material Usage Analysis (Gross vs Recovered vs Net — never treats reversal as consumption!)
  const usageMap = new Map<string, MaterialUsageAnalysisRow>();
  const catUsageMap = new Map<string, CategoryUsageRow>();
  const trendMap = new Map<string, DailyConsumptionTrendRow>();

  let totalGrossValueLkr = 0;
  let totalRecoveredValueLkr = 0;

  for (const con of consumptionRows) {
    const day = (con.transactionDate || con.createdAt || '').slice(0, 10) || 'Unknown';
    const dayRow =
      trendMap.get(day) ||
      {
        date: day,
        consumptionCount: 0,
        grossValueLkr: 0,
        recoveredValueLkr: 0,
        netValueLkr: 0,
      };
    dayRow.consumptionCount += 1;

    for (const line of con.consumedMaterials) {
      if (filters.materialId !== 'all' && line.materialId !== filters.materialId) continue;
      const mat = materialsMap.get(line.materialId);
      if (filters.categoryId !== 'all' && mat?.categoryId !== filters.categoryId) continue;

      const qty = roundPackagingQty(line.quantityConsumed, line.unitSnapshot);
      const val = roundCurrencyLkr(line.totalValueLkr);
      totalGrossValueLkr = roundCurrencyLkr(totalGrossValueLkr + val);
      dayRow.grossValueLkr = roundCurrencyLkr(dayRow.grossValueLkr + val);

      const cur =
        usageMap.get(line.materialId) ||
        {
          materialId: line.materialId,
          sku: line.materialSkuSnapshot,
          name: line.materialNameSnapshot,
          categoryName: line.categoryNameSnapshot || mat?.categoryName || 'Uncategorized',
          unit: line.unitSnapshot,
          usageEventCount: 0,
          grossConsumedQty: 0,
          websiteOrderQty: 0,
          manualOrderQty: 0,
          posSaleQty: 0,
          recoveredQty: 0,
          netConsumedQty: 0,
          grossValueLkr: 0,
          recoveredValueLkr: 0,
          netValueLkr: 0,
        };
      cur.usageEventCount += 1;
      cur.grossConsumedQty = roundPackagingQty(cur.grossConsumedQty + qty, cur.unit);
      if (con.sourceType === 'website_order') {
        cur.websiteOrderQty = roundPackagingQty(cur.websiteOrderQty + qty, cur.unit);
      } else if (con.sourceType === 'manual_order') {
        cur.manualOrderQty = roundPackagingQty(cur.manualOrderQty + qty, cur.unit);
      } else {
        cur.posSaleQty = roundPackagingQty(cur.posSaleQty + qty, cur.unit);
      }
      cur.grossValueLkr = roundCurrencyLkr(cur.grossValueLkr + val);
      usageMap.set(line.materialId, cur);

      const catKey = cur.categoryName;
      const catRow =
        catUsageMap.get(catKey) ||
        {
          categoryName: catKey,
          consumptionLines: 0,
          grossValueLkr: 0,
          recoveredValueLkr: 0,
          netValueLkr: 0,
        };
      catRow.consumptionLines += 1;
      catRow.grossValueLkr = roundCurrencyLkr(catRow.grossValueLkr + val);
      catUsageMap.set(catKey, catRow);
    }

    trendMap.set(day, dayRow);
  }

  for (const rev of reversalRows) {
    const day = (rev.transactionDate || rev.createdAt || '').slice(0, 10) || 'Unknown';
    const dayRow =
      trendMap.get(day) ||
      {
        date: day,
        consumptionCount: 0,
        grossValueLkr: 0,
        recoveredValueLkr: 0,
        netValueLkr: 0,
      };

    for (const line of rev.recoveredMaterials) {
      if (filters.materialId !== 'all' && line.materialId !== filters.materialId) continue;
      const mat = materialsMap.get(line.materialId);
      if (filters.categoryId !== 'all' && mat?.categoryId !== filters.categoryId) continue;

      const qty = roundPackagingQty(line.recoveredQty, line.unitSnapshot);
      const val = roundCurrencyLkr(line.totalValueLkr);
      totalRecoveredValueLkr = roundCurrencyLkr(totalRecoveredValueLkr + val);
      dayRow.recoveredValueLkr = roundCurrencyLkr(dayRow.recoveredValueLkr + val);

      const cur = usageMap.get(line.materialId);
      if (cur) {
        cur.recoveredQty = roundPackagingQty(cur.recoveredQty + qty, cur.unit);
        cur.recoveredValueLkr = roundCurrencyLkr(cur.recoveredValueLkr + val);
        const catRow = catUsageMap.get(cur.categoryName);
        if (catRow) {
          catRow.recoveredValueLkr = roundCurrencyLkr(catRow.recoveredValueLkr + val);
        }
      } else {
        const catName = mat?.categoryName || 'Uncategorized';
        usageMap.set(line.materialId, {
          materialId: line.materialId,
          sku: line.materialSkuSnapshot,
          name: line.materialNameSnapshot,
          categoryName: catName,
          unit: line.unitSnapshot,
          usageEventCount: 0,
          grossConsumedQty: 0,
          websiteOrderQty: 0,
          manualOrderQty: 0,
          posSaleQty: 0,
          recoveredQty: qty,
          netConsumedQty: roundPackagingQty(-qty, line.unitSnapshot),
          grossValueLkr: 0,
          recoveredValueLkr: val,
          netValueLkr: roundCurrencyLkr(-val),
        });
        const catRow =
          catUsageMap.get(catName) ||
          {
            categoryName: catName,
            consumptionLines: 0,
            grossValueLkr: 0,
            recoveredValueLkr: 0,
            netValueLkr: 0,
          };
        catRow.recoveredValueLkr = roundCurrencyLkr(catRow.recoveredValueLkr + val);
        catUsageMap.set(catName, catRow);
      }
    }

    trendMap.set(day, dayRow);
  }

  const usageRows = Array.from(usageMap.values())
    .map((u) => ({
      ...u,
      netConsumedQty: roundPackagingQty(u.grossConsumedQty - u.recoveredQty, u.unit),
      netValueLkr: roundCurrencyLkr(u.grossValueLkr - u.recoveredValueLkr),
    }))
    .sort((a, b) => b.usageEventCount - a.usageEventCount || b.netValueLkr - a.netValueLkr);

  const categoryUsageRows = Array.from(catUsageMap.values())
    .map((c) => ({
      ...c,
      netValueLkr: roundCurrencyLkr(c.grossValueLkr - c.recoveredValueLkr),
    }))
    .sort((a, b) => b.netValueLkr - a.netValueLkr);

  const dailyTrendRows = Array.from(trendMap.values())
    .map((d) => ({
      ...d,
      netValueLkr: roundCurrencyLkr(d.grossValueLkr - d.recoveredValueLkr),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalReceivedValueLkr = roundCurrencyLkr(
    receivingRows.reduce((sum, r) => sum + Number(r.totalValueLkr || 0), 0)
  );
  const totalInventoryValueLkr = roundCurrencyLkr(
    stockSummaryRows.reduce((sum, r) => sum + r.inventoryValueLkr, 0)
  );

  return {
    dateRange,
    stockSummaryRows,
    movementRows,
    receivingRows,
    adjustmentRows,
    consumptionRows,
    reversalRows,
    usageRows,
    categoryUsageRows,
    dailyTrendRows,
    totals: {
      totalGrossValueLkr,
      totalRecoveredValueLkr,
      totalNetValueLkr: roundCurrencyLkr(totalGrossValueLkr - totalRecoveredValueLkr),
      totalReceivedValueLkr,
      totalInventoryValueLkr,
    },
  };
}

export interface PackagingReportTableSpec {
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalsNote: string;
}

export function formatPackagingReportTableSpec(
  reportType: PackagingReportType,
  reports: BuiltPackagingReports,
  currencySymbol = 'Rs.'
): PackagingReportTableSpec {
  const fmtMoney = (v: number) => `${currencySymbol} ${roundCurrencyLkr(v).toFixed(2)}`;
  switch (reportType) {
    case 'stock_summary':
      return {
        title: 'Packaging Stock Summary Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Material Name',
          'SKU',
          'Category',
          'Unit',
          'Current Stock',
          'Min Stock',
          'Reorder Level',
          'Status',
          'Last Received',
          'Last Movement',
        ],
        rows: reports.stockSummaryRows.map((r) => [
          r.name,
          r.sku,
          r.categoryName,
          r.unit,
          formatPackagingQuantity(r.currentStock, r.unit),
          formatPackagingQuantity(r.minimumStock, r.unit),
          formatPackagingQuantity(r.reorderLevel, r.unit),
          r.stockStatus.replace(/_/g, ' ').toUpperCase(),
          r.lastReceivedDate,
          r.lastMovementDate,
        ]),
        totalsNote: `${reports.stockSummaryRows.length} SKU(s) · Inventory Value: ${fmtMoney(reports.totals.totalInventoryValueLkr)}`,
      };
    case 'stock_movement':
      return {
        title: 'Packaging Stock Movement Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Movement ID',
          'Material',
          'Type',
          'Qty In',
          'Qty Out',
          'Prev Stock',
          'New Stock',
          'Ref #',
          'Source',
          'Performed By',
          'Date',
        ],
        rows: reports.movementRows.map((m) => [
          m.movementNumber,
          `${m.materialNameSnapshot} (${m.materialSkuSnapshot})`,
          PACKAGING_MOVEMENT_LABELS[m.movementType] || m.movementType,
          m.quantityIn > 0 ? formatPackagingQuantity(m.quantityIn, m.unitSnapshot) : '—',
          m.quantityOut > 0 ? formatPackagingQuantity(m.quantityOut, m.unitSnapshot) : '—',
          formatPackagingQuantity(m.previousBalance, m.unitSnapshot),
          formatPackagingQuantity(m.newBalance, m.unitSnapshot),
          m.referenceNumber || '—',
          m.sourceType.replace(/_/g, ' '),
          m.performedByEmail,
          m.transactionDate,
        ]),
        totalsNote: `${reports.movementRows.length} movement record(s)`,
      };
    case 'stock_receiving':
      return {
        title: 'Packaging Stock Receiving Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Material',
          'Supplier',
          'Received Qty',
          'Unit',
          'Ref / GRN #',
          'Received By',
          'Receiving Date',
          'Unit Cost',
          'Total Value',
        ],
        rows: reports.receivingRows.map((m) => [
          `${m.materialNameSnapshot} (${m.materialSkuSnapshot})`,
          m.supplierName || '—',
          formatPackagingQuantity(m.quantityIn, m.unitSnapshot),
          m.unitSnapshot,
          m.referenceNumber || '—',
          m.performedByEmail,
          m.transactionDate,
          fmtMoney(m.unitCostLkr),
          fmtMoney(m.totalValueLkr),
        ]),
        totalsNote: `${reports.receivingRows.length} receipt(s) · Total Value: ${fmtMoney(reports.totals.totalReceivedValueLkr)}`,
      };
    case 'stock_adjustment':
      return {
        title: 'Packaging Stock Adjustment Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Material',
          'Adjustment Type',
          'Qty Adjusted',
          'Reason',
          'Ref #',
          'Performed By',
          'Date',
        ],
        rows: reports.adjustmentRows.map((m) => [
          `${m.materialNameSnapshot} (${m.materialSkuSnapshot})`,
          PACKAGING_MOVEMENT_LABELS[m.movementType] || m.movementType,
          m.quantityIn > 0
            ? `+${formatPackagingQuantity(m.quantityIn, m.unitSnapshot)}`
            : `-${formatPackagingQuantity(m.quantityOut, m.unitSnapshot)}`,
          m.reason,
          m.referenceNumber || '—',
          m.performedByEmail,
          m.transactionDate,
        ]),
        totalsNote: `${reports.adjustmentRows.length} adjustment record(s)`,
      };
    case 'consumption':
      return {
        title: 'Packaging Consumption Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Consumption #',
          'Source Type',
          'Source Ref',
          'Consumed Materials',
          'Date',
          'Confirmed By',
          'Cost',
          'Status',
        ],
        rows: reports.consumptionRows.map((c) => [
          c.consumptionNumber,
          formatConsumptionSourceLabel(c.sourceType),
          c.sourceReference,
          c.consumedMaterials
            .map((m) => `${m.materialNameSnapshot}: ${formatPackagingQuantity(m.quantityConsumed, m.unitSnapshot)}`)
            .join('; '),
          c.transactionDate,
          c.confirmedByEmail,
          fmtMoney(c.totalCostLkr),
          c.status.toUpperCase(),
        ]),
        totalsNote: `${reports.consumptionRows.length} consumption record(s) · Gross Value: ${fmtMoney(reports.totals.totalGrossValueLkr)}`,
      };
    case 'reversal':
      return {
        title: 'Packaging Reversal & Recovery Report',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Reversal #',
          'Original Consumption',
          'Source Ref',
          'Recovered Materials',
          'Reason',
          'Reversed By',
          'Date',
          'Status',
        ],
        rows: reports.reversalRows.map((r) => [
          r.reversalNumber,
          r.consumptionNumber,
          r.sourceReference,
          r.recoveredMaterials
            .map(
              (m) =>
                `${m.materialNameSnapshot}: ${formatPackagingQuantity(m.recoveredQty, m.unitSnapshot)} of ${formatPackagingQuantity(m.originalConsumedQty, m.unitSnapshot)}`
            )
            .join('; '),
          r.reason,
          r.reversedByEmail,
          r.transactionDate,
          'REVERSED',
        ]),
        totalsNote: `${reports.reversalRows.length} reversal record(s) · Recovered Value: ${fmtMoney(reports.totals.totalRecoveredValueLkr)}`,
      };
    case 'usage_analysis':
      return {
        title: 'Packaging Material Usage Analysis',
        subtitle: `Period: ${reports.dateRange.label}`,
        headers: [
          'Material',
          'Category',
          'Uses',
          'Gross Consumed',
          'Website Qty',
          'Manual Qty',
          'POS Qty',
          'Recovered',
          'Net Consumed',
          'Net Value',
        ],
        rows: reports.usageRows.map((u) => [
          `${u.name} (${u.sku})`,
          u.categoryName,
          u.usageEventCount,
          formatPackagingQuantity(u.grossConsumedQty, u.unit),
          formatPackagingQuantity(u.websiteOrderQty, u.unit),
          formatPackagingQuantity(u.manualOrderQty, u.unit),
          formatPackagingQuantity(u.posSaleQty, u.unit),
          formatPackagingQuantity(u.recoveredQty, u.unit),
          formatPackagingQuantity(u.netConsumedQty, u.unit),
          fmtMoney(u.netValueLkr),
        ]),
        totalsNote: `Gross: ${fmtMoney(reports.totals.totalGrossValueLkr)} · Recovered: ${fmtMoney(reports.totals.totalRecoveredValueLkr)} · Net: ${fmtMoney(reports.totals.totalNetValueLkr)}`,
      };
  }
}

export type PackagingAlertKind =
  | 'out_of_stock'
  | 'minimum_stock'
  | 'low_stock'
  | 'pending_shortage';

export interface PackagingSmartAlert {
  dedupeKey: string;
  kind: PackagingAlertKind;
  materialId: string;
  sku: string;
  materialName: string;
  categoryName: string;
  unit: PackagingUnit;
  currentStock: number;
  minimumStock: number;
  reorderLevel: number;
  shortageQty: number;
  affectedPendingCount: number;
  message: string;
}

export interface PackagingReorderRecommendation {
  materialId: string;
  sku: string;
  materialName: string;
  categoryName: string;
  unit: PackagingUnit;
  currentStock: number;
  minimumStock: number;
  reorderLevel: number;
  targetMaxStock?: number;
  suggestedReorderQty: number;
  health: 'out_of_stock' | 'critical' | 'low';
}

export function computeSuggestedReorderQty(
  material: Pick<
    PackagingMaterialRecord,
    'currentStock' | 'minimumStock' | 'reorderLevel' | 'targetMaxStock' | 'unit'
  >
): number {
  const cur = Math.max(0, Number(material.currentStock || 0));
  const min = Math.max(0, Number(material.minimumStock || 0));
  const reorder = Math.max(0, Number(material.reorderLevel || 0));
  const target =
    material.targetMaxStock && material.targetMaxStock > 0
      ? Number(material.targetMaxStock)
      : Math.max(reorder * 2, reorder + min, min > 0 ? min * 2 : 0);

  if (target <= cur) return 0;
  return roundPackagingQty(target - cur, material.unit);
}

export function computeSmartPackagingAlerts(params: {
  materials: PackagingMaterialRecord[];
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  consumptions: PackagingConsumptionRecord[];
  profiles: PackagingProfileRecord[];
  rules: ProductPackagingRuleRecord[];
  assignments: ProductPackagingAssignmentRecord[];
}): {
  alerts: PackagingSmartAlert[];
  outOfStockCount: number;
  minimumStockCount: number;
  lowStockCount: number;
  pendingShortageCount: number;
  pendingOrdersCount: number;
  pendingSalesCount: number;
  reorderRecommendations: PackagingReorderRecommendation[];
} {
  const { materials, orders, walkInSales, consumptions, profiles, rules, assignments } = params;
  const activeMaterials = materials.filter((m) => m.status === 'active');
  const materialsMap = new Map(materials.map((m) => [m.id, m]));
  const profilesMap = new Map(profiles.map((p) => [p.id, p]));
  const rulesMap = new Map(rules.map((r) => [r.productId || r.id, r]));
  const assignmentsMap = new Map(assignments.map((a) => [a.productId || a.id, a]));

  const alertsMap = new Map<string, PackagingSmartAlert>();
  const reorderRecommendations: PackagingReorderRecommendation[] = [];

  let outOfStockCount = 0;
  let minimumStockCount = 0;
  let lowStockCount = 0;

  for (const mat of activeMaterials) {
    const health = getPackagingStockHealth(mat);
    if (health === 'healthy') continue;

    if (health === 'out_of_stock') {
      outOfStockCount += 1;
      const key = `out_of_stock:${mat.id}`;
      alertsMap.set(key, {
        dedupeKey: key,
        kind: 'out_of_stock',
        materialId: mat.id,
        sku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit: mat.unit,
        currentStock: roundPackagingQty(mat.currentStock, mat.unit),
        minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
        reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
        shortageQty: 0,
        affectedPendingCount: 0,
        message: 'Out of stock (0 available). Immediate replenishment required.',
      });
    } else if (health === 'critical') {
      minimumStockCount += 1;
      const key = `minimum_stock:${mat.id}`;
      alertsMap.set(key, {
        dedupeKey: key,
        kind: 'minimum_stock',
        materialId: mat.id,
        sku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit: mat.unit,
        currentStock: roundPackagingQty(mat.currentStock, mat.unit),
        minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
        reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
        shortageQty: 0,
        affectedPendingCount: 0,
        message: `At or below minimum stock level (${formatPackagingQuantity(mat.minimumStock, mat.unit)}).`,
      });
    } else {
      lowStockCount += 1;
      const key = `low_stock:${mat.id}`;
      alertsMap.set(key, {
        dedupeKey: key,
        kind: 'low_stock',
        materialId: mat.id,
        sku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit: mat.unit,
        currentStock: roundPackagingQty(mat.currentStock, mat.unit),
        minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
        reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
        shortageQty: 0,
        affectedPendingCount: 0,
        message: `At or below reorder level (${formatPackagingQuantity(mat.reorderLevel, mat.unit)}).`,
      });
    }

    reorderRecommendations.push({
      materialId: mat.id,
      sku: mat.sku,
      materialName: mat.name,
      categoryName: mat.categoryName,
      unit: mat.unit,
      currentStock: roundPackagingQty(mat.currentStock, mat.unit),
      minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
      reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
      targetMaxStock: mat.targetMaxStock,
      suggestedReorderQty: computeSuggestedReorderQty(mat),
      health,
    });
  }

  // Pending shortages aggregated from unconsumed, non-cancelled orders & non-voided sales
  const consumedOrderIds = new Set<string>();
  const consumedSaleIds = new Set<string>();
  for (const c of consumptions) {
    if (c.sourceType === 'walkin_pos_sale') consumedSaleIds.add(c.sourceRecordId);
    else consumedOrderIds.add(c.sourceRecordId);
  }

  const pendingOrders = orders.filter(
    (o) => o.orderStatus !== 'cancelled' && !consumedOrderIds.has(o.id || o.orderId)
  );
  const pendingSales = walkInSales.filter(
    (s) => s.saleStatus !== 'voided' && !consumedSaleIds.has(s.id || s.saleId)
  );

  const demandByMaterial = new Map<
    string,
    { required: number; count: number; unit: PackagingUnit }
  >();

  const accumulateDemand = (items: Array<{ productId: string; sku?: string; productName?: string; variantLabel?: string; quantity: number }>) => {
    const calc = computeAggregatedPackagingRequirements({
      sourceItems: items.map((it) => ({
        productId: it.productId,
        productSku: it.sku || it.productId,
        productName: it.productName || it.productId,
        variantLabel: it.variantLabel,
        quantity: it.quantity,
      })),
      materialsMap,
      rulesMap,
      profilesMap,
      assignmentsMap,
    });
    for (const line of calc.aggregatedLines) {
      const cur = demandByMaterial.get(line.materialId);
      if (cur) {
        cur.required = roundPackagingQty(cur.required + line.totalRequiredQty, cur.unit);
        cur.count += 1;
      } else {
        demandByMaterial.set(line.materialId, {
          required: roundPackagingQty(line.totalRequiredQty, line.unit),
          count: 1,
          unit: line.unit,
        });
      }
    }
  };

  for (const o of pendingOrders) accumulateDemand(o.items || []);
  for (const s of pendingSales) accumulateDemand(s.items || []);

  let pendingShortageCount = 0;
  for (const [materialId, demand] of demandByMaterial.entries()) {
    const mat = materialsMap.get(materialId);
    if (!mat) continue;
    const avail = roundPackagingQty(Number(mat.currentStock || 0), mat.unit);
    if (demand.required > avail + 1e-9) {
      const shortBy = roundPackagingQty(demand.required - avail, mat.unit);
      const key = `pending_shortage:${materialId}`;
      if (!alertsMap.has(key)) {
        pendingShortageCount += 1;
        alertsMap.set(key, {
          dedupeKey: key,
          kind: 'pending_shortage',
          materialId,
          sku: mat.sku,
          materialName: mat.name,
          categoryName: mat.categoryName,
          unit: mat.unit,
          currentStock: avail,
          minimumStock: roundPackagingQty(mat.minimumStock, mat.unit),
          reorderLevel: roundPackagingQty(mat.reorderLevel, mat.unit),
          shortageQty: shortBy,
          affectedPendingCount: demand.count,
          message: `Pending confirmations need ${formatPackagingQuantity(demand.required, mat.unit)} across ${demand.count} transaction(s) — short by ${formatPackagingQuantity(shortBy, mat.unit)}.`,
        });
      }
    }
  }

  const rank = (k: PackagingAlertKind) =>
    k === 'out_of_stock' ? 0 : k === 'pending_shortage' ? 1 : k === 'minimum_stock' ? 2 : 3;

  const alerts = Array.from(alertsMap.values()).sort(
    (a, b) => rank(a.kind) - rank(b.kind) || a.materialName.localeCompare(b.materialName)
  );

  reorderRecommendations.sort((a, b) => {
    const hRank = (h: PackagingReorderRecommendation['health']) =>
      h === 'out_of_stock' ? 0 : h === 'critical' ? 1 : 2;
    return hRank(a.health) - hRank(b.health) || a.materialName.localeCompare(b.materialName);
  });

  return {
    alerts,
    outOfStockCount,
    minimumStockCount,
    lowStockCount,
    pendingShortageCount,
    pendingOrdersCount: pendingOrders.length,
    pendingSalesCount: pendingSales.length,
    reorderRecommendations,
  };
}

export interface PackagingReconciliationRow {
  materialId: string;
  sku: string;
  name: string;
  unit: PackagingUnit;
  status: 'active' | 'inactive';
  recordedStock: number;
  ledgerTotalIn: number;
  ledgerTotalOut: number;
  ledgerNetBalance: number;
  difference: number;
  movementCount: number;
  hasNegativeRunningBalance: boolean;
  isBalanced: boolean;
}

export function computePackagingReconciliation(params: {
  materials: PackagingMaterialRecord[];
  movements: PackagingMovementRecord[];
}): {
  rows: PackagingReconciliationRow[];
  balancedCount: number;
  discrepancyCount: number;
  negativeFlagCount: number;
} {
  const movsByMat = new Map<string, PackagingMovementRecord[]>();
  for (const mov of params.movements) {
    const list = movsByMat.get(mov.materialId);
    if (list) list.push(mov);
    else movsByMat.set(mov.materialId, [mov]);
  }

  let balancedCount = 0;
  let discrepancyCount = 0;
  let negativeFlagCount = 0;

  const rows: PackagingReconciliationRow[] = params.materials.map((mat) => {
    const matMovs = movsByMat.get(mat.id) || [];
    const rec = reconcileMaterialBalance(matMovs, mat.unit);
    const recorded = roundPackagingQty(Number(mat.currentStock || 0), mat.unit);
    const diff = roundPackagingQty(recorded - rec.netBalance, mat.unit);
    const hasNeg = matMovs.some((m) => Number(m.newBalance || 0) < 0);
    const isBalanced = Math.abs(diff) <= 1e-6 && recorded >= 0 && !hasNeg;

    if (isBalanced) balancedCount += 1;
    else discrepancyCount += 1;
    if (hasNeg || recorded < 0) negativeFlagCount += 1;

    return {
      materialId: mat.id,
      sku: mat.sku,
      name: mat.name,
      unit: mat.unit,
      status: mat.status,
      recordedStock: recorded,
      ledgerTotalIn: rec.totalIn,
      ledgerTotalOut: rec.totalOut,
      ledgerNetBalance: rec.netBalance,
      difference: diff,
      movementCount: matMovs.length,
      hasNegativeRunningBalance: hasNeg,
      isBalanced,
    };
  });

  rows.sort((a, b) => Number(a.isBalanced) - Number(b.isBalanced) || a.name.localeCompare(b.name));

  return {
    rows,
    balancedCount,
    discrepancyCount,
    negativeFlagCount,
  };
}
