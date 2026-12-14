import { Product } from './types';

export const SKIN_TYPE_OPTIONS = [
  'All Skin Types',
  'Oily Skin',
  'Dry Skin',
  'Combination Skin',
  'Normal Skin',
  'Sensitive Skin',
] as const;

export const SKIN_CONCERN_OPTIONS = [
  'Acne & Blemishes',
  'Large Pores',
  'Dryness & Dehydration',
  'Uneven Skin Tone',
  'Dullness',
  'Fine Lines & Skin Texture',
] as const;

export type SkinTypeOption = (typeof SKIN_TYPE_OPTIONS)[number];
export type SkinConcernOption = (typeof SKIN_CONCERN_OPTIONS)[number];

const CANONICAL_SKIN_TYPE_MAP = new Map<string, SkinTypeOption>(
  SKIN_TYPE_OPTIONS.map((opt) => [opt.toLowerCase(), opt])
);

const CANONICAL_SKIN_CONCERN_MAP = new Map<string, SkinConcernOption>(
  SKIN_CONCERN_OPTIONS.map((opt) => [opt.toLowerCase(), opt])
);

export function sanitizeSkinTypes(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const canonical = CANONICAL_SKIN_TYPE_MAP.get(trimmed.toLowerCase()) || trimmed.slice(0, 60);
    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(canonical);
    if (out.length >= 10) break;
  }

  return out;
}

export function sanitizeSkinConcerns(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const canonical = CANONICAL_SKIN_CONCERN_MAP.get(trimmed.toLowerCase()) || trimmed.slice(0, 80);
    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(canonical);
    if (out.length >= 15) break;
  }

  return out;
}

export function matchesSkincareFilters(
  product: Pick<Product, 'skinTypes' | 'skinConcerns'>,
  selectedSkinTypes: readonly string[],
  selectedSkinConcerns: readonly string[]
): boolean {
  const cleanTypes = selectedSkinTypes.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const cleanConcerns = selectedSkinConcerns.map((s) => s.trim().toLowerCase()).filter(Boolean);

  if (cleanTypes.length > 0) {
    const productTypes = Array.isArray(product.skinTypes)
      ? product.skinTypes.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : [];

    if (productTypes.length === 0) {
      return false;
    }

    const typeMatched =
      productTypes.includes('all skin types') ||
      cleanTypes.some((selected) => productTypes.includes(selected));

    if (!typeMatched) {
      return false;
    }
  }

  if (cleanConcerns.length > 0) {
    const productConcerns = Array.isArray(product.skinConcerns)
      ? product.skinConcerns.map((c) => c.trim().toLowerCase()).filter(Boolean)
      : [];

    if (productConcerns.length === 0) {
      return false;
    }

    const concernMatched = cleanConcerns.some((selected) => productConcerns.includes(selected));
    if (!concernMatched) {
      return false;
    }
  }

  return true;
}

export function normalizeWhatsAppDigitsStrict(rawNumber?: string | null): string {
  if (typeof rawNumber !== 'string') return '';
  let digits = rawNumber.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `94${digits.slice(1)}`;
  }
  if (digits.length < 8 || digits.length > 15) {
    return '';
  }
  return digits;
}

export function buildSkincareAdviceMessage(params?: {
  skinTypes?: readonly string[];
  skinConcerns?: readonly string[];
  productName?: string;
}): string {
  const skinTypes = (params?.skinTypes || []).map((s) => s.trim()).filter(Boolean);
  const skinConcerns = (params?.skinConcerns || []).map((s) => s.trim()).filter(Boolean);
  const productName = (params?.productName || '').trim();

  const lines: string[] = [
    'Hello HI OPPA Skincare Advisor, I would like personalized Korean skincare advice.',
  ];

  if (productName) {
    lines.push(`Product of interest: ${productName}`);
  }
  if (skinTypes.length > 0) {
    lines.push(`Skin Type: ${skinTypes.join(', ')}`);
  }
  if (skinConcerns.length > 0) {
    lines.push(`Skin Concerns: ${skinConcerns.join(', ')}`);
  }

  lines.push('Could you recommend the best routine and authentic products for my skin?');
  return lines.join('\n');
}

export function buildSkincareAdviceWhatsAppUrl(params: {
  whatsappNumber?: string | null;
  skinTypes?: readonly string[];
  skinConcerns?: readonly string[];
  productName?: string;
}): {
  configured: boolean;
  url: string | null;
  message: string;
  digits: string;
} {
  const digits = normalizeWhatsAppDigitsStrict(params.whatsappNumber);
  const message = buildSkincareAdviceMessage({
    skinTypes: params.skinTypes,
    skinConcerns: params.skinConcerns,
    productName: params.productName,
  });

  if (!digits) {
    return {
      configured: false,
      url: null,
      message,
      digits: '',
    };
  }

  return {
    configured: true,
    url: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`,
    message,
    digits,
  };
}
