import {
  PackagingAdjustmentType,
  PackagingCategoryRecord,
  PackagingMaterialRecord,
  PackagingMaterialStatus,
  PackagingMovementRecord,
  PackagingMovementType,
  PackagingUnit,
} from './types';

export interface PackagingUnitMetadata {
  value: PackagingUnit;
  label: string;
  shortLabel: string;
  allowDecimals: boolean;
}

export const PACKAGING_UNITS: PackagingUnitMetadata[] = [
  { value: 'pieces', label: 'Pieces (pcs)', shortLabel: 'pcs', allowDecimals: false },
  { value: 'packs', label: 'Packs (pks)', shortLabel: 'packs', allowDecimals: false },
  { value: 'rolls', label: 'Rolls', shortLabel: 'rolls', allowDecimals: false },
  { value: 'boxes', label: 'Boxes / Cartons', shortLabel: 'boxes', allowDecimals: false },
  { value: 'sets', label: 'Sets', shortLabel: 'sets', allowDecimals: false },
  { value: 'kg', label: 'Kilograms (kg)', shortLabel: 'kg', allowDecimals: true },
  { value: 'grams', label: 'Grams (g)', shortLabel: 'g', allowDecimals: true },
  { value: 'metres', label: 'Metres (m)', shortLabel: 'm', allowDecimals: true },
];

export const PACKAGING_UNIT_SET = new Set<PackagingUnit>(
  PACKAGING_UNITS.map((u) => u.value)
);

export const DEFAULT_PACKAGING_CATEGORIES: Array<{
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
}> = [
  {
    id: 'pcat_boxes_cartons',
    name: 'Boxes / Cartons',
    slug: 'boxes-cartons',
    description: 'Corrugated shipping boxes, gift cartons, and rigid inner boxes.',
    displayOrder: 1,
  },
  {
    id: 'pcat_shopping_bags',
    name: 'Shopping Bags',
    slug: 'shopping-bags',
    description: 'Branded retail carry bags and kraft boutique bags.',
    displayOrder: 2,
  },
  {
    id: 'pcat_courier_bags',
    name: 'Courier Bags',
    slug: 'courier-bags',
    description: 'Tamper-evident poly mailers and courier dispatch satchels.',
    displayOrder: 3,
  },
  {
    id: 'pcat_product_labels',
    name: 'Product Labels',
    slug: 'product-labels',
    description: 'Barcode stickers, importer labels, and ingredient seals.',
    displayOrder: 4,
  },
  {
    id: 'pcat_shipping_labels',
    name: 'Shipping Labels',
    slug: 'shipping-labels',
    description: 'Thermal waybill stickers and fragile handling labels.',
    displayOrder: 5,
  },
  {
    id: 'pcat_packing_tape',
    name: 'Packing Tape',
    slug: 'packing-tape',
    description: 'Clear BOPP sealing tape, kraft tape, and branded tape rolls.',
    displayOrder: 6,
  },
  {
    id: 'pcat_bubble_wrap',
    name: 'Bubble Wrap',
    slug: 'bubble-wrap',
    description: 'Single and double-layer protective cushioning rolls and pouches.',
    displayOrder: 7,
  },
  {
    id: 'pcat_protective_packaging',
    name: 'Protective Packaging',
    slug: 'protective-packaging',
    description: 'Foam sleeves, air pillows, dividers, and corner guards.',
    displayOrder: 8,
  },
  {
    id: 'pcat_wrapping_materials',
    name: 'Wrapping Materials',
    slug: 'wrapping-materials',
    description: 'Tissue paper, shrink film, ribbons, and gift wrapping sheets.',
    displayOrder: 9,
  },
  {
    id: 'pcat_filling_materials',
    name: 'Filling Materials',
    slug: 'filling-materials',
    description: 'Void-fill kraft paper, shredded paper, and packing peanuts.',
    displayOrder: 10,
  },
  {
    id: 'pcat_thank_you_cards',
    name: 'Thank You Cards',
    slug: 'thank-you-cards',
    description: 'Branded appreciation inserts, care cards, and promotional flyers.',
    displayOrder: 11,
  },
  {
    id: 'pcat_other',
    name: 'Other',
    slug: 'other',
    description: 'Miscellaneous warehouse packing and sealing consumables.',
    displayOrder: 12,
  },
];

export const PACKAGING_ADJUSTMENT_TYPES: Array<{
  value: PackagingAdjustmentType;
  label: string;
  direction: 'increase' | 'decrease' | 'count' | 'either';
  description: string;
}> = [
  {
    value: 'increase_adjustment',
    label: 'Increase Adjustment',
    direction: 'increase',
    description: 'Add found, returned-to-store, or unrecorded stock back into inventory.',
  },
  {
    value: 'decrease_adjustment',
    label: 'Decrease Adjustment',
    direction: 'decrease',
    description: 'Deduct manual usage, shrinkage, or miscellaneous consumption.',
  },
  {
    value: 'physical_count_correction',
    label: 'Physical Count Correction',
    direction: 'count',
    description: 'Reconcile ledger stock against an actual physical warehouse count.',
  },
  {
    value: 'damaged_material',
    label: 'Damaged Material',
    direction: 'decrease',
    description: 'Write off crushed, torn, water-damaged, or spoiled packaging stock.',
  },
  {
    value: 'expired_unusable',
    label: 'Expired / Unusable',
    direction: 'decrease',
    description: 'Write off dried adhesive rolls, faded print stock, or obsolete materials.',
  },
  {
    value: 'other_adjustment',
    label: 'Other Adjustment',
    direction: 'either',
    description: 'Authorized adjustment with explicit direction and mandatory reason.',
  },
];

export const PACKAGING_MOVEMENT_LABELS: Record<PackagingMovementType, string> = {
  opening_stock: 'Opening Stock',
  stock_receive: 'Stock Received',
  increase_adjustment: 'Increase Adjustment',
  decrease_adjustment: 'Decrease Adjustment',
  physical_count_correction: 'Physical Count Correction',
  damaged_material: 'Damaged Material',
  expired_unusable: 'Expired / Unusable',
  other_adjustment: 'Other Adjustment',
  order_packaging_consumption: 'Order Packaging Used',
  pos_packaging_consumption: 'POS / Walk-in Packaging Used',
  packaging_consumption_reversal: 'Packaging Reversal / Recovery',
};

export function getPackagingUnitMeta(unit: PackagingUnit): PackagingUnitMetadata {
  return PACKAGING_UNITS.find((u) => u.value === unit) || PACKAGING_UNITS[0];
}

export function roundCurrencyLkr(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function roundPackagingQty(qty: number, unit: PackagingUnit): number {
  if (!Number.isFinite(qty)) return 0;
  const meta = getPackagingUnitMeta(unit);
  if (!meta.allowDecimals) {
    return Math.round(qty);
  }
  return Math.round((qty + Number.EPSILON) * 1000) / 1000;
}

export function validateUnitQuantityPrecision(
  rawValue: unknown,
  unit: PackagingUnit,
  fieldLabel: string,
  options: { allowZero?: boolean } = {}
): { ok: true; value: number } | { ok: false; error: string } {
  const num = typeof rawValue === 'number' ? rawValue : Number(rawValue);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `${fieldLabel} must be a valid number.` };
  }
  if (num < 0 || (!options.allowZero && num <= 0)) {
    return {
      ok: false,
      error: options.allowZero
        ? `${fieldLabel} cannot be negative.`
        : `${fieldLabel} must be greater than zero.`,
    };
  }
  if (num > 10_000_000) {
    return { ok: false, error: `${fieldLabel} exceeds allowed maximum limit.` };
  }

  const meta = getPackagingUnitMeta(unit);
  if (!meta.allowDecimals) {
    if (Math.abs(num - Math.round(num)) > 1e-6) {
      return {
        ok: false,
        error: `${fieldLabel} must be a whole number when measured in ${meta.label}.`,
      };
    }
    return { ok: true, value: Math.round(num) };
  }

  const rounded = Math.round((num + Number.EPSILON) * 1000) / 1000;
  if (!options.allowZero && rounded <= 0) {
    return { ok: false, error: `${fieldLabel} must be greater than zero.` };
  }
  return { ok: true, value: rounded };
}

export function normalizePackagingSku(sku: string): string {
  return sku.trim().toUpperCase().replace(/\s+/g, '-');
}

export function slugifyCategoryName(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'category'
  );
}

export function formatPackagingQuantity(qty: number, unit: PackagingUnit): string {
  const meta = getPackagingUnitMeta(unit);
  const formatted = meta.allowDecimals
    ? Number(qty || 0).toLocaleString('en-LK', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
      })
    : Math.round(qty || 0).toLocaleString('en-LK');
  return `${formatted} ${meta.shortLabel}`;
}

export interface CategoryInputPayload {
  name: string;
  description?: string;
  active?: boolean;
  displayOrder?: number;
}

export function validatePackagingCategoryInput(
  input: CategoryInputPayload
): { ok: true; value: { name: string; slug: string; description: string; active: boolean; displayOrder: number } } | { ok: false; error: string } {
  const name = (input.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'Category name must be between 2 and 80 characters.' };
  }
  const slug = slugifyCategoryName(name);
  if (!slug) {
    return { ok: false, error: 'Category name must contain letters or numbers.' };
  }
  const description = (input.description || '').trim().slice(0, 240);
  const active = input.active !== undefined ? Boolean(input.active) : true;
  const rawOrder = Number(input.displayOrder);
  const displayOrder =
    Number.isFinite(rawOrder) && rawOrder >= 0 && rawOrder <= 9999
      ? Math.round(rawOrder)
      : 50;
  return {
    ok: true,
    value: {
      name,
      slug,
      description,
      active,
      displayOrder,
    },
  };
}

export interface MaterialInputPayload {
  name: string;
  sku: string;
  categoryId: string;
  description?: string;
  unit: PackagingUnit;
  openingStock?: number;
  minimumStock: number;
  reorderLevel: number;
  targetMaxStock?: number | null;
  unitCostLkr: number;
  supplierId?: string;
  storageLocation: string;
  notes?: string;
  status?: PackagingMaterialStatus;
}

export interface NormalizedMaterialInput {
  name: string;
  sku: string;
  normalizedSku: string;
  categoryId: string;
  description: string;
  unit: PackagingUnit;
  openingStock: number;
  minimumStock: number;
  reorderLevel: number;
  targetMaxStock?: number;
  unitCostLkr: number;
  supplierId?: string;
  storageLocation: string;
  notes: string;
  status: PackagingMaterialStatus;
}

export function validatePackagingMaterialInput(
  input: MaterialInputPayload,
  options: { isEdit?: boolean } = {}
): { ok: true; value: NormalizedMaterialInput } | { ok: false; error: string } {
  const name = (input.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 140) {
    return { ok: false, error: 'Material name must be between 2 and 140 characters.' };
  }

  const rawSku = (input.sku || '').trim();
  const normalizedSku = normalizePackagingSku(rawSku);
  if (!/^[A-Z0-9][A-Z0-9_-]{1,47}$/.test(normalizedSku)) {
    return {
      ok: false,
      error: 'Material Code / SKU must be 2–48 characters using letters, numbers, hyphens, or underscores.',
    };
  }

  const categoryId = (input.categoryId || '').trim();
  if (!categoryId || !/^[a-zA-Z0-9_-]{1,128}$/.test(categoryId)) {
    return { ok: false, error: 'Please select a valid packaging category.' };
  }

  if (!PACKAGING_UNIT_SET.has(input.unit)) {
    return { ok: false, error: 'Please select a valid unit of measurement.' };
  }

  const minCheck = validateUnitQuantityPrecision(input.minimumStock ?? 0, input.unit, 'Minimum Stock', {
    allowZero: true,
  });
  if (!minCheck.ok) return minCheck;

  const reorderCheck = validateUnitQuantityPrecision(
    input.reorderLevel ?? 0,
    input.unit,
    'Reorder Level',
    { allowZero: true }
  );
  if (!reorderCheck.ok) return reorderCheck;

  if (reorderCheck.value < minCheck.value) {
    return {
      ok: false,
      error: 'Reorder Level must be greater than or equal to Minimum Stock.',
    };
  }

  let targetMaxStock: number | undefined;
  if (input.targetMaxStock !== undefined && input.targetMaxStock !== null && String(input.targetMaxStock).trim() !== '') {
    const maxCheck = validateUnitQuantityPrecision(
      input.targetMaxStock,
      input.unit,
      'Maximum / Target Stock',
      { allowZero: false }
    );
    if (!maxCheck.ok) return maxCheck;
    if (maxCheck.value < reorderCheck.value) {
      return {
        ok: false,
        error: 'Maximum / Target Stock must be greater than or equal to Reorder Level.',
      };
    }
    targetMaxStock = maxCheck.value;
  }

  let openingStock = 0;
  if (!options.isEdit) {
    const openCheck = validateUnitQuantityPrecision(
      input.openingStock ?? 0,
      input.unit,
      'Opening Stock',
      { allowZero: true }
    );
    if (!openCheck.ok) return openCheck;
    openingStock = openCheck.value;
  }

  const rawCost = Number(input.unitCostLkr);
  if (!Number.isFinite(rawCost) || rawCost < 0 || rawCost > 100_000_000) {
    return { ok: false, error: 'Unit Cost (LKR) must be zero or a positive amount.' };
  }
  const unitCostLkr = roundCurrencyLkr(rawCost);

  const storageLocation = (input.storageLocation || '').trim().replace(/\s+/g, ' ');
  if (storageLocation.length < 1 || storageLocation.length > 120) {
    return { ok: false, error: 'Storage Location is required (up to 120 characters).' };
  }

  const supplierId = (input.supplierId || '').trim() || undefined;
  if (supplierId && !/^[a-zA-Z0-9_-]{1,128}$/.test(supplierId)) {
    return { ok: false, error: 'Invalid supplier reference ID.' };
  }

  const status: PackagingMaterialStatus =
    input.status === 'inactive' ? 'inactive' : 'active';

  return {
    ok: true,
    value: {
      name,
      sku: normalizedSku,
      normalizedSku,
      categoryId,
      description: (input.description || '').trim().slice(0, 500),
      unit: input.unit,
      openingStock,
      minimumStock: minCheck.value,
      reorderLevel: reorderCheck.value,
      targetMaxStock,
      unitCostLkr,
      supplierId,
      storageLocation,
      notes: (input.notes || '').trim().slice(0, 600),
      status,
    },
  };
}

export interface StockReceivingInputPayload {
  materialId: string;
  quantity: number;
  unit: PackagingUnit;
  unitCostLkr: number;
  supplierId?: string;
  supplierReference?: string;
  receivedDate: string;
  storageLocation?: string;
  notes?: string;
  idempotencyKey: string;
}

export function validateStockReceivingInput(
  input: StockReceivingInputPayload,
  material: Pick<PackagingMaterialRecord, 'id' | 'unit' | 'status' | 'storageLocation'>
):
  | {
      ok: true;
      value: {
        materialId: string;
        quantity: number;
        unit: PackagingUnit;
        unitCostLkr: number;
        supplierId?: string;
        supplierReference: string;
        receivedDate: string;
        storageLocation: string;
        notes: string;
        idempotencyKey: string;
      };
    }
  | { ok: false; error: string } {
  if (material.status !== 'active') {
    return {
      ok: false,
      error: 'Cannot receive stock for an inactive packaging material. Activate the material first.',
    };
  }
  if (input.unit !== material.unit) {
    return {
      ok: false,
      error: `Unit mismatch: material "${material.id}" uses "${material.unit}", not "${input.unit}".`,
    };
  }
  const qtyCheck = validateUnitQuantityPrecision(input.quantity, material.unit, 'Received Quantity', {
    allowZero: false,
  });
  if (!qtyCheck.ok) return qtyCheck;

  const rawCost = Number(input.unitCostLkr);
  if (!Number.isFinite(rawCost) || rawCost < 0 || rawCost > 100_000_000) {
    return { ok: false, error: 'Unit Cost (LKR) must be zero or a positive amount.' };
  }

  const receivedDate = (input.receivedDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedDate)) {
    return { ok: false, error: 'Received Date must be formatted as YYYY-MM-DD.' };
  }

  const idempotencyKey = (input.idempotencyKey || '').trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return { ok: false, error: 'Valid request idempotency key is required.' };
  }

  const supplierId = (input.supplierId || '').trim() || undefined;
  if (supplierId && !/^[a-zA-Z0-9_-]{1,128}$/.test(supplierId)) {
    return { ok: false, error: 'Invalid supplier reference ID.' };
  }

  const storageLocation =
    (input.storageLocation || '').trim().replace(/\s+/g, ' ').slice(0, 120) ||
    material.storageLocation;

  return {
    ok: true,
    value: {
      materialId: material.id,
      quantity: qtyCheck.value,
      unit: material.unit,
      unitCostLkr: roundCurrencyLkr(rawCost),
      supplierId,
      supplierReference: (input.supplierReference || '').trim().slice(0, 100),
      receivedDate,
      storageLocation,
      notes: (input.notes || '').trim().slice(0, 500),
      idempotencyKey,
    },
  };
}

export interface StockAdjustmentInputPayload {
  materialId: string;
  adjustmentType: PackagingAdjustmentType;
  direction?: 'increase' | 'decrease';
  quantity: number;
  unit: PackagingUnit;
  adjustmentDate: string;
  reason: string;
  referenceNumber?: string;
  notes?: string;
  idempotencyKey: string;
}

export interface ComputedAdjustmentPlan {
  materialId: string;
  adjustmentType: PackagingAdjustmentType;
  previousBalance: number;
  newBalance: number;
  quantityIn: number;
  quantityOut: number;
  unitCostLkr: number;
  movementTotalValueLkr: number;
  newTotalInventoryValueLkr: number;
  adjustmentDate: string;
  reason: string;
  referenceNumber: string;
  notes: string;
  idempotencyKey: string;
}

export function validateAndPlanStockAdjustment(
  input: StockAdjustmentInputPayload,
  material: Pick<
    PackagingMaterialRecord,
    'id' | 'unit' | 'status' | 'currentStock' | 'unitCostLkr' | 'totalInventoryValueLkr'
  >
): { ok: true; value: ComputedAdjustmentPlan } | { ok: false; error: string } {
  if (material.status !== 'active') {
    return {
      ok: false,
      error: 'Cannot adjust stock for an inactive packaging material. Activate the material first.',
    };
  }
  if (input.unit !== material.unit) {
    return {
      ok: false,
      error: `Unit mismatch: material uses "${material.unit}", not "${input.unit}".`,
    };
  }

  const validTypes = new Set<PackagingAdjustmentType>(
    PACKAGING_ADJUSTMENT_TYPES.map((t) => t.value)
  );
  if (!validTypes.has(input.adjustmentType)) {
    return { ok: false, error: 'Unsupported stock adjustment type.' };
  }

  const reason = (input.reason || '').trim().replace(/\s+/g, ' ');
  if (reason.length < 3 || reason.length > 300) {
    return { ok: false, error: 'Adjustment reason is required (3 to 300 characters).' };
  }

  const adjustmentDate = (input.adjustmentDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(adjustmentDate)) {
    return { ok: false, error: 'Adjustment Date must be formatted as YYYY-MM-DD.' };
  }

  const idempotencyKey = (input.idempotencyKey || '').trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return { ok: false, error: 'Valid request idempotency key is required.' };
  }

  const prevBalance = roundPackagingQty(material.currentStock, material.unit);
  const unitCostLkr = roundCurrencyLkr(material.unitCostLkr);
  const prevTotalValue = roundCurrencyLkr(
    Number.isFinite(material.totalInventoryValueLkr)
      ? material.totalInventoryValueLkr
      : prevBalance * unitCostLkr
  );

  let quantityIn = 0;
  let quantityOut = 0;

  if (input.adjustmentType === 'physical_count_correction') {
    const countCheck = validateUnitQuantityPrecision(
      input.quantity,
      material.unit,
      'Physical Counted Stock',
      { allowZero: true }
    );
    if (!countCheck.ok) return countCheck;
    const delta = roundPackagingQty(countCheck.value - prevBalance, material.unit);
    if (delta === 0) {
      return {
        ok: false,
        error: 'Physical counted stock already matches current recorded stock balance.',
      };
    }
    if (delta > 0) {
      quantityIn = delta;
    } else {
      quantityOut = Math.abs(delta);
    }
  } else {
    const qtyCheck = validateUnitQuantityPrecision(
      input.quantity,
      material.unit,
      'Adjustment Quantity',
      { allowZero: false }
    );
    if (!qtyCheck.ok) return qtyCheck;

    const isDecreaseType =
      input.adjustmentType === 'decrease_adjustment' ||
      input.adjustmentType === 'damaged_material' ||
      input.adjustmentType === 'expired_unusable' ||
      (input.adjustmentType === 'other_adjustment' && input.direction === 'decrease');

    if (isDecreaseType) {
      quantityOut = qtyCheck.value;
    } else {
      quantityIn = qtyCheck.value;
    }
  }

  const newBalance = roundPackagingQty(prevBalance + quantityIn - quantityOut, material.unit);
  if (newBalance < 0) {
    return {
      ok: false,
      error: `Insufficient stock: cannot deduct ${formatPackagingQuantity(
        quantityOut,
        material.unit
      )} when current balance is ${formatPackagingQuantity(prevBalance, material.unit)}.`,
    };
  }

  const deltaQty = quantityIn > 0 ? quantityIn : quantityOut;
  const movementTotalValueLkr = roundCurrencyLkr(deltaQty * unitCostLkr);
  const newTotalInventoryValueLkr =
    newBalance === 0
      ? 0
      : quantityIn > 0
      ? roundCurrencyLkr(prevTotalValue + movementTotalValueLkr)
      : Math.max(0, roundCurrencyLkr(prevTotalValue - movementTotalValueLkr));

  return {
    ok: true,
    value: {
      materialId: material.id,
      adjustmentType: input.adjustmentType,
      previousBalance: prevBalance,
      newBalance,
      quantityIn,
      quantityOut,
      unitCostLkr,
      movementTotalValueLkr,
      newTotalInventoryValueLkr,
      adjustmentDate,
      reason,
      referenceNumber: (input.referenceNumber || '').trim().slice(0, 100),
      notes: (input.notes || '').trim().slice(0, 500),
      idempotencyKey,
    },
  };
}

export function computeReceivingValuation(params: {
  previousStock: number;
  previousUnitCostLkr: number;
  previousTotalValueLkr?: number;
  receivedQty: number;
  receivedUnitCostLkr: number;
  unit: PackagingUnit;
}): {
  previousBalance: number;
  newBalance: number;
  newUnitCostLkr: number;
  newTotalInventoryValueLkr: number;
  movementTotalValueLkr: number;
} {
  const previousBalance = roundPackagingQty(params.previousStock, params.unit);
  const previousTotal = roundCurrencyLkr(
    params.previousTotalValueLkr !== undefined
      ? params.previousTotalValueLkr
      : previousBalance * params.previousUnitCostLkr
  );
  const receivedQty = roundPackagingQty(params.receivedQty, params.unit);
  const receivedUnitCost = roundCurrencyLkr(params.receivedUnitCostLkr);
  const movementTotalValueLkr = roundCurrencyLkr(receivedQty * receivedUnitCost);
  const newBalance = roundPackagingQty(previousBalance + receivedQty, params.unit);
  const newTotalInventoryValueLkr = roundCurrencyLkr(previousTotal + movementTotalValueLkr);
  const newUnitCostLkr =
    newBalance > 0
      ? roundCurrencyLkr(newTotalInventoryValueLkr / newBalance)
      : receivedUnitCost;

  return {
    previousBalance,
    newBalance,
    newUnitCostLkr,
    newTotalInventoryValueLkr,
    movementTotalValueLkr,
  };
}

export type PackagingStockHealth = 'out_of_stock' | 'critical' | 'low' | 'healthy';

export function getPackagingStockHealth(
  material: Pick<PackagingMaterialRecord, 'currentStock' | 'minimumStock' | 'reorderLevel'>
): PackagingStockHealth {
  if (material.currentStock <= 0) return 'out_of_stock';
  if (material.currentStock <= material.minimumStock) return 'critical';
  if (material.currentStock <= material.reorderLevel) return 'low';
  return 'healthy';
}

export function reconcileMaterialBalance(
  movements: Array<Pick<PackagingMovementRecord, 'quantityIn' | 'quantityOut' | 'unitSnapshot'>>,
  unit: PackagingUnit
): {
  totalIn: number;
  totalOut: number;
  netBalance: number;
} {
  let totalIn = 0;
  let totalOut = 0;
  for (const m of movements) {
    totalIn += Number(m.quantityIn || 0);
    totalOut += Number(m.quantityOut || 0);
  }
  const roundedIn = roundPackagingQty(totalIn, unit);
  const roundedOut = roundPackagingQty(totalOut, unit);
  return {
    totalIn: roundedIn,
    totalOut: roundedOut,
    netBalance: roundPackagingQty(roundedIn - roundedOut, unit),
  };
}

export interface PackagingUnitSummaryRow {
  unit: PackagingUnit;
  label: string;
  materialCount: number;
  totalQuantity: number;
  totalValueLkr: number;
}

export interface PackagingDashboardMetrics {
  activeMaterialCount: number;
  inactiveMaterialCount: number;
  totalCategoryCount: number;
  activeCategoryCount: number;
  totalInventoryValueLkr: number;
  outOfStockCount: number;
  lowStockCount: number;
  reorderAttentionMaterials: PackagingMaterialRecord[];
  receivedTransactionsThisMonth: number;
  receivedValueThisMonthLkr: number;
  adjustmentTransactionsThisMonth: number;
  unitBreakdown: PackagingUnitSummaryRow[];
}

export function computePackagingDashboardMetrics(
  materials: PackagingMaterialRecord[],
  categories: PackagingCategoryRecord[],
  movements: PackagingMovementRecord[],
  referenceDate = new Date()
): PackagingDashboardMetrics {
  const monthPrefix = `${referenceDate.getFullYear()}-${String(
    referenceDate.getMonth() + 1
  ).padStart(2, '0')}`;

  const activeMaterials = materials.filter((m) => m.status === 'active');
  const inactiveMaterials = materials.filter((m) => m.status === 'inactive');

  let totalInventoryValueLkr = 0;
  let outOfStockCount = 0;
  const reorderAttentionMaterials: PackagingMaterialRecord[] = [];
  const byUnit = new Map<PackagingUnit, PackagingUnitSummaryRow>();

  for (const mat of activeMaterials) {
    const val = roundCurrencyLkr(
      Number.isFinite(mat.totalInventoryValueLkr)
        ? mat.totalInventoryValueLkr
        : mat.currentStock * mat.unitCostLkr
    );
    totalInventoryValueLkr += val;

    const health = getPackagingStockHealth(mat);
    if (health === 'out_of_stock') {
      outOfStockCount += 1;
    }
    if (health === 'out_of_stock' || health === 'critical' || health === 'low') {
      reorderAttentionMaterials.push(mat);
    }

    const existingUnit = byUnit.get(mat.unit);
    if (existingUnit) {
      existingUnit.materialCount += 1;
      existingUnit.totalQuantity = roundPackagingQty(
        existingUnit.totalQuantity + mat.currentStock,
        mat.unit
      );
      existingUnit.totalValueLkr = roundCurrencyLkr(existingUnit.totalValueLkr + val);
    } else {
      byUnit.set(mat.unit, {
        unit: mat.unit,
        label: getPackagingUnitMeta(mat.unit).label,
        materialCount: 1,
        totalQuantity: roundPackagingQty(mat.currentStock, mat.unit),
        totalValueLkr: val,
      });
    }
  }

  reorderAttentionMaterials.sort((a, b) => {
    const rank = (m: PackagingMaterialRecord) => {
      const h = getPackagingStockHealth(m);
      return h === 'out_of_stock' ? 0 : h === 'critical' ? 1 : 2;
    };
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return a.name.localeCompare(b.name);
  });

  let receivedTransactionsThisMonth = 0;
  let receivedValueThisMonthLkr = 0;
  let adjustmentTransactionsThisMonth = 0;

  const adjustmentTypes = new Set<string>([
    'increase_adjustment',
    'decrease_adjustment',
    'physical_count_correction',
    'damaged_material',
    'expired_unusable',
    'other_adjustment',
  ]);

  for (const mov of movements) {
    const movMonth = (mov.transactionDate || mov.createdAt || '').slice(0, 7);
    if (movMonth !== monthPrefix) continue;
    if (mov.movementType === 'stock_receive') {
      receivedTransactionsThisMonth += 1;
      receivedValueThisMonthLkr += Number(mov.totalValueLkr || 0);
    } else if (adjustmentTypes.has(mov.movementType)) {
      adjustmentTransactionsThisMonth += 1;
    }
  }

  return {
    activeMaterialCount: activeMaterials.length,
    inactiveMaterialCount: inactiveMaterials.length,
    totalCategoryCount: categories.length,
    activeCategoryCount: categories.filter((c) => c.active).length,
    totalInventoryValueLkr: roundCurrencyLkr(totalInventoryValueLkr),
    outOfStockCount,
    lowStockCount: reorderAttentionMaterials.length,
    reorderAttentionMaterials,
    receivedTransactionsThisMonth,
    receivedValueThisMonthLkr: roundCurrencyLkr(receivedValueThisMonthLkr),
    adjustmentTransactionsThisMonth,
    unitBreakdown: Array.from(byUnit.values()),
  };
}

export function generatePackagingMovementNumber(prefix = 'PMV', date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}
