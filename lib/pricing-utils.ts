import {
  BulkPriceTier,
  CustomerClassification,
  PricingRequestMode,
  PricingType,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
  VariantPricingOverride,
} from './types';
import {
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
} from './variations';

export interface WholesaleValidationResult {
  valid: boolean;
  errors: string[];
  normalizedPrice: number;
  normalizedMinQty: number;
}

export interface BulkValidationResult {
  valid: boolean;
  errors: string[];
  normalizedTiers: BulkPriceTier[];
}

export interface SpecialPriceValidationResult {
  valid: boolean;
  errors: string[];
  normalized: {
    specialPriceEnabled: boolean;
    specialPriceLkr: number;
    specialPriceStartDate?: string;
    specialPriceEndDate?: string;
    specialPriceLabel?: string;
  };
}

export interface QuotationReferenceValidationResult {
  valid: boolean;
  errors: string[];
  normalized: {
    quotationEnabled: boolean;
    quotationPriceLkr: number;
    quotationNotes?: string;
  };
}

export interface VariantOverridesValidationResult {
  valid: boolean;
  errors: string[];
  normalizedOverrides: Record<string, VariantPricingOverride>;
}

export interface SpecialQuotationValidationResult {
  valid: boolean;
  errors: string[];
  normalized: {
    productId: string;
    variantId: string;
    variantLabel: string;
    customerName: string;
    arrangementLabel: string;
    customerId: string;
    customerEmail: string;
    customerPhone: string;
    unitPriceLkr: number;
    minQty: number;
    validFrom: string;
    validUntil: string;
    active: boolean;
    notes: string;
  };
}

export interface EffectiveProductPricingResult {
  config: ProductPricingConfig | null;
  configScope: 'parent' | 'variant';
  wholesaleScope: 'parent' | 'variant';
  bulkScope: 'parent' | 'variant';
  specialScope: 'parent' | 'variant';
  quotationScope: 'parent' | 'variant';
}

export type ResolvedPriceOutcome =
  | {
      ok: true;
      pricingType: PricingType;
      unitPriceLkr: number;
      listUnitPriceLkr: number;
      lineTotalLkr: number;
      discountAppliedLkr: number;
      tierLabel: string;
      specialQuotationId?: string;
      eligibilityRef?: string;
      eligibilityReason?: string;
      configScope?: 'parent' | 'variant' | 'custom';
      customNegotiatedPrice?: boolean;
      variantId?: string;
      variantLabel?: string;
      sku?: string;
    }
  | {
      ok: false;
      error: string;
    };

export interface ProductFivePriceSummary {
  retailPriceLkr: number;
  wholesaleActive: boolean;
  wholesalePriceLkr: number | null;
  wholesaleMinQty: number;
  bulkActive: boolean;
  bulkTiersCount: number;
  bulkLowestPriceLkr: number | null;
  specialActive: boolean;
  specialStatus: 'active' | 'scheduled' | 'expired' | 'disabled';
  specialPriceLkr: number | null;
  specialPriceLabel?: string;
  specialPriceStartDate?: string;
  specialPriceEndDate?: string;
  quotationRefActive: boolean;
  quotationPriceLkr: number | null;
  customerQuotesCount: number;
  variantOverrideCount: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VARIANT_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function getTodayIsoDate(referenceDate?: Date): string {
  const d = referenceDate || new Date();
  return d.toISOString().slice(0, 10);
}

export function validateWholesaleConfig(input: {
  wholesaleEnabled: boolean;
  wholesalePriceLkr: number;
  wholesaleMinQty: number;
}): WholesaleValidationResult {
  const errors: string[] = [];
  const enabled = Boolean(input.wholesaleEnabled);
  const rawPrice = Number(input.wholesalePriceLkr);
  const rawMin = Number(input.wholesaleMinQty);

  const normalizedPrice = Number.isFinite(rawPrice) ? Math.round(rawPrice) : -1;
  const normalizedMinQty = Number.isFinite(rawMin) ? Math.round(rawMin) : 0;

  if (enabled) {
    if (!Number.isFinite(rawPrice) || normalizedPrice <= 0) {
      errors.push('Wholesale unit price must be greater than Rs. 0 when enabled.');
    }
    if (normalizedPrice > 100_000_000) {
      errors.push('Wholesale unit price exceeds allowed maximum.');
    }
    if (!Number.isFinite(rawMin) || !Number.isInteger(rawMin) || normalizedMinQty < 1) {
      errors.push('Wholesale minimum order quantity must be a whole number of at least 1.');
    }
    if (normalizedMinQty > 100_000) {
      errors.push('Wholesale minimum quantity cannot exceed 100,000 units.');
    }
  } else {
    if (!Number.isFinite(rawPrice) || normalizedPrice < 0) {
      errors.push('Wholesale unit price cannot be negative.');
    }
    if (!Number.isFinite(rawMin) || normalizedMinQty < 1) {
      errors.push('Wholesale minimum quantity must be at least 1.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalizedPrice: Math.max(0, normalizedPrice),
    normalizedMinQty: Math.max(1, normalizedMinQty),
  };
}

export function validateBulkTiers(
  rawTiers: Array<{
    id?: string;
    label?: string;
    minQty: number;
    maxQty: number | null | undefined;
    unitPriceLkr: number;
  }>,
  bulkEnabled: boolean
): BulkValidationResult {
  const errors: string[] = [];

  if (!Array.isArray(rawTiers)) {
    return {
      valid: false,
      errors: ['Bulk pricing tiers must be a valid list.'],
      normalizedTiers: [],
    };
  }

  if (rawTiers.length > 20) {
    errors.push('A maximum of 20 bulk pricing tiers are allowed per product.');
  }

  if (bulkEnabled && rawTiers.length === 0) {
    errors.push('Add at least one valid quantity tier before enabling Bulk Pricing.');
  }

  const cleaned: BulkPriceTier[] = [];

  rawTiers.forEach((tier, idx) => {
    const rowLabel = `Bulk Tier #${idx + 1}`;
    const minRaw = Number(tier.minQty);
    const hasMax =
      tier.maxQty !== null && tier.maxQty !== undefined && String(tier.maxQty).trim() !== '';
    const maxRaw = hasMax ? Number(tier.maxQty) : null;
    const priceRaw = Number(tier.unitPriceLkr);

    if (!Number.isFinite(minRaw) || !Number.isInteger(minRaw) || minRaw < 1) {
      errors.push(`${rowLabel}: Minimum quantity must be a whole number >= 1.`);
    }
    if (maxRaw !== null) {
      if (!Number.isFinite(maxRaw) || !Number.isInteger(maxRaw) || maxRaw < 1) {
        errors.push(
          `${rowLabel}: Maximum quantity must be a whole number >= 1 or left blank for open-ended.`
        );
      } else if (Number.isFinite(minRaw) && maxRaw < minRaw) {
        errors.push(
          `${rowLabel}: Maximum quantity (${maxRaw}) cannot be smaller than minimum quantity (${minRaw}).`
        );
      }
    }
    if (!Number.isFinite(priceRaw) || Math.round(priceRaw) <= 0) {
      errors.push(`${rowLabel}: Unit price must be greater than Rs. 0.`);
    } else if (Math.round(priceRaw) > 100_000_000) {
      errors.push(`${rowLabel}: Unit price exceeds maximum allowed limit.`);
    }

    const minQty = Number.isFinite(minRaw) ? Math.max(1, Math.round(minRaw)) : 1;
    const maxQty =
      maxRaw !== null && Number.isFinite(maxRaw) ? Math.max(minQty, Math.round(maxRaw)) : null;
    const unitPriceLkr = Number.isFinite(priceRaw) ? Math.max(0, Math.round(priceRaw)) : 0;
    const customLabel = typeof tier.label === 'string' ? tier.label.trim().slice(0, 80) : '';

    cleaned.push({
      id:
        typeof tier.id === 'string' && tier.id.trim()
          ? tier.id.trim().slice(0, 64)
          : `tier_${idx + 1}_${minQty}`,
      label: customLabel || (maxQty === null ? `${minQty}+ units` : `${minQty}–${maxQty} units`),
      minQty,
      maxQty,
      unitPriceLkr,
    });
  });

  const sorted = [...cleaned].sort((a, b) => a.minQty - b.minQty);

  const openEndedIndices = sorted
    .map((t, idx) => (t.maxQty === null ? idx : -1))
    .filter((idx) => idx !== -1);

  if (openEndedIndices.length > 1) {
    errors.push('Only the highest bulk tier may leave Maximum Quantity open-ended.');
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i];
    const next = sorted[i + 1];

    if (current.minQty === next.minQty) {
      errors.push(`Conflicting tiers share minimum quantity ${current.minQty}.`);
      continue;
    }

    if (current.maxQty === null) {
      errors.push(
        `Open-ended tier starting at ${current.minQty}+ overlaps with tier starting at ${next.minQty}.`
      );
      continue;
    }

    if (current.maxQty >= next.minQty) {
      errors.push(
        `Overlapping bulk ranges: ${current.minQty}–${current.maxQty} conflicts with tier starting at ${next.minQty}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors: Array.from(new Set(errors)),
    normalizedTiers: sorted,
  };
}

export function validateSpecialPriceConfig(input: {
  specialPriceEnabled?: boolean;
  specialPriceLkr?: number;
  specialPriceStartDate?: string;
  specialPriceEndDate?: string;
  specialPriceLabel?: string;
}): SpecialPriceValidationResult {
  const errors: string[] = [];
  const enabled = Boolean(input.specialPriceEnabled);
  const rawPrice = Number(input.specialPriceLkr ?? 0);
  const normalizedPrice = Number.isFinite(rawPrice) ? Math.round(rawPrice) : -1;
  const startDate = (input.specialPriceStartDate || '').trim().slice(0, 20);
  const endDate = (input.specialPriceEndDate || '').trim().slice(0, 20);
  const label = (input.specialPriceLabel || '').trim().slice(0, 80);

  if (enabled) {
    if (!Number.isFinite(rawPrice) || normalizedPrice <= 0) {
      errors.push('Special price must be greater than Rs. 0 when enabled.');
    }
    if (normalizedPrice > 100_000_000) {
      errors.push('Special price exceeds allowed maximum.');
    }
  } else if (!Number.isFinite(rawPrice) || normalizedPrice < 0) {
    errors.push('Special price cannot be negative.');
  }

  if (startDate && !ISO_DATE_RE.test(startDate)) {
    errors.push('Special price start date must be formatted as YYYY-MM-DD.');
  }
  if (endDate && !ISO_DATE_RE.test(endDate)) {
    errors.push('Special price end date must be formatted as YYYY-MM-DD.');
  }
  if (startDate && endDate && ISO_DATE_RE.test(startDate) && ISO_DATE_RE.test(endDate)) {
    if (startDate > endDate) {
      errors.push('Special price start date cannot be later than end date.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      specialPriceEnabled: enabled,
      specialPriceLkr: Math.max(0, normalizedPrice),
      ...(startDate ? { specialPriceStartDate: startDate } : {}),
      ...(endDate ? { specialPriceEndDate: endDate } : {}),
      ...(label ? { specialPriceLabel: label } : {}),
    },
  };
}

export function isSpecialPriceCurrentlyValid(
  cfg: Pick<
    ProductPricingConfig,
    'specialPriceEnabled' | 'specialPriceLkr' | 'specialPriceStartDate' | 'specialPriceEndDate'
  >,
  referenceDate?: Date
): {
  valid: boolean;
  reason?: string;
  status: 'active' | 'scheduled' | 'expired' | 'disabled';
} {
  if (!cfg.specialPriceEnabled) {
    return { valid: false, status: 'disabled', reason: 'Special price is currently disabled.' };
  }
  const price = Number(cfg.specialPriceLkr ?? 0);
  if (!Number.isFinite(price) || price <= 0) {
    return { valid: false, status: 'disabled', reason: 'Special price is not configured.' };
  }
  const today = getTodayIsoDate(referenceDate);
  if (
    cfg.specialPriceStartDate &&
    ISO_DATE_RE.test(cfg.specialPriceStartDate) &&
    today < cfg.specialPriceStartDate
  ) {
    return {
      valid: false,
      status: 'scheduled',
      reason: `Special price starts on ${cfg.specialPriceStartDate}.`,
    };
  }
  if (
    cfg.specialPriceEndDate &&
    ISO_DATE_RE.test(cfg.specialPriceEndDate) &&
    today > cfg.specialPriceEndDate
  ) {
    return {
      valid: false,
      status: 'expired',
      reason: `Special price expired on ${cfg.specialPriceEndDate}.`,
    };
  }
  return { valid: true, status: 'active' };
}

export function validateQuotationReferenceConfig(input: {
  quotationEnabled?: boolean;
  quotationPriceLkr?: number;
  quotationNotes?: string;
}): QuotationReferenceValidationResult {
  const errors: string[] = [];
  const enabled = Boolean(input.quotationEnabled);
  const rawPrice = Number(input.quotationPriceLkr ?? 0);
  const normalizedPrice = Number.isFinite(rawPrice) ? Math.round(rawPrice) : -1;
  const notes = (input.quotationNotes || '').trim().slice(0, 400);

  if (enabled) {
    if (!Number.isFinite(rawPrice) || normalizedPrice <= 0) {
      errors.push('Special quotation reference price must be greater than Rs. 0 when enabled.');
    }
    if (normalizedPrice > 100_000_000) {
      errors.push('Special quotation reference price exceeds allowed maximum.');
    }
  } else if (!Number.isFinite(rawPrice) || normalizedPrice < 0) {
    errors.push('Special quotation reference price cannot be negative.');
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      quotationEnabled: enabled,
      quotationPriceLkr: Math.max(0, normalizedPrice),
      ...(notes ? { quotationNotes: notes } : {}),
    },
  };
}

export function validateVariantPricingOverrides(
  rawOverrides?: Record<string, VariantPricingOverride> | null
): VariantOverridesValidationResult {
  const errors: string[] = [];
  const normalizedOverrides: Record<string, VariantPricingOverride> = {};

  if (!rawOverrides || typeof rawOverrides !== 'object') {
    return { valid: true, errors: [], normalizedOverrides };
  }

  const entries = Object.entries(rawOverrides);
  if (entries.length > 40) {
    errors.push('A maximum of 40 variation pricing overrides can be stored per product.');
  }

  for (const [rawVarId, rawOv] of entries.slice(0, 40)) {
    const varId = rawVarId.trim();
    if (!VARIANT_ID_RE.test(varId)) {
      errors.push(`Invalid variation ID "${rawVarId}" in pricing overrides.`);
      continue;
    }
    if (!rawOv || typeof rawOv !== 'object') continue;

    const cleanOv: VariantPricingOverride = {};

    if (
      typeof rawOv.wholesaleEnabled === 'boolean' ||
      rawOv.wholesalePriceLkr !== undefined ||
      rawOv.wholesaleMinQty !== undefined
    ) {
      const wCheck = validateWholesaleConfig({
        wholesaleEnabled: Boolean(rawOv.wholesaleEnabled),
        wholesalePriceLkr: Number(rawOv.wholesalePriceLkr ?? 0),
        wholesaleMinQty: Number(rawOv.wholesaleMinQty ?? 1),
      });
      if (!wCheck.valid) {
        errors.push(...wCheck.errors.map((e) => `Variation (${varId}): ${e}`));
      }
      cleanOv.wholesaleEnabled = Boolean(rawOv.wholesaleEnabled);
      cleanOv.wholesalePriceLkr = wCheck.normalizedPrice;
      cleanOv.wholesaleMinQty = wCheck.normalizedMinQty;
    }

    if (typeof rawOv.bulkEnabled === 'boolean' || Array.isArray(rawOv.bulkTiers)) {
      const bEnabled = Boolean(rawOv.bulkEnabled);
      const bCheck = validateBulkTiers(rawOv.bulkTiers || [], bEnabled);
      if (!bCheck.valid) {
        errors.push(...bCheck.errors.map((e) => `Variation (${varId}): ${e}`));
      }
      cleanOv.bulkEnabled = bEnabled;
      cleanOv.bulkTiers = bCheck.normalizedTiers;
    }

    if (
      typeof rawOv.specialPriceEnabled === 'boolean' ||
      rawOv.specialPriceLkr !== undefined ||
      rawOv.specialPriceStartDate !== undefined ||
      rawOv.specialPriceEndDate !== undefined ||
      rawOv.specialPriceLabel !== undefined
    ) {
      const sCheck = validateSpecialPriceConfig({
        specialPriceEnabled: Boolean(rawOv.specialPriceEnabled),
        specialPriceLkr: Number(rawOv.specialPriceLkr ?? 0),
        specialPriceStartDate: rawOv.specialPriceStartDate,
        specialPriceEndDate: rawOv.specialPriceEndDate,
        specialPriceLabel: rawOv.specialPriceLabel,
      });
      if (!sCheck.valid) {
        errors.push(...sCheck.errors.map((e) => `Variation (${varId}): ${e}`));
      }
      cleanOv.specialPriceEnabled = sCheck.normalized.specialPriceEnabled;
      cleanOv.specialPriceLkr = sCheck.normalized.specialPriceLkr;
      if (sCheck.normalized.specialPriceStartDate) {
        cleanOv.specialPriceStartDate = sCheck.normalized.specialPriceStartDate;
      }
      if (sCheck.normalized.specialPriceEndDate) {
        cleanOv.specialPriceEndDate = sCheck.normalized.specialPriceEndDate;
      }
      if (sCheck.normalized.specialPriceLabel) {
        cleanOv.specialPriceLabel = sCheck.normalized.specialPriceLabel;
      }
    }

    if (
      typeof rawOv.quotationEnabled === 'boolean' ||
      rawOv.quotationPriceLkr !== undefined ||
      rawOv.quotationNotes !== undefined
    ) {
      const qCheck = validateQuotationReferenceConfig({
        quotationEnabled: Boolean(rawOv.quotationEnabled),
        quotationPriceLkr: Number(rawOv.quotationPriceLkr ?? 0),
        quotationNotes: rawOv.quotationNotes,
      });
      if (!qCheck.valid) {
        errors.push(...qCheck.errors.map((e) => `Variation (${varId}): ${e}`));
      }
      cleanOv.quotationEnabled = qCheck.normalized.quotationEnabled;
      cleanOv.quotationPriceLkr = qCheck.normalized.quotationPriceLkr;
      if (qCheck.normalized.quotationNotes) {
        cleanOv.quotationNotes = qCheck.normalized.quotationNotes;
      }
    }

    if (Object.keys(cleanOv).length > 0) {
      normalizedOverrides[varId] = cleanOv;
    }
  }

  return {
    valid: errors.length === 0,
    errors: Array.from(new Set(errors)),
    normalizedOverrides,
  };
}

export function getEffectiveProductPricingForVariant(
  cfg?: ProductPricingConfig | null,
  variantId?: string
): EffectiveProductPricingResult {
  if (!cfg) {
    return {
      config: null,
      configScope: 'parent',
      wholesaleScope: 'parent',
      bulkScope: 'parent',
      specialScope: 'parent',
      quotationScope: 'parent',
    };
  }

  const cleanVarId = (variantId || '').trim();
  const ov = cleanVarId && cfg.variantOverrides ? cfg.variantOverrides[cleanVarId] : undefined;
  if (!ov) {
    return {
      config: cfg,
      configScope: 'parent',
      wholesaleScope: 'parent',
      bulkScope: 'parent',
      specialScope: 'parent',
      quotationScope: 'parent',
    };
  }

  const hasWholesaleOv =
    typeof ov.wholesaleEnabled === 'boolean' || ov.wholesalePriceLkr !== undefined;
  const hasBulkOv = typeof ov.bulkEnabled === 'boolean' || Array.isArray(ov.bulkTiers);
  const hasSpecialOv =
    typeof ov.specialPriceEnabled === 'boolean' || ov.specialPriceLkr !== undefined;
  const hasQuotationOv =
    typeof ov.quotationEnabled === 'boolean' || ov.quotationPriceLkr !== undefined;

  const merged: ProductPricingConfig = {
    ...cfg,
    ...(hasWholesaleOv
      ? {
          wholesaleEnabled: Boolean(ov.wholesaleEnabled),
          wholesalePriceLkr: Number(ov.wholesalePriceLkr ?? 0),
          wholesaleMinQty: Number(ov.wholesaleMinQty ?? cfg.wholesaleMinQty ?? 1),
        }
      : {}),
    ...(hasBulkOv
      ? {
          bulkEnabled: Boolean(ov.bulkEnabled),
          bulkTiers: Array.isArray(ov.bulkTiers) ? ov.bulkTiers : [],
        }
      : {}),
    ...(hasSpecialOv
      ? {
          specialPriceEnabled: Boolean(ov.specialPriceEnabled),
          specialPriceLkr: Number(ov.specialPriceLkr ?? 0),
          specialPriceStartDate: ov.specialPriceStartDate,
          specialPriceEndDate: ov.specialPriceEndDate,
          specialPriceLabel: ov.specialPriceLabel,
        }
      : {}),
    ...(hasQuotationOv
      ? {
          quotationEnabled: Boolean(ov.quotationEnabled),
          quotationPriceLkr: Number(ov.quotationPriceLkr ?? 0),
          quotationNotes: ov.quotationNotes,
        }
      : {}),
  };

  return {
    config: merged,
    configScope: hasWholesaleOv || hasBulkOv || hasSpecialOv || hasQuotationOv ? 'variant' : 'parent',
    wholesaleScope: hasWholesaleOv ? 'variant' : 'parent',
    bulkScope: hasBulkOv ? 'variant' : 'parent',
    specialScope: hasSpecialOv ? 'variant' : 'parent',
    quotationScope: hasQuotationOv ? 'variant' : 'parent',
  };
}

export function validateSpecialQuotationInput(input: {
  productId: string;
  variantId?: string;
  variantLabel?: string;
  customerName: string;
  arrangementLabel?: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  unitPriceLkr: number;
  minQty: number;
  validFrom?: string;
  validUntil?: string;
  active: boolean;
  notes?: string;
}): SpecialQuotationValidationResult {
  const errors: string[] = [];
  const productId = (input.productId || '').trim();
  const variantId = (input.variantId || '').trim().slice(0, 80);
  const variantLabel = (input.variantLabel || '').trim().slice(0, 120);
  const customerName = (input.customerName || '').trim().slice(0, 120);
  const arrangementLabel = (input.arrangementLabel || customerName || '').trim().slice(0, 120);
  const customerId = (input.customerId || '').trim().slice(0, 128);
  const customerEmail = (input.customerEmail || '').trim().toLowerCase().slice(0, 160);
  const customerPhone = (input.customerPhone || '').trim().slice(0, 40);
  const validFrom = (input.validFrom || '').trim().slice(0, 20);
  const validUntil = (input.validUntil || '').trim().slice(0, 20);
  const notes = (input.notes || '').trim().slice(0, 400);

  const unitPriceRaw = Number(input.unitPriceLkr);
  const unitPriceLkr = Number.isFinite(unitPriceRaw) ? Math.round(unitPriceRaw) : 0;
  const minQtyRaw = Number(input.minQty ?? 1);
  const minQty = Number.isFinite(minQtyRaw) ? Math.round(minQtyRaw) : 1;

  if (!productId) {
    errors.push('Select a product SKU for this special quotation.');
  }
  if (variantId && !VARIANT_ID_RE.test(variantId)) {
    errors.push('Selected variation ID is invalid.');
  }
  if (customerName.length < 2 && arrangementLabel.length < 2) {
    errors.push('Customer name or business arrangement label is required (min 2 characters).');
  }
  if (!Number.isFinite(unitPriceRaw) || unitPriceLkr <= 0) {
    errors.push('Special quotation unit price must be greater than Rs. 0.');
  }
  if (unitPriceLkr > 100_000_000) {
    errors.push('Special quotation price exceeds allowed limit.');
  }
  if (!Number.isFinite(minQtyRaw) || !Number.isInteger(minQtyRaw) || minQty < 1) {
    errors.push('Minimum order quantity must be a whole number of at least 1.');
  }

  if (validFrom && !ISO_DATE_RE.test(validFrom)) {
    errors.push('Valid From date must be formatted as YYYY-MM-DD.');
  }
  if (validUntil && !ISO_DATE_RE.test(validUntil)) {
    errors.push('Valid Until date must be formatted as YYYY-MM-DD.');
  }
  if (
    validFrom &&
    validUntil &&
    ISO_DATE_RE.test(validFrom) &&
    ISO_DATE_RE.test(validUntil)
  ) {
    if (validFrom > validUntil) {
      errors.push('Valid From date cannot be later than Valid Until date.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      productId,
      variantId,
      variantLabel,
      customerName: customerName || arrangementLabel,
      arrangementLabel: arrangementLabel || customerName,
      customerId,
      customerEmail,
      customerPhone,
      unitPriceLkr: Math.max(0, unitPriceLkr),
      minQty: Math.max(1, minQty),
      validFrom,
      validUntil,
      active: Boolean(input.active),
      notes,
    },
  };
}

export function isSpecialQuotationCurrentlyValid(
  quote: Pick<SpecialQuotationPrice, 'active' | 'unitPriceLkr' | 'validFrom' | 'validUntil'>,
  referenceDate?: Date
): { valid: boolean; reason?: string } {
  if (!quote.active) {
    return { valid: false, reason: 'Special quotation is currently inactive.' };
  }
  if (!Number.isFinite(quote.unitPriceLkr) || quote.unitPriceLkr <= 0) {
    return { valid: false, reason: 'Special quotation has an invalid price.' };
  }

  const today = getTodayIsoDate(referenceDate);
  if (quote.validFrom && ISO_DATE_RE.test(quote.validFrom) && today < quote.validFrom) {
    return { valid: false, reason: `Special quotation starts on ${quote.validFrom}.` };
  }
  if (quote.validUntil && ISO_DATE_RE.test(quote.validUntil) && today > quote.validUntil) {
    return { valid: false, reason: `Special quotation expired on ${quote.validUntil}.` };
  }

  return { valid: true };
}

export function findMatchingBulkTier(
  tiers: BulkPriceTier[],
  quantity: number
): BulkPriceTier | null {
  if (!Array.isArray(tiers) || tiers.length === 0 || !Number.isFinite(quantity) || quantity < 1) {
    return null;
  }
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  return (
    sorted.find(
      (tier) => quantity >= tier.minQty && (tier.maxQty === null || quantity <= tier.maxQty)
    ) || null
  );
}

function normalizePhoneTail(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : digits;
}

export function resolveAuthorizedProductUnitPrice(params: {
  product: Pick<Product, 'id' | 'name' | 'priceLkr' | 'variationsEnabled' | 'variants' | 'sku'>;
  productPricing?: ProductPricingConfig | null;
  specialQuotations?: SpecialQuotationPrice[];
  requestedPricingType: PricingRequestMode;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  specialQuotationId?: string;
  customNegotiatedUnitPriceLkr?: number;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerClassification?: CustomerClassification;
  allowWholesaleOverride?: boolean;
  allowNonRetailPrices: boolean;
  referenceDate?: Date;
}): ResolvedPriceOutcome {
  const qty = Math.round(Number(params.quantity));
  if (!Number.isFinite(qty) || qty < 1) {
    return { ok: false, error: `Quantity for "${params.product.name}" must be at least 1.` };
  }

  const variationsOn = hasVariationsEnabled(params.product);
  const requestedVariantRefProvided = Boolean(
    (params.variantId || '').trim() ||
      (params.variantLabel || '').trim() ||
      (params.sku || '').trim()
  );

  let resolvedVariant = variationsOn
    ? resolveProductVariant(
        params.product,
        {
          variantId: params.variantId,
          variantLabel: params.variantLabel,
          sku: params.sku,
        },
        { activeOnly: true }
      )
    : undefined;

  if (variationsOn) {
    const activeVariants = (params.product.variants || []).filter((v) => v.active !== false);
    if (activeVariants.length === 0) {
      return {
        ok: false,
        error: `No active variations are configured for "${params.product.name}".`,
      };
    }
    if (requestedVariantRefProvided && !resolvedVariant) {
      return {
        ok: false,
        error: `Selected variation for "${params.product.name}" is inactive or no longer exists.`,
      };
    }
    if (!resolvedVariant) {
      if (activeVariants.length === 1) {
        resolvedVariant = activeVariants[0];
      } else {
        return {
          ok: false,
          error: `Please select a variation for "${params.product.name}".`,
        };
      }
    }
  }

  const listRetailPrice =
    variationsOn && resolvedVariant
      ? getVariantSellingPriceLkr(params.product, resolvedVariant)
      : Math.max(0, Math.round(Number(params.product.priceLkr)));
  if (!Number.isFinite(listRetailPrice) || listRetailPrice <= 0) {
    return { ok: false, error: `Product "${params.product.name}" has an invalid retail price.` };
  }

  const resolvedSku = (variationsOn && resolvedVariant?.sku) || params.product.sku;
  const resolvedVariantId = resolvedVariant?.id;
  const resolvedVariantLabel = resolvedVariant ? getVariantDisplayLabel(resolvedVariant) : undefined;
  const classification: CustomerClassification = params.customerClassification || 'retail';
  const type: PricingRequestMode = params.requestedPricingType || 'retail';

  if (!params.allowNonRetailPrices && type !== 'retail') {
    return {
      ok: false,
      error: `Unauthorized pricing tier "${type}" requested for "${params.product.name}".`,
    };
  }

  const effectiveView = getEffectiveProductPricingForVariant(
    params.productPricing,
    resolvedVariantId
  );
  const effectiveCfg = effectiveView.config;

  const buildRetailOutcome = (reason = 'Standard retail price'): ResolvedPriceOutcome => ({
    ok: true,
    pricingType: 'retail',
    unitPriceLkr: listRetailPrice,
    listUnitPriceLkr: listRetailPrice,
    lineTotalLkr: listRetailPrice * qty,
    discountAppliedLkr: 0,
    tierLabel: resolvedVariant ? `Retail (${resolvedVariant.label})` : 'Retail Standard',
    eligibilityReason: reason,
    configScope: resolvedVariant ? 'variant' : 'parent',
    variantId: resolvedVariantId,
    variantLabel: resolvedVariantLabel,
    sku: resolvedSku,
  });

  if (type === 'retail') {
    return buildRetailOutcome();
  }

  const tryEvaluateSpecial = (): ResolvedPriceOutcome | null => {
    if (!effectiveCfg || !effectiveCfg.specialPriceEnabled) return null;
    const sCheck = validateSpecialPriceConfig({
      specialPriceEnabled: effectiveCfg.specialPriceEnabled,
      specialPriceLkr: effectiveCfg.specialPriceLkr,
      specialPriceStartDate: effectiveCfg.specialPriceStartDate,
      specialPriceEndDate: effectiveCfg.specialPriceEndDate,
      specialPriceLabel: effectiveCfg.specialPriceLabel,
    });
    if (!sCheck.valid) return null;
    const validStatus = isSpecialPriceCurrentlyValid(effectiveCfg, params.referenceDate);
    if (!validStatus.valid) return null;
    const spPrice = sCheck.normalized.specialPriceLkr;
    const spLabel = sCheck.normalized.specialPriceLabel || 'Special Price';
    const dateRangeNote =
      sCheck.normalized.specialPriceStartDate || sCheck.normalized.specialPriceEndDate
        ? ` (${sCheck.normalized.specialPriceStartDate || 'Now'} to ${
            sCheck.normalized.specialPriceEndDate || 'Open'
          })`
        : '';
    return {
      ok: true,
      pricingType: 'special',
      unitPriceLkr: spPrice,
      listUnitPriceLkr: listRetailPrice,
      lineTotalLkr: spPrice * qty,
      discountAppliedLkr: Math.max(0, (listRetailPrice - spPrice) * qty),
      tierLabel: spLabel,
      eligibilityRef: `special_${effectiveView.specialScope}`,
      eligibilityReason: `${spLabel} active${dateRangeNote}`,
      configScope: effectiveView.specialScope,
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  };

  const tryEvaluateWholesale = (strictWholesaleAccountOnly: boolean): ResolvedPriceOutcome | null => {
    if (!effectiveCfg || !effectiveCfg.wholesaleEnabled) return null;
    if (strictWholesaleAccountOnly && classification !== 'wholesale') {
      return null;
    }
    const wCheck = validateWholesaleConfig({
      wholesaleEnabled: effectiveCfg.wholesaleEnabled,
      wholesalePriceLkr: effectiveCfg.wholesalePriceLkr,
      wholesaleMinQty: effectiveCfg.wholesaleMinQty,
    });
    if (!wCheck.valid || qty < wCheck.normalizedMinQty) return null;

    return {
      ok: true,
      pricingType: 'wholesale',
      unitPriceLkr: wCheck.normalizedPrice,
      listUnitPriceLkr: listRetailPrice,
      lineTotalLkr: wCheck.normalizedPrice * qty,
      discountAppliedLkr: Math.max(0, (listRetailPrice - wCheck.normalizedPrice) * qty),
      tierLabel: `Wholesale (Min ${wCheck.normalizedMinQty})`,
      eligibilityRef: `wholesale_min_${wCheck.normalizedMinQty}`,
      eligibilityReason:
        classification === 'wholesale'
          ? `Wholesale customer tier (min ${wCheck.normalizedMinQty} units)`
          : `Authorized wholesale override (min ${wCheck.normalizedMinQty} units)`,
      configScope: effectiveView.wholesaleScope,
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  };

  const tryEvaluateBulk = (): ResolvedPriceOutcome | null => {
    if (!effectiveCfg || !effectiveCfg.bulkEnabled) return null;
    const bulkCheck = validateBulkTiers(effectiveCfg.bulkTiers || [], effectiveCfg.bulkEnabled);
    if (!bulkCheck.valid) return null;
    const matched = findMatchingBulkTier(bulkCheck.normalizedTiers, qty);
    if (!matched) return null;

    const rangeLabel =
      matched.maxQty === null ? `${matched.minQty}+ units` : `${matched.minQty}–${matched.maxQty} units`;
    return {
      ok: true,
      pricingType: 'bulk',
      unitPriceLkr: matched.unitPriceLkr,
      listUnitPriceLkr: listRetailPrice,
      lineTotalLkr: matched.unitPriceLkr * qty,
      discountAppliedLkr: Math.max(0, (listRetailPrice - matched.unitPriceLkr) * qty),
      tierLabel: matched.label || `Bulk (${rangeLabel})`,
      eligibilityRef: `bulk_${matched.minQty}_${matched.maxQty ?? 'plus'}`,
      eligibilityReason: `Quantity ${qty} qualifies for bulk tier (${rangeLabel})`,
      configScope: effectiveView.bulkScope,
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  };

  if (type === 'auto') {
    const candidates: Array<Extract<ResolvedPriceOutcome, { ok: true }>> = [];
    const retailCandidate = buildRetailOutcome('Standard retail price (best eligible rate)');
    if (retailCandidate.ok) candidates.push(retailCandidate);

    const specialCandidate = tryEvaluateSpecial();
    if (specialCandidate && specialCandidate.ok) candidates.push(specialCandidate);

    // Strictly restrict automatic Wholesale pricing to verified wholesale customers
    const wholesaleCandidate = tryEvaluateWholesale(true);
    if (wholesaleCandidate && wholesaleCandidate.ok) candidates.push(wholesaleCandidate);

    const bulkCandidate = tryEvaluateBulk();
    if (bulkCandidate && bulkCandidate.ok) candidates.push(bulkCandidate);

    const priorityOrder: Record<PricingType, number> = {
      special: 0,
      wholesale: 1,
      bulk: 2,
      retail: 3,
      special_quotation: 4,
    };

    candidates.sort((a, b) => {
      if (a.unitPriceLkr !== b.unitPriceLkr) {
        return a.unitPriceLkr - b.unitPriceLkr;
      }
      return priorityOrder[a.pricingType] - priorityOrder[b.pricingType];
    });

    const winner = candidates[0];
    if (winner.pricingType === 'retail') {
      return winner;
    }
    return {
      ...winner,
      eligibilityReason: `Lowest eligible price (${winner.eligibilityReason}) — non-stacking`,
    };
  }

  if (type === 'special') {
    if (!effectiveCfg || !effectiveCfg.specialPriceEnabled) {
      return {
        ok: false,
        error: `Special promotional pricing is not enabled for "${params.product.name}".`,
      };
    }
    const sCheck = validateSpecialPriceConfig({
      specialPriceEnabled: effectiveCfg.specialPriceEnabled,
      specialPriceLkr: effectiveCfg.specialPriceLkr,
      specialPriceStartDate: effectiveCfg.specialPriceStartDate,
      specialPriceEndDate: effectiveCfg.specialPriceEndDate,
      specialPriceLabel: effectiveCfg.specialPriceLabel,
    });
    if (!sCheck.valid) {
      return {
        ok: false,
        error: sCheck.errors[0] || `Invalid special price setup for "${params.product.name}".`,
      };
    }
    const validStatus = isSpecialPriceCurrentlyValid(effectiveCfg, params.referenceDate);
    if (!validStatus.valid) {
      return {
        ok: false,
        error: `${params.product.name}: ${validStatus.reason}`,
      };
    }
    const res = tryEvaluateSpecial();
    if (res) return res;
  }

  if (type === 'wholesale') {
    if (!effectiveCfg || !effectiveCfg.wholesaleEnabled) {
      return {
        ok: false,
        error: `Wholesale pricing is not enabled for "${params.product.name}".`,
      };
    }
    if (params.allowWholesaleOverride === false && classification !== 'wholesale') {
      return {
        ok: false,
        error: `Wholesale pricing is restricted to customers classified as Wholesale.`,
      };
    }
    const wCheck = validateWholesaleConfig({
      wholesaleEnabled: effectiveCfg.wholesaleEnabled,
      wholesalePriceLkr: effectiveCfg.wholesalePriceLkr,
      wholesaleMinQty: effectiveCfg.wholesaleMinQty,
    });
    if (!wCheck.valid) {
      return {
        ok: false,
        error:
          wCheck.errors[0] ||
          `Invalid wholesale pricing configuration for "${params.product.name}".`,
      };
    }
    if (qty < wCheck.normalizedMinQty) {
      return {
        ok: false,
        error: `Wholesale pricing for "${params.product.name}" requires minimum ${wCheck.normalizedMinQty} units (requested: ${qty}).`,
      };
    }
    const res = tryEvaluateWholesale(false);
    if (res) return res;
  }

  if (type === 'bulk') {
    if (!effectiveCfg || !effectiveCfg.bulkEnabled) {
      return {
        ok: false,
        error: `Bulk pricing is not enabled for "${params.product.name}".`,
      };
    }
    const bulkCheck = validateBulkTiers(effectiveCfg.bulkTiers || [], effectiveCfg.bulkEnabled);
    if (!bulkCheck.valid) {
      return {
        ok: false,
        error:
          bulkCheck.errors[0] ||
          `Bulk pricing configuration for "${params.product.name}" is invalid.`,
      };
    }
    const matched = findMatchingBulkTier(bulkCheck.normalizedTiers, qty);
    if (!matched) {
      return {
        ok: false,
        error: `Quantity ${qty} does not qualify for any configured Bulk tier on "${params.product.name}".`,
      };
    }
    const res = tryEvaluateBulk();
    if (res) return res;
  }

  if (type === 'special_quotation') {
    const quoteId = (params.specialQuotationId || '').trim();
    if (quoteId) {
      const quote = (params.specialQuotations || []).find((q) => q.id === quoteId);
      if (!quote || quote.productId !== params.product.id) {
        return {
          ok: false,
          error: `Selected special quotation does not apply to "${params.product.name}".`,
        };
      }
      if (quote.variantId && resolvedVariantId && quote.variantId !== resolvedVariantId) {
        return {
          ok: false,
          error: `Special quotation "${quote.arrangementLabel || quote.customerName}" applies only to variation "${quote.variantLabel || quote.variantId}".`,
        };
      }

      const validity = isSpecialQuotationCurrentlyValid(quote, params.referenceDate);
      if (!validity.valid) {
        return {
          ok: false,
          error: `${quote.arrangementLabel || quote.customerName}: ${validity.reason}`,
        };
      }

      if (qty < (quote.minQty || 1)) {
        return {
          ok: false,
          error: `Special quotation "${quote.arrangementLabel || quote.customerName}" requires minimum ${quote.minQty} units.`,
        };
      }

      const callerCustId = (params.customerId || '').trim();
      const callerEmail = (params.customerEmail || '').trim().toLowerCase();
      const callerPhoneTail = normalizePhoneTail(params.customerPhone);
      const quotePhoneTail = normalizePhoneTail(quote.customerPhone);

      const hasLockCriteria = Boolean(quote.customerId || quote.customerEmail || quotePhoneTail);
      if (hasLockCriteria && (callerCustId || callerEmail || callerPhoneTail)) {
        const idMatches = quote.customerId && callerCustId && quote.customerId === callerCustId;
        const emailMatches =
          quote.customerEmail && callerEmail && quote.customerEmail.toLowerCase() === callerEmail;
        const phoneMatches =
          quotePhoneTail && callerPhoneTail && quotePhoneTail === callerPhoneTail;

        if (!idMatches && !emailMatches && !phoneMatches) {
          return {
            ok: false,
            error: `Special quotation "${quote.arrangementLabel || quote.customerName}" is restricted to its assigned customer.`,
          };
        }
      }

      const unitPrice = Math.round(quote.unitPriceLkr);
      return {
        ok: true,
        pricingType: 'special_quotation',
        unitPriceLkr: unitPrice,
        listUnitPriceLkr: listRetailPrice,
        lineTotalLkr: unitPrice * qty,
        discountAppliedLkr: Math.max(0, (listRetailPrice - unitPrice) * qty),
        tierLabel: `Special Quote: ${quote.arrangementLabel || quote.customerName}`,
        specialQuotationId: quote.id,
        eligibilityRef: quote.customerName || quote.arrangementLabel,
        eligibilityReason: `Assigned quotation agreement (${quote.arrangementLabel || quote.customerName})`,
        configScope: quote.variantId ? 'variant' : 'parent',
        variantId: resolvedVariantId,
        variantLabel: resolvedVariantLabel,
        sku: resolvedSku,
      };
    }

    // Single-line custom negotiated quotation rate (does not mutate catalog productPricing)
    if (params.customNegotiatedUnitPriceLkr !== undefined) {
      const customRaw = Number(params.customNegotiatedUnitPriceLkr);
      const customUnit = Number.isFinite(customRaw) ? Math.round(customRaw) : 0;
      if (!Number.isFinite(customRaw) || customUnit <= 0 || customUnit > 100_000_000) {
        return {
          ok: false,
          error: `Custom negotiated quotation price for "${params.product.name}" must be between Rs. 1 and Rs. 100,000,000.`,
        };
      }
      return {
        ok: true,
        pricingType: 'special_quotation',
        unitPriceLkr: customUnit,
        listUnitPriceLkr: listRetailPrice,
        lineTotalLkr: customUnit * qty,
        discountAppliedLkr: Math.max(0, (listRetailPrice - customUnit) * qty),
        tierLabel: 'Custom Special Quote',
        eligibilityRef: 'custom_negotiated_quote',
        eligibilityReason: 'Single-line custom negotiated quotation rate',
        configScope: 'custom',
        customNegotiatedPrice: true,
        variantId: resolvedVariantId,
        variantLabel: resolvedVariantLabel,
        sku: resolvedSku,
      };
    }

    // Product/Variant quotation reference price fallback
    if (
      effectiveCfg?.quotationEnabled &&
      Number.isFinite(Number(effectiveCfg.quotationPriceLkr)) &&
      Number(effectiveCfg.quotationPriceLkr) > 0
    ) {
      const refPrice = Math.round(Number(effectiveCfg.quotationPriceLkr));
      return {
        ok: true,
        pricingType: 'special_quotation',
        unitPriceLkr: refPrice,
        listUnitPriceLkr: listRetailPrice,
        lineTotalLkr: refPrice * qty,
        discountAppliedLkr: Math.max(0, (listRetailPrice - refPrice) * qty),
        tierLabel: 'Special Quotation Rate',
        eligibilityRef: 'product_quotation_reference',
        eligibilityReason:
          effectiveCfg.quotationNotes?.trim() || 'Configured quotation reference price',
        configScope: effectiveView.quotationScope,
        variantId: resolvedVariantId,
        variantLabel: resolvedVariantLabel,
        sku: resolvedSku,
      };
    }

    return {
      ok: false,
      error: `Select a customer quotation agreement, configure a quotation reference price, or enter a custom negotiated price for "${params.product.name}".`,
    };
  }

  return { ok: false, error: `Unsupported pricing type "${String(type)}".` };
}

export function computeProductFivePriceSummary(
  product: Pick<Product, 'id' | 'priceLkr' | 'variationsEnabled' | 'variants'>,
  cfg?: ProductPricingConfig | null,
  specialQuotations: SpecialQuotationPrice[] = [],
  referenceDate?: Date
): ProductFivePriceSummary {
  const retailPriceLkr = hasVariationsEnabled(product)
    ? (() => {
        const activeVars = (product.variants || []).filter((v) => v.active !== false);
        if (activeVars.length === 0) return Math.max(0, Math.round(Number(product.priceLkr || 0)));
        return Math.min(
          ...activeVars.map((v) => getVariantSellingPriceLkr(product, v)).filter((p) => p > 0)
        );
      })()
    : Math.max(0, Math.round(Number(product.priceLkr || 0)));

  const wholesaleActive = Boolean(cfg?.wholesaleEnabled && (cfg.wholesalePriceLkr || 0) > 0);
  const wholesalePriceLkr = wholesaleActive ? Math.round(cfg!.wholesalePriceLkr) : null;
  const wholesaleMinQty = Math.max(1, Math.round(cfg?.wholesaleMinQty || 1));

  const tiers = Array.isArray(cfg?.bulkTiers) ? cfg!.bulkTiers : [];
  const bulkActive = Boolean(cfg?.bulkEnabled && tiers.length > 0);
  const bulkLowestPriceLkr =
    bulkActive && tiers.length > 0
      ? Math.min(...tiers.map((t) => Math.round(t.unitPriceLkr || 0)).filter((p) => p > 0))
      : null;

  const specialCheck = cfg
    ? isSpecialPriceCurrentlyValid(cfg, referenceDate)
    : { valid: false, status: 'disabled' as const };
  const specialActive = specialCheck.valid;
  const specialPriceLkr =
    cfg?.specialPriceEnabled && (cfg.specialPriceLkr || 0) > 0
      ? Math.round(cfg.specialPriceLkr!)
      : null;

  const quotationRefActive = Boolean(cfg?.quotationEnabled && (cfg.quotationPriceLkr || 0) > 0);
  const quotationPriceLkr = quotationRefActive ? Math.round(cfg!.quotationPriceLkr!) : null;

  const activeQuotes = specialQuotations.filter(
    (q) => q.productId === product.id && isSpecialQuotationCurrentlyValid(q, referenceDate).valid
  );

  return {
    retailPriceLkr: Number.isFinite(retailPriceLkr) ? retailPriceLkr : 0,
    wholesaleActive,
    wholesalePriceLkr,
    wholesaleMinQty,
    bulkActive,
    bulkTiersCount: tiers.length,
    bulkLowestPriceLkr:
      bulkLowestPriceLkr && Number.isFinite(bulkLowestPriceLkr) ? bulkLowestPriceLkr : null,
    specialActive,
    specialStatus: specialCheck.status,
    specialPriceLkr,
    specialPriceLabel: cfg?.specialPriceLabel,
    specialPriceStartDate: cfg?.specialPriceStartDate,
    specialPriceEndDate: cfg?.specialPriceEndDate,
    quotationRefActive,
    quotationPriceLkr,
    customerQuotesCount: activeQuotes.length,
    variantOverrideCount: cfg?.variantOverrides ? Object.keys(cfg.variantOverrides).length : 0,
  };
}

export function formatPricingTypeLabel(type?: PricingRequestMode): string {
  switch (type) {
    case 'auto':
      return 'Auto Best Rate';
    case 'wholesale':
      return 'Wholesale';
    case 'bulk':
      return 'Bulk Tier';
    case 'special':
      return 'Special Price';
    case 'special_quotation':
      return 'Special Quote';
    case 'retail':
    default:
      return 'Retail';
  }
}
