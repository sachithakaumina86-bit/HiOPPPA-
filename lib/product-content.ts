import { Product } from './types';

export const PRODUCT_CONTENT_FIELD_LIMITS = {
  shortDescription: 500,
  description: 6000,
  howToUse: 4000,
  keyIngredientsText: 4000,
  ingredientScience: 4000,
  importedIngredients: 4000,
  shippingInformation: 4000,
  importantInformation: 4000,
} as const;

export type ProductContentFieldKey =
  | 'howToUse'
  | 'keyIngredientsText'
  | 'ingredientScience'
  | 'importedIngredients'
  | 'shippingInformation'
  | 'importantInformation';

export type ProductDetailTabId =
  | 'details'
  | 'usage'
  | 'ingredients'
  | 'science'
  | 'importedIngredients'
  | 'shipping'
  | 'important';

export interface ProductDetailTabDef {
  id: ProductDetailTabId;
  label: string;
}

export interface ProductContentDraftValues {
  shortDescription: string;
  description: string;
  howToUse: string;
  keyIngredientsText: string;
  ingredientScience: string;
  importedIngredients: string;
  shippingInformation: string;
  importantInformation: string;
}

export interface SanitizedProductContentFields {
  howToUse?: string;
  keyIngredientsText?: string;
  ingredientScience?: string;
  importedIngredients?: string;
  shippingInformation?: string;
  importantInformation?: string;
}

export interface ParsedLegacySections {
  parsed: boolean;
  details: string;
  howToUse: string;
  keyIngredients: string;
  ingredientScience: string;
  importedIngredients: string;
  shippingInformation: string;
  importantInformation: string;
}

export interface ResolvedProductDisplayContent {
  topShortDescription: string;
  detailsText: string;
  benefits: string[];
  howToUseText: string;
  usageSteps: { step: number; title: string; detail: string }[];
  keyIngredientsText: string;
  keyIngredients: { name: string; role: string }[];
  inciFormula: string;
  ingredientScienceText: string;
  clinicalMetrics: NonNullable<Product['clinicalMetrics']>;
  clinicalNote: string;
  importedIngredientsText: string;
  shippingInformationText: string;
  importantInformationText: string;
  tabs: ProductDetailTabDef[];
  usedLegacyParser: boolean;
}

type LegacySectionBucket =
  | 'details'
  | 'howToUse'
  | 'keyIngredients'
  | 'ingredientScience'
  | 'importedIngredients'
  | 'shippingInformation'
  | 'importantInformation';

interface HeadingMatcher {
  bucket: LegacySectionBucket;
  preserveHeadingInDetails?: boolean;
  patterns: RegExp[];
}

const LEGACY_HEADING_MATCHERS: HeadingMatcher[] = [
  {
    bucket: 'howToUse',
    patterns: [
      /^how\s+to\s+use$/i,
      /^usage\s+instructions?$/i,
      /^directions?(?:\s+for\s+use)?$/i,
      /^usage$/i,
    ],
  },
  {
    bucket: 'keyIngredients',
    patterns: [
      /^key\s+ingredients?$/i,
      /^active\s+ingredients?$/i,
      /^ingredients?$/i,
    ],
  },
  {
    bucket: 'ingredientScience',
    patterns: [
      /^science\s*\/\s*ingredient\s+science$/i,
      /^ingredient\s+science$/i,
      /^science$/i,
      /^clinical\s+(?:notes?|results?|data)$/i,
    ],
  },
  {
    bucket: 'importedIngredients',
    patterns: [
      /^imported\s+ingredients?$/i,
      /^origin\s*(?:&|and)\s*ingredients?$/i,
    ],
  },
  {
    bucket: 'shippingInformation',
    patterns: [
      /^shipping\s+information$/i,
      /^delivery\s+information$/i,
      /^shipping\s*(?:&|and)\s*delivery$/i,
      /^shipping$/i,
      /^delivery$/i,
    ],
  },
  {
    bucket: 'importantInformation',
    patterns: [
      /^important\s+information(?:\s*\/\s*warnings?)?$/i,
      /^precautions?(?:\s*(?:&|and|\/)\s*warnings?)?$/i,
      /^warnings?(?:\s*(?:&|and|\/)\s*precautions?)?$/i,
      /^cautions?$/i,
      /^safety\s+information$/i,
    ],
  },
  {
    bucket: 'details',
    preserveHeadingInDetails: true,
    patterns: [
      /^product\s+features?$/i,
      /^product\s+details?(?:\s*(?:&|and)\s*benefits?)?$/i,
      /^key\s+benefits?$/i,
      /^benefits?$/i,
      /^suitable\s+skin\s+types?$/i,
      /^skin\s+types?$/i,
      /^targeted\s+skin\s+concerns?$/i,
      /^skin\s+concerns?$/i,
      /^concerns?$/i,
      /^product\s+information$/i,
      /^additional\s+information$/i,
      /^specifications?$/i,
      /^overview$/i,
      /^description$/i,
    ],
  },
];

const OPTIONAL_CONTENT_KEYS: ProductContentFieldKey[] = [
  'howToUse',
  'keyIngredientsText',
  'ingredientScience',
  'importedIngredients',
  'shippingInformation',
  'importantInformation',
];

function cleanOptionalText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\r\n/g, '\n').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/**
 * Sanitizes the 6 optional multiline product content fields for safe Firestore persistence.
 * Empty or whitespace-only values become undefined so Firestore strips them cleanly.
 */
export function sanitizeProductContentFields(
  product: Partial<Record<ProductContentFieldKey, unknown>>
): SanitizedProductContentFields {
  const result: SanitizedProductContentFields = {};
  for (const key of OPTIONAL_CONTENT_KEYS) {
    const cleaned = cleanOptionalText(product[key], PRODUCT_CONTENT_FIELD_LIMITS[key]);
    if (cleaned !== undefined) {
      result[key] = cleaned;
    }
  }
  return result;
}

/**
 * Normalizes whitespace and casing to compare whether two text blocks are duplicates.
 */
export function isNormalizedSameText(a?: string | null, b?: string | null): boolean {
  const normA = (a || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const normB = (b || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return Boolean(normA) && normA === normB;
}

/**
 * Extracts a normalized heading candidate from a standalone line.
 * Rejects long prose sentences so normal paragraphs are never misclassified as headings.
 */
function matchLegacyHeading(rawLine: string): { bucket: LegacySectionBucket; label: string; preserveHeadingInDetails: boolean; inlineContent: string } | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Strip optional leading markdown hashes, bullets, or emoji-free symbols
  const strippedPrefix = trimmed.replace(/^(?:#{1,6}\s+|[-*•▪▸■◆◇✓✔✅✦✨]\s*)/, '').trim();
  if (!strippedPrefix) return null;

  // Support markdown bold heading lines: "**How to Use:** ..." or "**How to Use**"
  let candidate = strippedPrefix;
  let inlineContent = '';

  const boldMatch = strippedPrefix.match(/^\*\*([^*]{2,64})\*\*\s*(?::\s*(.*))?$/);
  if (boldMatch) {
    candidate = boldMatch[1].trim().replace(/:\s*$/, '');
    inlineContent = (boldMatch[2] || '').trim();
  } else {
    // Support standalone heading with optional trailing colon, e.g. "How to Use:" or "Key Ingredients"
    const colonIdx = strippedPrefix.indexOf(':');
    if (colonIdx > 0 && colonIdx <= 60) {
      const beforeColon = strippedPrefix.slice(0, colonIdx).trim();
      const afterColon = strippedPrefix.slice(colonIdx + 1).trim();
      // Only treat inline content after colon as a heading split if it's a known label
      candidate = beforeColon;
      inlineContent = afterColon;
    } else if (strippedPrefix.length > 64 || /[.!?]$/.test(strippedPrefix)) {
      return null;
    }
  }

  // Strip trailing colon/punctuation for pattern check
  const normalizedHeading = candidate.replace(/[:\-–—]+$/, '').replace(/\s+/g, ' ').trim();
  if (!normalizedHeading || normalizedHeading.length > 60) return null;

  for (const matcher of LEGACY_HEADING_MATCHERS) {
    if (matcher.patterns.some((re) => re.test(normalizedHeading))) {
      return {
        bucket: matcher.bucket,
        label: normalizedHeading,
        preserveHeadingInDetails: Boolean(matcher.preserveHeadingInDetails),
        inlineContent,
      };
    }
  }

  return null;
}

/**
 * Checks whether a legacy description appears to contain recognizable section headings.
 */
export function hasLegacySectionHeadings(description?: string | null): boolean {
  if (!description || !description.trim()) return false;
  const lines = description.replace(/\r\n/g, '\n').split('\n');
  let matches = 0;
  for (const line of lines) {
    if (matchLegacyHeading(line)) {
      matches += 1;
      if (matches >= 1) return true;
    }
  }
  return false;
}

function joinBlocks(blocks: string[]): string {
  return blocks
    .map((b) => b.trim())
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

/**
 * Conservatively parses recognizable legacy headings from a single `description` field.
 * If no headings are confidently recognized, returns the full original description inside `details`
 * with `parsed: false`. Never discards text or invents content.
 */
export function parseLegacyDescriptionSections(description?: string | null): ParsedLegacySections {
  const empty: ParsedLegacySections = {
    parsed: false,
    details: '',
    howToUse: '',
    keyIngredients: '',
    ingredientScience: '',
    importedIngredients: '',
    shippingInformation: '',
    importantInformation: '',
  };

  if (!description) return empty;
  const normalized = description.replace(/\r\n/g, '\n').trim();
  if (!normalized) return empty;

  const lines = normalized.split('\n');
  const buckets: Record<LegacySectionBucket, string[]> = {
    details: [],
    howToUse: [],
    keyIngredients: [],
    ingredientScience: [],
    importedIngredients: [],
    shippingInformation: [],
    importantInformation: [],
  };

  let currentBucket: LegacySectionBucket = 'details';
  let currentLines: string[] = [];
  let matchedHeadingCount = 0;
  let matchedNonDetailsHeadingCount = 0;

  const flush = () => {
    const chunk = currentLines.join('\n').trim();
    if (chunk) {
      buckets[currentBucket].push(chunk);
    }
    currentLines = [];
  };

  for (const rawLine of lines) {
    const match = matchLegacyHeading(rawLine);
    if (match) {
      matchedHeadingCount += 1;
      if (match.bucket !== 'details') {
        matchedNonDetailsHeadingCount += 1;
      }
      flush();
      currentBucket = match.bucket;
      if (match.bucket === 'details' && match.preserveHeadingInDetails) {
        currentLines.push(match.inlineContent ? `${match.label}: ${match.inlineContent}` : match.label);
      } else if (match.inlineContent) {
        currentLines.push(match.inlineContent);
      }
      continue;
    }
    currentLines.push(rawLine);
  }
  flush();

  // If no recognizable heading was found, keep the original description intact in details
  if (matchedHeadingCount === 0 || (matchedNonDetailsHeadingCount === 0 && buckets.details.length <= 1)) {
    return {
      ...empty,
      parsed: false,
      details: normalized,
    };
  }

  return {
    parsed: matchedNonDetailsHeadingCount > 0,
    details: joinBlocks(buckets.details),
    howToUse: joinBlocks(buckets.howToUse),
    keyIngredients: joinBlocks(buckets.keyIngredients),
    ingredientScience: joinBlocks(buckets.ingredientScience),
    importedIngredients: joinBlocks(buckets.importedIngredients),
    shippingInformation: joinBlocks(buckets.shippingInformation),
    importantInformation: joinBlocks(buckets.importantInformation),
  };
}

/**
 * Resolves storefront display content for both the top Product Summary and the lower
 * tabbed Product Information sections without duplicating the full description or showing empty tabs.
 */
export function resolveProductDisplayContent(product: Product): ResolvedProductDisplayContent {
  const rawShort = (product.shortDescription || '').replace(/\r\n/g, '\n').trim();
  const rawDescription = (product.description || '').replace(/\r\n/g, '\n').trim();

  // Top summary ONLY shows shortDescription; never falls back to long description.
  // If someone pasted a long full description verbatim into shortDescription, suppress it at the top.
  const isLongDuplicateShort =
    Boolean(rawShort) &&
    Boolean(rawDescription) &&
    isNormalizedSameText(rawShort, rawDescription) &&
    rawShort.length > 280;

  const topShortDescription = isLongDuplicateShort ? '' : rawShort;

  const parsedLegacy = parseLegacyDescriptionSections(rawDescription);

  const explicitHowToUse = cleanOptionalText(product.howToUse, PRODUCT_CONTENT_FIELD_LIMITS.howToUse) || '';
  const explicitKeyIngredients = cleanOptionalText(product.keyIngredientsText, PRODUCT_CONTENT_FIELD_LIMITS.keyIngredientsText) || '';
  const explicitScience = cleanOptionalText(product.ingredientScience, PRODUCT_CONTENT_FIELD_LIMITS.ingredientScience) || '';
  const explicitImported = cleanOptionalText(product.importedIngredients, PRODUCT_CONTENT_FIELD_LIMITS.importedIngredients) || '';
  const explicitShipping = cleanOptionalText(product.shippingInformation, PRODUCT_CONTENT_FIELD_LIMITS.shippingInformation) || '';
  const explicitImportant = cleanOptionalText(product.importantInformation, PRODUCT_CONTENT_FIELD_LIMITS.importantInformation) || '';

  // Explicit dedicated fields always take priority over legacy-parsed sections.
  const howToUseText = explicitHowToUse || parsedLegacy.howToUse;
  const keyIngredientsText = explicitKeyIngredients || parsedLegacy.keyIngredients;
  const ingredientScienceText = explicitScience || parsedLegacy.ingredientScience;
  const importedIngredientsText = explicitImported || parsedLegacy.importedIngredients;
  const shippingInformationText = explicitShipping || parsedLegacy.shippingInformation;
  const importantInformationText = explicitImportant || parsedLegacy.importantInformation;

  // Avoid repeating identical concise shortDescription verbatim in Product Details & Benefits.
  let detailsText = parsedLegacy.details;
  if (
    topShortDescription &&
    detailsText &&
    isNormalizedSameText(topShortDescription, detailsText)
  ) {
    detailsText = '';
  }

  const benefits = Array.isArray(product.benefits)
    ? product.benefits.map((b) => (b || '').trim()).filter(Boolean)
    : [];
  const usageSteps = Array.isArray(product.usageSteps)
    ? product.usageSteps.filter((s) => s && (s.title?.trim() || s.detail?.trim()))
    : [];
  const keyIngredients = Array.isArray(product.keyIngredients)
    ? product.keyIngredients.filter((ing) => ing && (ing.name?.trim() || ing.role?.trim()))
    : [];
  const inciFormula = (product.inciFormula || '').trim();
  const clinicalMetrics = Array.isArray(product.clinicalMetrics) ? product.clinicalMetrics : [];
  const clinicalNote = (product.clinicalNote || '').trim();

  const tabs: ProductDetailTabDef[] = [];
  if (detailsText || benefits.length > 0) {
    tabs.push({ id: 'details', label: 'Product Details & Benefits' });
  }
  if (howToUseText || usageSteps.length > 0) {
    tabs.push({ id: 'usage', label: 'How to Use' });
  }
  if (keyIngredientsText || keyIngredients.length > 0 || inciFormula) {
    tabs.push({ id: 'ingredients', label: 'Key Ingredients' });
  }
  if (ingredientScienceText || clinicalMetrics.length > 0 || clinicalNote) {
    tabs.push({ id: 'science', label: 'Science' });
  }
  if (importedIngredientsText) {
    tabs.push({ id: 'importedIngredients', label: 'Imported Ingredients' });
  }
  if (shippingInformationText) {
    tabs.push({ id: 'shipping', label: 'Shipping Information' });
  }
  if (importantInformationText) {
    tabs.push({ id: 'important', label: 'Important Information' });
  }

  return {
    topShortDescription,
    detailsText,
    benefits,
    howToUseText,
    usageSteps,
    keyIngredientsText,
    keyIngredients,
    inciFormula,
    ingredientScienceText,
    clinicalMetrics,
    clinicalNote,
    importedIngredientsText,
    shippingInformationText,
    importantInformationText,
    tabs,
    usedLegacyParser: parsedLegacy.parsed,
  };
}
