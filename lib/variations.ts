import {
  AvailabilityStatus,
  Product,
  ProductVariant,
  ProductVariantAttribute,
} from './types';

export const VARIATION_ATTRIBUTE_PRESETS = [
  'Weight',
  'Pack Size',
  'Size',
  'Quantity',
  'Volume',
  'Shade',
] as const;

export function hasVariationsEnabled(product?: Pick<Product, 'variationsEnabled' | 'variants'> | null): boolean {
  return Boolean(
    product?.variationsEnabled &&
      Array.isArray(product.variants) &&
      product.variants.length > 0
  );
}

export function sanitizeVariantAttributes(
  raw?: ProductVariantAttribute[] | null
): ProductVariantAttribute[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const seen = new Set<string>();
  const out: ProductVariantAttribute[] = [];
  for (const entry of raw) {
    const name = String(entry?.name || '').trim().slice(0, 48);
    const value = String(entry?.value || '').trim().slice(0, 80);
    if (!name || !value) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, value });
    if (out.length >= 8) break;
  }
  return out;
}

export function formatVariantAttributesLabel(
  variant?: Pick<ProductVariant, 'attributes'> | null
): string {
  const attrs = sanitizeVariantAttributes(variant?.attributes);
  if (attrs.length === 0) return '';
  return attrs.map((a) => `${a.name}: ${a.value}`).join(' • ');
}

export function deriveVariantLabel(
  variant: Pick<ProductVariant, 'label' | 'attributes'>,
  fallback = 'Standard Option'
): string {
  const explicit = String(variant.label || '').trim();
  if (explicit) return explicit;
  const attrs = sanitizeVariantAttributes(variant.attributes);
  if (attrs.length > 0) {
    return attrs.map((a) => a.value).join(' / ');
  }
  return fallback;
}

export function getVariantDisplayLabel(
  variant?: Pick<ProductVariant, 'label' | 'attributes'> | null,
  fallback = 'Standard Option'
): string {
  if (!variant) return fallback;
  const label = String(variant.label || '').trim();
  const attrSummary = formatVariantAttributesLabel(variant);
  if (label && attrSummary) {
    // Avoid repeating identical text if label is just the single attribute value
    if (variant.attributes?.some((a) => a.value.trim().toLowerCase() === label.toLowerCase()) && variant.attributes.length === 1) {
      return `${variant.attributes[0].name}: ${label}`;
    }
    return `${label} (${attrSummary})`;
  }
  return label || attrSummary || fallback;
}

export function sanitizeProductVariants(
  rawVariants?: ProductVariant[] | null,
  fallbackSkuPrefix = 'HO-VAR'
): ProductVariant[] {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) return [];
  return rawVariants.slice(0, 30).map((raw, idx) => {
    const cleanAttrs = sanitizeVariantAttributes(raw?.attributes);
    const cleanId =
      String(raw?.id || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || `var-${idx + 1}`;
    const cleanLabel =
      String(raw?.label || '').trim().slice(0, 120) ||
      (cleanAttrs.length > 0 ? cleanAttrs.map((a) => a.value).join(' / ').slice(0, 120) : `Option ${idx + 1}`);
    const cleanSku = String(raw?.sku || '')
      .trim()
      .toUpperCase()
      .slice(0, 64);
    const sellingPrice = Math.max(0, Math.round(Number(raw?.priceLkr) || 0));
    const origNum = Number(raw?.originalPriceLkr);
    const cleanOrig =
      Number.isFinite(origNum) && origNum > sellingPrice ? Math.round(origNum) : undefined;
    const cleanStock = Math.max(0, Math.round(Number(raw?.stockQuantity) || 0));
    const badgeText = String(raw?.badgeText || '').trim().slice(0, 40);

    return {
      id: cleanId,
      label: cleanLabel,
      ...(cleanSku ? { sku: cleanSku } : { sku: `${fallbackSkuPrefix}-${idx + 1}`.slice(0, 64) }),
      priceLkr: sellingPrice,
      ...(cleanOrig !== undefined ? { originalPriceLkr: cleanOrig } : {}),
      stockQuantity: cleanStock,
      ...(badgeText ? { badgeText } : {}),
      active: raw?.active !== false,
      ...(cleanAttrs.length > 0 ? { attributes: cleanAttrs } : {}),
    };
  });
}

export function getActiveVariants(
  product?: Pick<Product, 'variants'> | null
): ProductVariant[] {
  if (!Array.isArray(product?.variants)) return [];
  return product.variants.filter((v) => v.active !== false);
}

export function getEffectiveVariantsForStorefront(
  product?: Pick<Product, 'variationsEnabled' | 'variants'> | null
): ProductVariant[] {
  if (!product || !Array.isArray(product.variants)) return [];
  if (product.variationsEnabled) {
    return product.variants.filter((v) => v.active !== false);
  }
  return product.variants;
}

export function getVariantSellingPriceLkr(
  product: Pick<Product, 'priceLkr' | 'variationsEnabled'>,
  variant?: ProductVariant | null
): number {
  if (variant && Number.isFinite(Number(variant.priceLkr)) && Number(variant.priceLkr) > 0) {
    return Math.round(Number(variant.priceLkr));
  }
  return Math.max(0, Math.round(Number(product.priceLkr) || 0));
}

export function getVariantOriginalPriceLkr(
  product: Pick<Product, 'priceLkr' | 'originalPriceLkr' | 'variationsEnabled'>,
  variant?: ProductVariant | null
): number | undefined {
  const selling = getVariantSellingPriceLkr(product, variant);
  if (
    variant &&
    Number.isFinite(Number(variant.originalPriceLkr)) &&
    Number(variant.originalPriceLkr) > selling
  ) {
    return Math.round(Number(variant.originalPriceLkr));
  }
  if (
    !product.variationsEnabled &&
    Number.isFinite(Number(product.originalPriceLkr)) &&
    Number(product.originalPriceLkr) > selling
  ) {
    return Math.round(Number(product.originalPriceLkr));
  }
  return undefined;
}

export function resolveProductVariant(
  product: Pick<Product, 'variants' | 'variationsEnabled'>,
  ref?: {
    variantId?: string | null;
    variantLabel?: string | null;
    sku?: string | null;
  } | null,
  options?: { activeOnly?: boolean }
): ProductVariant | undefined {
  const pool = Array.isArray(product.variants) ? product.variants : [];
  if (pool.length === 0 || !ref) return undefined;
  const candidatePool = options?.activeOnly ? pool.filter((v) => v.active !== false) : pool;

  const id = String(ref.variantId || '').trim();
  if (id) {
    const byId = candidatePool.find((v) => v.id === id);
    if (byId) return byId;
  }

  const sku = String(ref.sku || '').trim().toLowerCase();
  if (sku) {
    const bySku = candidatePool.find((v) => String(v.sku || '').trim().toLowerCase() === sku);
    if (bySku) return bySku;
  }

  const label = String(ref.variantLabel || '').trim().toLowerCase();
  if (label) {
    const byLabel = candidatePool.find(
      (v) =>
        String(v.label || '').trim().toLowerCase() === label ||
        getVariantDisplayLabel(v).toLowerCase() === label ||
        formatVariantAttributesLabel(v).toLowerCase() === label
    );
    if (byLabel) return byLabel;
  }

  return undefined;
}

export function computeAggregateStockFromVariants(variants?: ProductVariant[] | null): number {
  if (!Array.isArray(variants) || variants.length === 0) return 0;
  return variants.reduce((sum, v) => {
    if (v.active === false) return sum;
    return sum + Math.max(0, Math.round(Number(v.stockQuantity) || 0));
  }, 0);
}

export function computeBaseSellingPriceFromVariants(
  variants?: ProductVariant[] | null,
  fallbackPrice = 0
): number {
  const activePrices = (variants || [])
    .filter((v) => v.active !== false)
    .map((v) => Math.round(Number(v.priceLkr) || 0))
    .filter((p) => p > 0);
  if (activePrices.length === 0) return Math.max(0, Math.round(fallbackPrice || 0));
  return Math.min(...activePrices);
}

export function validateProductVariations(
  variants: ProductVariant[],
  productSku?: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(variants) || variants.length === 0) {
    return { valid: false, errors: ['Add at least one variation when Product Variations is enabled.'] };
  }

  const activeCount = variants.filter((v) => v.active !== false).length;
  if (activeCount === 0) {
    errors.push('At least one variation must be Active when Product Variations is enabled.');
  }

  const seenSkus = new Map<string, number>();
  const baseSku = String(productSku || '').trim().toLowerCase();
  variants.forEach((v, idx) => {
    const rowNum = idx + 1;
    const cleanLabel = String(v.label || '').trim();
    const cleanAttrs = sanitizeVariantAttributes(v.attributes);
    if (!cleanLabel && cleanAttrs.length === 0) {
      errors.push(`Variation #${rowNum} requires a label or at least one attribute.`);
    }
    const cleanSku = String(v.sku || '').trim();
    if (!cleanSku) {
      errors.push(`Variation #${rowNum} requires a unique SKU.`);
    } else {
      const lower = cleanSku.toLowerCase();
      if (seenSkus.has(lower)) {
        errors.push(`Duplicate variation SKU "${cleanSku}" on variation #${rowNum} (already used on #${seenSkus.get(lower)}).`);
      } else {
        seenSkus.set(lower, rowNum);
      }
      if (baseSku && lower === baseSku && variants.length > 1) {
        errors.push(`Variation #${rowNum} SKU "${cleanSku}" duplicates the parent product SKU; give each variation a distinct SKU.`);
      }
    }
    const price = Number(v.priceLkr);
    if (!Number.isFinite(price) || price <= 0) {
      errors.push(`Variation #${rowNum} selling price must be greater than 0 LKR.`);
    }
    const orig = Number(v.originalPriceLkr);
    if (v.originalPriceLkr !== undefined && Number.isFinite(orig) && orig > 0 && orig < price) {
      errors.push(`Variation #${rowNum} original/compare price cannot be lower than its selling price.`);
    }
    const stock = Number(v.stockQuantity);
    if (!Number.isFinite(stock) || stock < 0) {
      errors.push(`Variation #${rowNum} stock quantity cannot be negative.`);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface ProductListingPriceSummary {
  minPriceLkr: number;
  maxPriceLkr: number;
  hasPriceRange: boolean;
  originalPriceLkr?: number;
  activeVariantsCount: number;
  inStockVariantsCount: number;
  defaultVariant?: ProductVariant;
}

export function getProductListingPriceSummary(product: Product): ProductListingPriceSummary {
  if (!hasVariationsEnabled(product)) {
    const price = Math.max(0, Math.round(Number(product.priceLkr) || 0));
    const orig =
      product.originalPriceLkr && product.originalPriceLkr > price
        ? Math.round(product.originalPriceLkr)
        : undefined;
    return {
      minPriceLkr: price,
      maxPriceLkr: price,
      hasPriceRange: false,
      originalPriceLkr: orig,
      activeVariantsCount: Array.isArray(product.variants) ? product.variants.length : 0,
      inStockVariantsCount: product.stockQuantity > 0 ? 1 : 0,
      defaultVariant: Array.isArray(product.variants) ? product.variants[0] : undefined,
    };
  }

  const active = getActiveVariants(product);
  const pool = active.length > 0 ? active : product.variants || [];
  const prices = pool
    .map((v) => getVariantSellingPriceLkr(product, v))
    .filter((p) => p > 0);
  const minPriceLkr = prices.length > 0 ? Math.min(...prices) : Math.max(0, Math.round(product.priceLkr || 0));
  const maxPriceLkr = prices.length > 0 ? Math.max(...prices) : minPriceLkr;

  const sortedByPrice = [...pool].sort(
    (a, b) => getVariantSellingPriceLkr(product, a) - getVariantSellingPriceLkr(product, b)
  );
  const defaultVariant = sortedByPrice.find((v) => (v.stockQuantity || 0) > 0) || sortedByPrice[0];
  const minOrig = getVariantOriginalPriceLkr(product, defaultVariant);

  return {
    minPriceLkr,
    maxPriceLkr,
    hasPriceRange: minPriceLkr !== maxPriceLkr,
    originalPriceLkr: minOrig,
    activeVariantsCount: active.length,
    inStockVariantsCount: active.filter((v) => (v.stockQuantity || 0) > 0).length,
    defaultVariant,
  };
}

export function deriveProductAvailabilityStatus(
  stockQuantity: number,
  currentStatus?: AvailabilityStatus
): AvailabilityStatus {
  if (currentStatus === 'preorder') return 'preorder';
  if (stockQuantity <= 0) return 'out_of_stock';
  if (stockQuantity <= 5) return 'low_stock';
  return 'in_stock';
}

export interface VariantStockDeltaInput {
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  quantityDelta: number;
}

export function applyVariantStockDeltas(params: {
  product: Product;
  deltas: VariantStockDeltaInput[];
  allowNegativePreorder?: boolean;
}): {
  variants: ProductVariant[];
  stockQuantity: number;
  availabilityStatus: AvailabilityStatus;
  touchedVariantIds: string[];
} {
  const { product, deltas, allowNegativePreorder = false } = params;
  const hasVarMode = hasVariationsEnabled(product);
  const currentVariants = Array.isArray(product.variants)
    ? product.variants.map((v) => ({ ...v }))
    : [];
  const touchedVariantIds = new Set<string>();
  let totalDeltaForNonVarProduct = 0;

  for (const deltaEntry of deltas) {
    const delta = Math.round(Number(deltaEntry.quantityDelta) || 0);
    if (!Number.isFinite(delta) || delta === 0) continue;

    if (currentVariants.length === 0) {
      totalDeltaForNonVarProduct += delta;
      continue;
    }

    const matched = resolveProductVariant(
      { variants: currentVariants, variationsEnabled: product.variationsEnabled },
      {
        variantId: deltaEntry.variantId,
        variantLabel: deltaEntry.variantLabel,
        sku: deltaEntry.sku,
      },
      { activeOnly: false }
    );

    let targetIndex = matched ? currentVariants.findIndex((v) => v.id === matched.id) : -1;

    if (targetIndex < 0) {
      if (hasVarMode) {
        if (delta < 0) {
          const requestedLabel = deltaEntry.variantLabel || deltaEntry.sku || deltaEntry.variantId || 'selected option';
          throw new Error(
            `Variation "${requestedLabel}" could not be matched on "${product.name}". Please re-select a valid product variation.`
          );
        }
        // Restock/delete reversal fallback if legacy item lacked variantId: match single variant if only 1 exists
        if (currentVariants.length === 1) {
          targetIndex = 0;
        } else {
          totalDeltaForNonVarProduct += delta;
          continue;
        }
      } else {
        targetIndex = 0;
      }
    }

    const target = currentVariants[targetIndex];
    if (hasVarMode && delta < 0 && target.active === false) {
      throw new Error(`Variation "${target.label}" for "${product.name}" is inactive and cannot be sold.`);
    }

    const currentVarStock = Math.max(0, Math.round(Number(target.stockQuantity) || 0));
    const nextVarStock = currentVarStock + delta;
    if (nextVarStock < 0 && !allowNegativePreorder) {
      throw new Error(
        `Insufficient stock for "${product.name}" (${target.label}). Available: ${currentVarStock}, requested reduction: ${Math.abs(delta)}.`
      );
    }

    currentVariants[targetIndex] = {
      ...target,
      stockQuantity: Math.max(0, nextVarStock),
    };
    touchedVariantIds.add(target.id);
    totalDeltaForNonVarProduct += delta;
  }

  let nextStockQuantity: number;
  if (hasVarMode) {
    nextStockQuantity = computeAggregateStockFromVariants(currentVariants);
  } else {
    const baseStock = Math.max(0, Math.round(Number(product.stockQuantity) || 0));
    const computed = baseStock + totalDeltaForNonVarProduct;
    if (computed < 0 && !allowNegativePreorder) {
      throw new Error(
        `Insufficient stock for "${product.name}". Available: ${baseStock}, requested reduction: ${Math.abs(totalDeltaForNonVarProduct)}.`
      );
    }
    nextStockQuantity = Math.max(0, computed);
  }

  const nextAvail = deriveProductAvailabilityStatus(
    nextStockQuantity,
    product.availabilityStatus
  );

  return {
    variants: currentVariants,
    stockQuantity: nextStockQuantity,
    availabilityStatus: nextAvail,
    touchedVariantIds: Array.from(touchedVariantIds),
  };
}
