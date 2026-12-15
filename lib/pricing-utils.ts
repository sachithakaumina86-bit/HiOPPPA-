import {
  BulkPriceTier,
  PricingType,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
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

export interface SpecialQuotationValidationResult {
  valid: boolean;
  errors: string[];
  normalized: {
    productId: string;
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
      variantId?: string;
      variantLabel?: string;
      sku?: string;
    }
  | {
      ok: false;
      error: string;
    };

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
    return { valid: false, errors: ['Bulk pricing tiers must be a valid list.'], normalizedTiers: [] };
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
    const hasMax = tier.maxQty !== null && tier.maxQty !== undefined && String(tier.maxQty).trim() !== '';
    const maxRaw = hasMax ? Number(tier.maxQty) : null;
    const priceRaw = Number(tier.unitPriceLkr);

    if (!Number.isFinite(minRaw) || !Number.isInteger(minRaw) || minRaw < 1) {
      errors.push(`${rowLabel}: Minimum quantity must be a whole number >= 1.`);
    }
    if (maxRaw !== null) {
      if (!Number.isFinite(maxRaw) || !Number.isInteger(maxRaw) || maxRaw < 1) {
        errors.push(`${rowLabel}: Maximum quantity must be a whole number >= 1 or left blank for open-ended.`);
      } else if (Number.isFinite(minRaw) && maxRaw < minRaw) {
        errors.push(`${rowLabel}: Maximum quantity (${maxRaw}) cannot be smaller than minimum quantity (${minRaw}).`);
      }
    }
    if (!Number.isFinite(priceRaw) || Math.round(priceRaw) <= 0) {
      errors.push(`${rowLabel}: Unit price must be greater than Rs. 0.`);
    } else if (Math.round(priceRaw) > 100_000_000) {
      errors.push(`${rowLabel}: Unit price exceeds maximum allowed limit.`);
    }

    const minQty = Number.isFinite(minRaw) ? Math.max(1, Math.round(minRaw)) : 1;
    const maxQty = maxRaw !== null && Number.isFinite(maxRaw) ? Math.max(minQty, Math.round(maxRaw)) : null;
    const unitPriceLkr = Number.isFinite(priceRaw) ? Math.max(0, Math.round(priceRaw)) : 0;
    const customLabel = typeof tier.label === 'string' ? tier.label.trim().slice(0, 80) : '';

    cleaned.push({
      id: typeof tier.id === 'string' && tier.id.trim() ? tier.id.trim().slice(0, 64) : `tier_${idx + 1}_${minQty}`,
      label: customLabel || (maxQty === null ? `${minQty}+ units` : `${minQty}–${maxQty} units`),
      minQty,
      maxQty,
      unitPriceLkr,
    });
  });

  // Sort ascending by minQty for range conflict / overlap inspection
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

export function validateSpecialQuotationInput(input: {
  productId: string;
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
  if (validFrom && validUntil && ISO_DATE_RE.test(validFrom) && ISO_DATE_RE.test(validUntil)) {
    if (validFrom > validUntil) {
      errors.push('Valid From date cannot be later than Valid Until date.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      productId,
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
  requestedPricingType: PricingType;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  specialQuotationId?: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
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

  const listRetailPrice = variationsOn && resolvedVariant
    ? getVariantSellingPriceLkr(params.product, resolvedVariant)
    : Math.max(0, Math.round(Number(params.product.priceLkr)));
  if (!Number.isFinite(listRetailPrice) || listRetailPrice <= 0) {
    return { ok: false, error: `Product "${params.product.name}" has an invalid retail price.` };
  }

  const resolvedSku = (variationsOn && resolvedVariant?.sku) || params.product.sku;
  const resolvedVariantId = resolvedVariant?.id;
  const resolvedVariantLabel = resolvedVariant ? getVariantDisplayLabel(resolvedVariant) : undefined;

  const type = params.requestedPricingType || 'retail';

  if (!params.allowNonRetailPrices && type !== 'retail') {
    return {
      ok: false,
      error: `Unauthorized pricing tier "${type}" requested for "${params.product.name}".`,
    };
  }

  if (type === 'retail') {
    return {
      ok: true,
      pricingType: 'retail',
      unitPriceLkr: listRetailPrice,
      listUnitPriceLkr: listRetailPrice,
      lineTotalLkr: listRetailPrice * qty,
      discountAppliedLkr: 0,
      tierLabel: resolvedVariant ? `Retail (${resolvedVariant.label})` : 'Retail Standard',
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  }

  if (type === 'wholesale') {
    const cfg = params.productPricing;
    if (!cfg || !cfg.wholesaleEnabled) {
      return {
        ok: false,
        error: `Wholesale pricing is not enabled for "${params.product.name}".`,
      };
    }
    const wCheck = validateWholesaleConfig({
      wholesaleEnabled: cfg.wholesaleEnabled,
      wholesalePriceLkr: cfg.wholesalePriceLkr,
      wholesaleMinQty: cfg.wholesaleMinQty,
    });
    if (!wCheck.valid) {
      return {
        ok: false,
        error: wCheck.errors[0] || `Invalid wholesale pricing configuration for "${params.product.name}".`,
      };
    }
    if (qty < wCheck.normalizedMinQty) {
      return {
        ok: false,
        error: `Wholesale pricing for "${params.product.name}" requires minimum ${wCheck.normalizedMinQty} units (requested: ${qty}).`,
      };
    }

    return {
      ok: true,
      pricingType: 'wholesale',
      unitPriceLkr: wCheck.normalizedPrice,
      listUnitPriceLkr: listRetailPrice,
      lineTotalLkr: wCheck.normalizedPrice * qty,
      discountAppliedLkr: Math.max(0, (listRetailPrice - wCheck.normalizedPrice) * qty),
      tierLabel: `Wholesale (Min ${wCheck.normalizedMinQty})`,
      eligibilityRef: `wholesale_min_${wCheck.normalizedMinQty}`,
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  }

  if (type === 'bulk') {
    const cfg = params.productPricing;
    if (!cfg || !cfg.bulkEnabled) {
      return {
        ok: false,
        error: `Bulk pricing is not enabled for "${params.product.name}".`,
      };
    }
    const bulkCheck = validateBulkTiers(cfg.bulkTiers || [], cfg.bulkEnabled);
    if (!bulkCheck.valid) {
      return {
        ok: false,
        error: bulkCheck.errors[0] || `Bulk pricing configuration for "${params.product.name}" is invalid.`,
      };
    }
    const matched = findMatchingBulkTier(bulkCheck.normalizedTiers, qty);
    if (!matched) {
      return {
        ok: false,
        error: `Quantity ${qty} does not qualify for any configured Bulk tier on "${params.product.name}".`,
      };
    }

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
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  }

  if (type === 'special_quotation') {
    const quoteId = (params.specialQuotationId || '').trim();
    if (!quoteId) {
      return {
        ok: false,
        error: `Select an authorized special quotation for "${params.product.name}".`,
      };
    }
    const quote = (params.specialQuotations || []).find((q) => q.id === quoteId);
    if (!quote || quote.productId !== params.product.id) {
      return {
        ok: false,
        error: `Selected special quotation does not apply to "${params.product.name}".`,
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

    // If quote locks specific customer identifiers and caller supplied matching identifier fields, verify match
    const callerCustId = (params.customerId || '').trim();
    const callerEmail = (params.customerEmail || '').trim().toLowerCase();
    const callerPhoneTail = normalizePhoneTail(params.customerPhone);
    const quotePhoneTail = normalizePhoneTail(quote.customerPhone);

    const hasLockCriteria = Boolean(quote.customerId || quote.customerEmail || quotePhoneTail);
    if (hasLockCriteria && (callerCustId || callerEmail || callerPhoneTail)) {
      const idMatches = quote.customerId && callerCustId && quote.customerId === callerCustId;
      const emailMatches =
        quote.customerEmail && callerEmail && quote.customerEmail.toLowerCase() === callerEmail;
      const phoneMatches = quotePhoneTail && callerPhoneTail && quotePhoneTail === callerPhoneTail;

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
      variantId: resolvedVariantId,
      variantLabel: resolvedVariantLabel,
      sku: resolvedSku,
    };
  }

  return { ok: false, error: `Unsupported pricing type "${String(type)}".` };
}

export function formatPricingTypeLabel(type?: PricingType): string {
  switch (type) {
    case 'wholesale':
      return 'Wholesale';
    case 'bulk':
      return 'Bulk Tier';
    case 'special_quotation':
      return 'Special Quote';
    case 'retail':
    default:
      return 'Retail';
  }
}
