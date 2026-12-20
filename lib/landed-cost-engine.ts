import {
  LandedCostAllocationMethod,
  LandedCostAllocationShare,
  LandedCostCalculationSnapshot,
  LandedCostCustomCategory,
  LandedCostDocumentRef,
  LandedCostExpenseAllocation,
  LandedCostExpenseGroup,
  LandedCostExpenseLine,
  LandedCostProductBreakdown,
  LandedCostShipmentItem,
  LandedCostShippingMethod,
} from './types';

export interface BuiltInLandedCostCategory {
  id: string;
  group: LandedCostExpenseGroup;
  label: string;
  description: string;
  defaultAllocationMethod: LandedCostAllocationMethod;
}

/**
 * Standard cost categories only — zero assumed tax rates or customs percentages.
 * Users must enter and verify every rate and charge explicitly.
 */
export const DEFAULT_LANDED_COST_CATEGORIES: readonly BuiltInLandedCostCategory[] = [
  // International Costs
  {
    id: 'intl_freight',
    group: 'international',
    label: 'International Shipping / Freight',
    description: 'Air or sea freight charged by overseas forwarder or carrier.',
    defaultAllocationMethod: 'weight',
  },
  {
    id: 'intl_insurance',
    group: 'international',
    label: 'Cargo Insurance',
    description: 'Transit marine or air cargo insurance premium.',
    defaultAllocationMethod: 'value',
  },
  {
    id: 'intl_export_handling',
    group: 'international',
    label: 'Export Handling & Documentation',
    description: 'Origin export clearance, bill of lading, and supplier packing fees.',
    defaultAllocationMethod: 'value',
  },
  {
    id: 'intl_other',
    group: 'international',
    label: 'Other Overseas Charges',
    description: 'Bank TT wire charges, inspection, or misc overseas charges.',
    defaultAllocationMethod: 'value',
  },
  // Import Costs (User-entered verified amounts — never invented rates)
  {
    id: 'imp_customs_duty',
    group: 'import',
    label: 'Customs Duty',
    description: 'Assessed Sri Lanka Customs duty entered from official CusDec.',
    defaultAllocationMethod: 'value',
  },
  {
    id: 'imp_taxes_levies',
    group: 'import',
    label: 'Import Taxes & Levies',
    description: 'Verified VAT, PAL, SSCL, CESS, or other assessed import levies.',
    defaultAllocationMethod: 'value',
  },
  {
    id: 'imp_clearance',
    group: 'import',
    label: 'Customs Clearance & Wharfage',
    description: 'Customs house agent (CHA) fees and clearance service charges.',
    defaultAllocationMethod: 'value',
  },
  {
    id: 'imp_port_terminal',
    group: 'import',
    label: 'Port & Terminal Charges',
    description: 'SLPA/terminal handling (THC), DO fees, storage, or demurrage.',
    defaultAllocationMethod: 'volume',
  },
  // Local Costs
  {
    id: 'loc_transport',
    group: 'local',
    label: 'Local Transportation',
    description: 'Inland trucking/delivery from port or airport to warehouse.',
    defaultAllocationMethod: 'weight',
  },
  {
    id: 'loc_warehouse',
    group: 'local',
    label: 'Handling & Warehouse Charges',
    description: 'Unloading, labor, sorting, and warehouse receiving expenses.',
    defaultAllocationMethod: 'quantity',
  },
  {
    id: 'loc_other',
    group: 'local',
    label: 'Other Additional Expenses',
    description: 'Any other verified shipment-level local charge.',
    defaultAllocationMethod: 'value',
  },
] as const;

export const SUPPORTED_SHIPMENT_CURRENCIES = [
  'KRW',
  'USD',
  'EUR',
  'GBP',
  'SGD',
  'JPY',
  'CNY',
  'AUD',
  'LKR',
] as const;

export const EXPENSE_GROUP_LABELS: Record<LandedCostExpenseGroup, string> = {
  international: 'International Costs',
  import: 'Import Costs',
  local: 'Local Costs',
  custom: 'Custom Categories',
};

export const ALLOCATION_METHOD_LABELS: Record<LandedCostAllocationMethod, string> = {
  quantity: 'By Product Quantity',
  value: 'By Product Purchase Value',
  weight: 'By Weight (kg)',
  volume: 'By Volume (CBM)',
};

export const SHIPPING_METHOD_LABELS: Record<LandedCostShippingMethod, string> = {
  sea_freight: 'Sea Freight',
  air_freight: 'Air Freight',
  courier: 'Express Courier',
  local: 'Local Transport',
};

export const VALID_EXPENSE_GROUPS: ReadonlySet<string> = new Set([
  'international',
  'import',
  'local',
  'custom',
]);

export const VALID_ALLOCATION_METHODS: ReadonlySet<string> = new Set([
  'quantity',
  'value',
  'weight',
  'volume',
]);

export const VALID_SHIPPING_METHODS: ReadonlySet<string> = new Set([
  'sea_freight',
  'air_freight',
  'courier',
  'local',
]);

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export function toCents(value: number): number {
  return Math.round((value + (value >= 0 ? Number.EPSILON : -Number.EPSILON)) * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function isValidCurrencyCode(raw: string): boolean {
  return /^[A-Z]{3,10}$/.test(raw);
}

export function isSafeDocumentUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function convertToLkr(amountForeign: number, currency: string, exchangeRateToLkr: number): number {
  if (!Number.isFinite(amountForeign) || amountForeign < 0) {
    throw new Error('Amount must be a valid non-negative number.');
  }
  const normalizedCurrency = currency.trim().toUpperCase();
  if (!isValidCurrencyCode(normalizedCurrency)) {
    throw new Error(`Invalid currency code "${currency}".`);
  }
  const effectiveRate = normalizedCurrency === 'LKR' ? 1 : exchangeRateToLkr;
  if (!Number.isFinite(effectiveRate) || effectiveRate <= 0) {
    throw new Error(`Exchange rate for ${normalizedCurrency} must be greater than zero.`);
  }
  return fromCents(toCents(amountForeign * effectiveRate));
}

/**
 * Largest Remainder (Hamilton) method operating strictly in integer cents (0.01 LKR).
 * Guarantees that sum(allocatedCents) === totalCents exactly with zero rounding drift.
 */
export function allocateCentsByWeights(
  totalCents: number,
  weights: number[]
): { allocatedCents: number[]; roundingAdjustmentCents: number } {
  if (!Number.isFinite(totalCents) || !Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('Expense amount in cents must be a non-negative integer.');
  }
  if (weights.length === 0) {
    throw new Error('Cannot allocate an expense with no shipment products.');
  }
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
    throw new Error('Allocation basis total must be greater than zero.');
  }

  const exactShares = weights.map((w, idx) => {
    const raw = (totalCents * w) / totalWeight;
    const floor = Math.floor(raw);
    return {
      idx,
      floor,
      remainder: raw - floor,
      weight: w,
    };
  });

  const floorSum = exactShares.reduce((acc, s) => acc + s.floor, 0);
  const leftover = totalCents - floorSum;

  const ranked = [...exactShares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.idx - b.idx;
  });

  const allocatedCents = exactShares.map((s) => s.floor);
  for (let i = 0; i < leftover; i++) {
    allocatedCents[ranked[i].idx] += 1;
  }

  return {
    allocatedCents,
    roundingAdjustmentCents: leftover,
  };
}

export interface CalculateLandedCostInput {
  currency: string;
  exchangeRateToLkr: number;
  items: LandedCostShipmentItem[];
  expenses: Array<{
    expenseId: string;
    group: LandedCostExpenseGroup;
    categoryId: string;
    categoryLabel: string;
    description: string;
    currency: string;
    exchangeRateToLkr: number;
    amountForeign: number;
    allocationMethod: LandedCostAllocationMethod;
    referenceNo?: string;
  }>;
  calculatedAt?: string;
}

export interface CalculateLandedCostResult {
  normalizedCurrency: string;
  normalizedExchangeRate: number;
  normalizedExpenses: LandedCostExpenseLine[];
  snapshot: LandedCostCalculationSnapshot;
}

export function calculateLandedCostSnapshot(
  input: CalculateLandedCostInput
): CalculateLandedCostResult {
  const normalizedCurrency = (input.currency || '').trim().toUpperCase();
  if (!isValidCurrencyCode(normalizedCurrency)) {
    throw new Error('Shipment currency must be a valid 3-letter ISO currency code (e.g., KRW, USD, LKR).');
  }

  const normalizedExchangeRate = normalizedCurrency === 'LKR' ? 1 : Number(input.exchangeRateToLkr);
  if (!Number.isFinite(normalizedExchangeRate) || normalizedExchangeRate <= 0 || normalizedExchangeRate > 10_000_000) {
    throw new Error(`Exchange rate to LKR for ${normalizedCurrency} must be greater than zero.`);
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Add at least one product line to calculate landed cost.');
  }
  if (input.items.length > 200) {
    throw new Error('A single shipment may contain at most 200 product lines.');
  }
  if (!Array.isArray(input.expenses) || input.expenses.length > 100) {
    throw new Error('A single shipment may contain at most 100 expense lines.');
  }

  const seenLineIds = new Set<string>();
  const seenProductVariantKeys = new Set<string>();

  const preparedItems = input.items.map((item, idx) => {
    const label = item.sku || item.productName || `Line ${idx + 1}`;
    if (!item.lineId || typeof item.lineId !== 'string') {
      throw new Error(`Missing line identifier for product "${label}".`);
    }
    if (seenLineIds.has(item.lineId)) {
      throw new Error(`Duplicate line identifier detected for "${label}".`);
    }
    seenLineIds.add(item.lineId);

    const pvKey = `${item.productId}::${item.variantId || 'default'}`;
    if (seenProductVariantKeys.has(pvKey)) {
      throw new Error(`Duplicate product/variation entry "${label}". Combine quantities onto a single line.`);
    }
    seenProductVariantKeys.add(pvKey);

    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Quantity for "${label}" must be greater than zero.`);
    }
    const unitPriceForeign = Number(item.unitPriceForeign);
    if (!Number.isFinite(unitPriceForeign) || unitPriceForeign < 0) {
      throw new Error(`Unit purchase price for "${label}" cannot be negative.`);
    }

    const unitWeightKg =
      item.unitWeightKg === undefined || item.unitWeightKg === null
        ? undefined
        : Number(item.unitWeightKg);
    if (unitWeightKg !== undefined && (!Number.isFinite(unitWeightKg) || unitWeightKg < 0)) {
      throw new Error(`Unit weight for "${label}" must be a non-negative number.`);
    }

    const unitVolumeCbm =
      item.unitVolumeCbm === undefined || item.unitVolumeCbm === null
        ? undefined
        : Number(item.unitVolumeCbm);
    if (unitVolumeCbm !== undefined && (!Number.isFinite(unitVolumeCbm) || unitVolumeCbm < 0)) {
      throw new Error(`Unit volume for "${label}" must be a non-negative number.`);
    }

    const linePurchaseForeign = round2(qty * unitPriceForeign);
    const linePurchaseCents = toCents(qty * unitPriceForeign * normalizedExchangeRate);
    const lineWeightKg = unitWeightKg !== undefined ? round4(qty * unitWeightKg) : 0;
    const lineVolumeCbm = unitVolumeCbm !== undefined ? round4(qty * unitVolumeCbm) : 0;

    return {
      item,
      label,
      qty,
      unitPriceForeign,
      unitWeightKg,
      unitVolumeCbm,
      linePurchaseForeign,
      linePurchaseCents,
      lineWeightKg,
      lineVolumeCbm,
    };
  });

  const totalQuantity = preparedItems.reduce((acc, p) => acc + p.qty, 0);
  const totalWeightKg = round4(preparedItems.reduce((acc, p) => acc + p.lineWeightKg, 0));
  const totalVolumeCbm = round4(preparedItems.reduce((acc, p) => acc + p.lineVolumeCbm, 0));
  const totalPurchaseForeign = round2(preparedItems.reduce((acc, p) => acc + p.linePurchaseForeign, 0));
  const totalPurchaseCents = preparedItems.reduce((acc, p) => acc + p.linePurchaseCents, 0);

  if (totalQuantity <= 0) {
    throw new Error('Total shipment quantity must be greater than zero.');
  }

  // Per-line accumulators in integer cents for exact totals
  const intlCents = preparedItems.map(() => 0);
  const importCents = preparedItems.map(() => 0);
  const localCents = preparedItems.map(() => 0);
  const customCents = preparedItems.map(() => 0);

  let totalIntlCents = 0;
  let totalImportCents = 0;
  let totalLocalCents = 0;
  let totalCustomCents = 0;

  const normalizedExpenses: LandedCostExpenseLine[] = [];
  const expenseAllocations: LandedCostExpenseAllocation[] = [];
  const seenExpenseIds = new Set<string>();

  for (let i = 0; i < input.expenses.length; i++) {
    const exp = input.expenses[i];
    const expLabel = exp.categoryLabel || exp.description || `Expense ${i + 1}`;
    if (!exp.expenseId || seenExpenseIds.has(exp.expenseId)) {
      throw new Error(`Invalid or duplicate expense identifier for "${expLabel}".`);
    }
    seenExpenseIds.add(exp.expenseId);

    if (!VALID_EXPENSE_GROUPS.has(exp.group)) {
      throw new Error(`Invalid cost group for "${expLabel}".`);
    }
    if (!VALID_ALLOCATION_METHODS.has(exp.allocationMethod)) {
      throw new Error(`Invalid allocation method for "${expLabel}".`);
    }

    const expCurrency = (exp.currency || normalizedCurrency).trim().toUpperCase();
    if (!isValidCurrencyCode(expCurrency)) {
      throw new Error(`Invalid currency code "${expCurrency}" on expense "${expLabel}".`);
    }
    const expRate =
      expCurrency === 'LKR'
        ? 1
        : Number(exp.exchangeRateToLkr || (expCurrency === normalizedCurrency ? normalizedExchangeRate : 0));
    if (!Number.isFinite(expRate) || expRate <= 0 || expRate > 10_000_000) {
      throw new Error(`Exchange rate to LKR for expense "${expLabel}" (${expCurrency}) must be greater than zero.`);
    }

    const amountForeign = Number(exp.amountForeign);
    if (!Number.isFinite(amountForeign) || amountForeign < 0) {
      throw new Error(`Expense amount for "${expLabel}" cannot be negative.`);
    }

    const amountLkrCents = toCents(amountForeign * expRate);
    const amountLkr = fromCents(amountLkrCents);

    normalizedExpenses.push({
      expenseId: exp.expenseId,
      group: exp.group,
      categoryId: exp.categoryId,
      categoryLabel: exp.categoryLabel,
      description: exp.description,
      currency: expCurrency,
      exchangeRateToLkr: expRate,
      amountForeign: round2(amountForeign),
      amountLkr,
      allocationMethod: exp.allocationMethod,
      ...(exp.referenceNo ? { referenceNo: exp.referenceNo } : {}),
    });

    // Determine basis weights
    let basisWeights: number[];
    if (exp.allocationMethod === 'quantity') {
      basisWeights = preparedItems.map((p) => p.qty);
    } else if (exp.allocationMethod === 'value') {
      if (totalPurchaseCents <= 0) {
        throw new Error(
          `Cannot allocate "${expLabel}" by purchase value because total product purchase value is zero.`
        );
      }
      basisWeights = preparedItems.map((p) => p.linePurchaseCents);
    } else if (exp.allocationMethod === 'weight') {
      if (preparedItems.some((p) => !p.unitWeightKg || p.unitWeightKg <= 0) || totalWeightKg <= 0) {
        throw new Error(
          `Cannot allocate "${expLabel}" by weight: every product line must have a unit weight (kg) greater than zero.`
        );
      }
      basisWeights = preparedItems.map((p) => p.lineWeightKg);
    } else {
      if (preparedItems.some((p) => !p.unitVolumeCbm || p.unitVolumeCbm <= 0) || totalVolumeCbm <= 0) {
        throw new Error(
          `Cannot allocate "${expLabel}" by volume: every product line must have a unit volume (CBM) greater than zero.`
        );
      }
      basisWeights = preparedItems.map((p) => p.lineVolumeCbm);
    }

    const basisTotal = basisWeights.reduce((acc, w) => acc + w, 0);
    const { allocatedCents, roundingAdjustmentCents } = allocateCentsByWeights(
      amountLkrCents,
      basisWeights
    );

    const shares: LandedCostAllocationShare[] = preparedItems.map((p, idx) => {
      const shareCents = allocatedCents[idx];
      if (exp.group === 'international') intlCents[idx] += shareCents;
      else if (exp.group === 'import') importCents[idx] += shareCents;
      else if (exp.group === 'local') localCents[idx] += shareCents;
      else customCents[idx] += shareCents;

      return {
        lineId: p.item.lineId,
        productId: p.item.productId,
        sku: p.item.sku,
        productName: p.item.productName,
        ...(p.item.variantLabel ? { variantLabel: p.item.variantLabel } : {}),
        basisValue:
          exp.allocationMethod === 'value'
            ? fromCents(basisWeights[idx])
            : round4(basisWeights[idx]),
        basisTotal:
          exp.allocationMethod === 'value' ? fromCents(basisTotal) : round4(basisTotal),
        sharePercent: basisTotal > 0 ? round4((basisWeights[idx] / basisTotal) * 100) : 0,
        allocatedLkr: fromCents(shareCents),
      };
    });

    if (exp.group === 'international') totalIntlCents += amountLkrCents;
    else if (exp.group === 'import') totalImportCents += amountLkrCents;
    else if (exp.group === 'local') totalLocalCents += amountLkrCents;
    else totalCustomCents += amountLkrCents;

    expenseAllocations.push({
      expenseId: exp.expenseId,
      group: exp.group,
      categoryId: exp.categoryId,
      categoryLabel: exp.categoryLabel,
      description: exp.description,
      allocationMethod: exp.allocationMethod,
      originalAmountLkr: amountLkr,
      allocatedTotalLkr: fromCents(allocatedCents.reduce((acc, c) => acc + c, 0)),
      roundingAdjustmentLkr: fromCents(roundingAdjustmentCents),
      shares,
    });
  }

  const totalExpensesCents = totalIntlCents + totalImportCents + totalLocalCents + totalCustomCents;
  const totalLandedCents = totalPurchaseCents + totalExpensesCents;

  const productBreakdowns: LandedCostProductBreakdown[] = preparedItems.map((p, idx) => {
    const lineOverheadCents = intlCents[idx] + importCents[idx] + localCents[idx] + customCents[idx];
    const lineLandedCents = p.linePurchaseCents + lineOverheadCents;
    const linePurchaseLkr = fromCents(p.linePurchaseCents);
    const allocatedOverheadLkr = fromCents(lineOverheadCents);
    const totalLandedCostLkr = fromCents(lineLandedCents);

    return {
      lineId: p.item.lineId,
      productId: p.item.productId,
      productName: p.item.productName,
      sku: p.item.sku,
      ...(p.item.variantId ? { variantId: p.item.variantId } : {}),
      ...(p.item.variantLabel ? { variantLabel: p.item.variantLabel } : {}),
      quantity: p.qty,
      unitPriceForeign: round4(p.unitPriceForeign),
      linePurchaseForeign: p.linePurchaseForeign,
      linePurchaseLkr,
      ...(p.unitWeightKg !== undefined ? { unitWeightKg: round4(p.unitWeightKg) } : {}),
      lineWeightKg: p.lineWeightKg,
      ...(p.unitVolumeCbm !== undefined ? { unitVolumeCbm: round4(p.unitVolumeCbm) } : {}),
      lineVolumeCbm: p.lineVolumeCbm,
      allocatedInternationalLkr: fromCents(intlCents[idx]),
      allocatedImportLkr: fromCents(importCents[idx]),
      allocatedLocalLkr: fromCents(localCents[idx]),
      allocatedCustomLkr: fromCents(customCents[idx]),
      allocatedOverheadLkr,
      totalLandedCostLkr,
      landedCostPerUnitLkr: round2(totalLandedCostLkr / p.qty),
      overheadPerUnitLkr: round2(allocatedOverheadLkr / p.qty),
      upliftPercent: p.linePurchaseCents > 0 ? round2((lineOverheadCents / p.linePurchaseCents) * 100) : 0,
    };
  });

  const snapshot: LandedCostCalculationSnapshot = {
    baseCurrency: normalizedCurrency,
    exchangeRateToLkr: normalizedExchangeRate,
    totalQuantity: round4(totalQuantity),
    totalWeightKg,
    totalVolumeCbm,
    totalProductPurchaseForeign: totalPurchaseForeign,
    totalProductPurchaseLkr: fromCents(totalPurchaseCents),
    totalInternationalLkr: fromCents(totalIntlCents),
    totalImportLkr: fromCents(totalImportCents),
    totalLocalLkr: fromCents(totalLocalCents),
    totalCustomLkr: fromCents(totalCustomCents),
    totalShipmentExpensesLkr: fromCents(totalExpensesCents),
    totalLandedCostLkr: fromCents(totalLandedCents),
    overheadRatioPercent:
      totalPurchaseCents > 0 ? round2((totalExpensesCents / totalPurchaseCents) * 100) : 0,
    expenseAllocations,
    productBreakdowns,
    calculatedAt: input.calculatedAt || new Date().toISOString(),
  };

  return {
    normalizedCurrency,
    normalizedExchangeRate,
    normalizedExpenses,
    snapshot,
  };
}

export function mergeAvailableCategories(
  customCategories: LandedCostCustomCategory[]
): Array<{
  id: string;
  group: LandedCostExpenseGroup;
  label: string;
  description?: string;
  defaultAllocationMethod: LandedCostAllocationMethod;
  isCustom: boolean;
  active: boolean;
}> {
  const builtIn = DEFAULT_LANDED_COST_CATEGORIES.map((c) => ({
    ...c,
    isCustom: false,
    active: true,
  }));
  const custom = customCategories.map((c) => ({
    id: c.id,
    group: c.group,
    label: c.label,
    description: c.description,
    defaultAllocationMethod: c.defaultAllocationMethod,
    isCustom: true,
    active: c.active,
  }));
  return [...builtIn, ...custom];
}

export function sanitizeDocumentRefs(raw: unknown): LandedCostDocumentRef[] {
  if (!Array.isArray(raw)) return [];
  const out: LandedCostDocumentRef[] = [];
  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const entry = raw[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== 'object') continue;
    const url = String(entry.url || '').trim();
    const label = String(entry.label || '').trim().slice(0, 120);
    if (!label || !url) continue;
    if (!isSafeDocumentUrl(url)) {
      throw new Error(`Invalid supporting document URL for "${label}". Use an https:// or http:// link.`);
    }
    const id = String(entry.id || `doc_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    out.push({ id, label, url: url.slice(0, 500) });
  }
  return out;
}

export function formatLkr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `LKR ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function isEditableShipmentStatus(status: string): boolean {
  return status !== 'finalized' && status !== 'cancelled';
}

export const SHIPMENT_STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  draft: { label: 'Draft', className: 'bg-[#f5f7f5] text-[#4a554a] border-[#e6ebe6]' },
  in_transit: { label: 'In Transit', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  customs_clearance: { label: 'Customs Clearance', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  received: { label: 'Received', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  finalized: { label: 'Finalized (Locked)', className: 'bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]' },
  cancelled: { label: 'Cancelled', className: 'bg-[#ffdad6]/50 text-[#ba1a1a] border-[#ba1a1a]/30' },
};

export const VALID_EDITABLE_SHIPMENT_STATUSES: ReadonlySet<string> = new Set<string>([
  'draft',
  'in_transit',
  'customs_clearance',
  'received',
]);

export function sanitizeShippingMethod(raw: unknown): LandedCostShippingMethod {
  const v = String(raw || 'sea_freight');
  return VALID_SHIPPING_METHODS.has(v) ? (v as LandedCostShippingMethod) : 'sea_freight';
}
