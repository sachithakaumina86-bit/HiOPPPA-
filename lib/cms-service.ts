import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import {
  DEFAULT_BRANDS,
  DEFAULT_CATEGORIES,
  DEFAULT_COLLECTIONS,
  DEFAULT_CONTACT_SETTINGS,
  DEFAULT_FOOTER_SETTINGS,
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_MEDIA_ITEMS,
  DEFAULT_NAVIGATION,
  DEFAULT_OFFERS,
  DEFAULT_POLICIES,
  DEFAULT_PRODUCTS,
  DEFAULT_SEO_SETTINGS,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_WEBSITE_SETTINGS,
  DEFAULT_DIRECTOR_EMAIL,
  HERO_DEFAULT_VIDEO_URL,
  OWNER_FIREBASE_UID,
} from './cms-defaults';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import {
  ALLOWED_MEDIA_MIME_TYPES,
  inferMimeTypeFromFile,
  normalizeExternalImageUrl,
  optimizeImageFile,
} from './image-utils';
import { PRODUCT_CONTENT_FIELD_LIMITS, sanitizeProductContentFields } from './product-content';
import { sanitizeSkinConcerns, sanitizeSkinTypes } from './skincare';
import {
  computeAggregateStockFromVariants,
  computeBaseSellingPriceFromVariants,
  deriveProductAvailabilityStatus,
  sanitizeProductVariants,
  validateProductVariations,
} from './variations';
import {
  ActivityLogEntry,
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  ContactNumberEntry,
  ContactSettings,
  FooterSettings,
  HomepageSection,
  MediaItem,
  NavigationConfig,
  Product,
  SeoSettings,
  SocialLinkItem,
  WebsitePolicy,
  WebsiteSettings,
  WorkspaceAccessConfig,
} from './types';

export function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function toSafeId(input: string, fallbackPrefix = 'item'): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 110);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export function toExactDocId(input: string): string {
  return String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Timestamp || value instanceof Date) return false;
  // Firestore FieldValue sentinels (e.g. serverTimestamp(), increment()) carry non-Object prototypes
  // or internal _methodName markers — preserve them intact for Firestore SDK serialization.
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if ('_methodName' in value) return false;
  return true;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return undefined;
}

export function normalizeDoc<T extends object>(raw: Record<string, unknown>, id: string): T {
  return {
    ...raw,
    id: (raw.id as string) || id,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  } as unknown as T;
}

export function isOfferCurrentlyActive(offer: CmsOffer, referenceDate = new Date()): boolean {
  if (offer.status !== 'published' || !offer.active) return false;
  const start = offer.startDate ? new Date(`${offer.startDate}T00:00:00`) : null;
  const end = offer.endDate ? new Date(`${offer.endDate}T23:59:59`) : null;
  if (start && !Number.isNaN(start.getTime()) && referenceDate < start) return false;
  if (end && !Number.isNaN(end.getTime()) && referenceDate > end) return false;
  return true;
}

export function applyActiveOffersToProduct(product: Product, activeOffers: CmsOffer[]): Product {
  const matching = activeOffers.filter((offer) => {
    if (!isOfferCurrentlyActive(offer)) return false;
    if (offer.targetType === 'products') return offer.targetIds.includes(product.id);
    if (offer.targetType === 'categories') return offer.targetIds.includes(product.mainCategory);
    if (offer.targetType === 'brands') return offer.targetIds.includes(product.brandSlug);
    return false;
  });

  if (matching.length === 0) return product;

  if (product.variationsEnabled && Array.isArray(product.variants) && product.variants.length > 0) {
    let anyDiscounted = false;
    let appliedBadge = product.badge;

    const discountedVariants = product.variants.map((variant) => {
      const varOrig =
        variant.originalPriceLkr && variant.originalPriceLkr > variant.priceLkr
          ? variant.originalPriceLkr
          : variant.priceLkr;
      let varBestPrice = variant.priceLkr;
      let varBestOffer: CmsOffer | null = null;

      for (const offer of matching) {
        const candidate =
          offer.discountType === 'percentage'
            ? Math.max(0, Math.round(varOrig * (1 - offer.discountValue / 100)))
            : Math.max(0, Math.round(varOrig - offer.discountValue));
        if (candidate < varBestPrice) {
          varBestPrice = candidate;
          varBestOffer = offer;
        }
      }

      if (!varBestOffer || varBestPrice >= variant.priceLkr) {
        return variant;
      }

      anyDiscounted = true;
      if (!appliedBadge && varBestOffer.badgeText) {
        appliedBadge = varBestOffer.badgeText;
      }
      return {
        ...variant,
        priceLkr: varBestPrice,
        originalPriceLkr: varOrig,
      };
    });

    if (!anyDiscounted) return product;

    const minActive = computeBaseSellingPriceFromVariants(discountedVariants, product.priceLkr);
    const activeMatchedOrig = discountedVariants
      .filter((v) => v.active !== false && v.priceLkr === minActive)
      .map((v) => v.originalPriceLkr)
      .find((orig): orig is number => Boolean(orig && orig > minActive));

    return {
      ...product,
      priceLkr: minActive,
      originalPriceLkr: activeMatchedOrig ?? product.originalPriceLkr,
      badge: appliedBadge,
      isSpecialOffer: true,
      variants: discountedVariants,
    };
  }

  let bestPrice = product.priceLkr;
  let bestOffer: CmsOffer | null = null;
  const basePrice = product.originalPriceLkr && product.originalPriceLkr > product.priceLkr
    ? product.originalPriceLkr
    : product.priceLkr;

  for (const offer of matching) {
    const candidate =
      offer.discountType === 'percentage'
        ? Math.max(0, Math.round(basePrice * (1 - offer.discountValue / 100)))
        : Math.max(0, Math.round(basePrice - offer.discountValue));
    if (candidate < bestPrice) {
      bestPrice = candidate;
      bestOffer = offer;
    }
  }

  if (!bestOffer || bestPrice >= product.priceLkr) {
    return product;
  }

  const syncedVariants =
    product.variants && product.variants.length > 0
      ? product.variants.map((v, idx) =>
          idx === 0 ? { ...v, priceLkr: bestPrice, originalPriceLkr: basePrice } : v
        )
      : product.variants;

  return {
    ...product,
    priceLkr: bestPrice,
    originalPriceLkr: basePrice,
    badge: bestOffer.badgeText || product.badge,
    isSpecialOffer: true,
    variants: syncedVariants,
  };
}

export async function logAdminActivity(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      id,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action.slice(0, 60),
      entityType: params.entityType.slice(0, 60),
      entityId: params.entityId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

export function subscribeActivityLogs(
  callback: (logs: ActivityLogEntry[]) => void,
  maxItems = 25
): () => void {
  const q = query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<ActivityLogEntry>(d.data(), d.id)));
    },
    (err) => {
      console.warn('Activity logs listener issue:', err);
    }
  );
}

// Generic admin collection subscription (bounded for quota efficiency)
export function subscribeAdminCollection<T extends object>(
  collectionName: string,
  callback: (items: T[]) => void,
  onError?: (err: unknown) => void,
  maxItems = 250
): () => void {
  const q = query(collection(db, collectionName), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<T>(d.data(), d.id)));
    },
    (err) => {
      if (onError) onError(err);
      else console.error(`Error subscribing to ${collectionName}:`, err);
    }
  );
}

async function saveEntityDoc<T extends { id?: string; createdAt?: unknown }>(
  collectionName: string,
  docId: string,
  data: T,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  const safeId = toSafeId(docId, collectionName);
  const refDoc = doc(db, collectionName, safeId);
  const path = `${collectionName}/${safeId}`;
  try {
    const existingSnap = await getDoc(refDoc);
    const cleaned = stripUndefined({
      ...data,
      id: safeId,
    }) as Record<string, unknown>;
    delete cleaned.createdAt;
    delete cleaned.updatedAt;

    if (existingSnap.exists()) {
      await setDoc(refDoc, {
        ...cleaned,
        createdAt: existingSnap.data().createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (actor) {
      await logAdminActivity({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: actor.action,
        entityType: collectionName,
        entityId: safeId,
        summary: actor.summary,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function saveSingletonDoc<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string,
  data: T,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    const cleaned = stripUndefined({
      ...data,
      id: docId,
    }) as Record<string, unknown>;
    delete cleaned.updatedAt;
    await setDoc(doc(db, collectionName, docId), {
      ...cleaned,
      updatedAt: serverTimestamp(),
    });
    if (actor) {
      await logAdminActivity({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: actor.action,
        entityType: collectionName,
        entityId: docId,
        summary: actor.summary,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function deleteEntityDoc(
  collectionName: string,
  docId: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
    if (actor) {
      await logAdminActivity({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'delete',
        entityType: collectionName,
        entityId: docId,
        summary: actor.summary,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

let catalogInitializedCache = false;
let catalogSyncPromise: Promise<void> | null = null;

async function autoSyncCatalogIfNeeded(actor?: { uid: string; email: string }): Promise<void> {
  if (catalogInitializedCache) return;
  const activeUid = actor?.uid || auth.currentUser?.uid || '';
  if (activeUid !== OWNER_FIREBASE_UID) {
    // Only the primary Owner can initialize Owner-only storefront singleton documents
    return;
  }
  if (!catalogSyncPromise) {
    const effectiveActor = actor || {
      uid: activeUid || OWNER_FIREBASE_UID,
      email: auth.currentUser?.email || 'hioppa.lk@gmail.com',
    };
    catalogSyncPromise = ensureStorefrontSynced(effectiveActor)
      .then(() => {
        catalogInitializedCache = true;
      })
      .finally(() => {
        catalogSyncPromise = null;
      });
  }
  await catalogSyncPromise;
}

export async function saveProduct(
  product: Product,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  const safeName = (product.name || 'HI OPPA Korean Product').trim().slice(0, 200) || 'HI OPPA Korean Product';
  const safeId = toSafeId(product.id || product.slug || safeName, 'prod');
  const safeSku = (product.sku || safeId.toUpperCase()).trim().slice(0, 64) || safeId.toUpperCase();
  const safeBrand = (product.brand || 'HI OPPA').trim().slice(0, 120) || 'HI OPPA';
  const safeMainCategory = (product.mainCategory || 'k-beauty').trim().slice(0, 120) || 'k-beauty';
  const safeMainCategoryLabel = (product.mainCategoryLabel || safeMainCategory).trim().slice(0, 120) || 'K-Beauty';
  const cleanedSkinTypes = sanitizeSkinTypes(product.skinTypes);
  const cleanedSkinConcerns = sanitizeSkinConcerns(product.skinConcerns);

  const variationsEnabled = Boolean(product.variationsEnabled);
  const sanitizedVariants = sanitizeProductVariants(
    product.variants,
    safeSku
  );

  if (variationsEnabled) {
    const validation = validateProductVariations(sanitizedVariants, safeSku);
    if (!validation.valid) {
      throw new Error(validation.errors[0] || 'Invalid product variation configuration.');
    }
  }

  const baseSellingPrice = variationsEnabled
    ? computeBaseSellingPriceFromVariants(sanitizedVariants, product.priceLkr)
    : Math.max(0, Math.round(Number(product.priceLkr) || 0));
  const resolvedStockQuantity = variationsEnabled
    ? computeAggregateStockFromVariants(sanitizedVariants)
    : Math.max(0, Math.round(Number(product.stockQuantity) || 0));
  const resolvedAvailability = variationsEnabled
    ? deriveProductAvailabilityStatus(resolvedStockQuantity, product.availabilityStatus)
    : (product.availabilityStatus || 'in_stock');

  // Defense-in-depth: never allow internal cost fields on public products/{productId}
  const safeProductBase = { ...(product as Product & Record<string, unknown>) };
  delete safeProductBase.costPriceLkr;
  delete safeProductBase.unitCostLkr;
  delete safeProductBase.variantCosts;

  const sanitizedContentFields = sanitizeProductContentFields(product);
  const safeShortDescription =
    (product.shortDescription || safeName).trim().slice(0, PRODUCT_CONTENT_FIELD_LIMITS.shortDescription) || safeName;
  const safeDescription =
    (product.description || product.shortDescription || safeName)
      .trim()
      .slice(0, PRODUCT_CONTENT_FIELD_LIMITS.description) || safeName;

  const normalizedProduct: Product = {
    ...(safeProductBase as Product),
    id: safeId,
    slug: toSlug(product.slug || safeName) || safeId,
    sku: safeSku,
    name: safeName,
    brand: safeBrand,
    brandSlug: toSlug(product.brandSlug || safeBrand) || 'hi-oppa',
    mainCategory: safeMainCategory,
    mainCategoryLabel: safeMainCategoryLabel,
    subcategory: (product.subcategory || safeMainCategoryLabel).trim().slice(0, 120) || safeMainCategoryLabel,
    shortDescription: safeShortDescription,
    description: safeDescription,
    howToUse: sanitizedContentFields.howToUse,
    keyIngredientsText: sanitizedContentFields.keyIngredientsText,
    ingredientScience: sanitizedContentFields.ingredientScience,
    importedIngredients: sanitizedContentFields.importedIngredients,
    shippingInformation: sanitizedContentFields.shippingInformation,
    importantInformation: sanitizedContentFields.importantInformation,
    priceLkr: baseSellingPrice,
    originTag: (product.originTag || 'Seoul, South Korea').trim().slice(0, 80) || 'Seoul, South Korea',
    stockQuantity: resolvedStockQuantity,
    availabilityStatus: resolvedAvailability,
    rating: Math.min(5, Math.max(0, Number.isFinite(Number(product.rating)) ? Number(product.rating) : 5)),
    reviewCount: Math.max(0, Math.round(Number(product.reviewCount) || 0)),
    lotCode: (product.lotCode || 'KR-BATCH-01').trim().slice(0, 80) || 'KR-BATCH-01',
    packSummary: (product.packSummary || 'Standard Pack').trim().slice(0, 120) || 'Standard Pack',
    benefits: Array.isArray(product.benefits) ? product.benefits.slice(0, 40) : [],
    usageSteps: Array.isArray(product.usageSteps) ? product.usageSteps.slice(0, 20) : [],
    keyIngredients: Array.isArray(product.keyIngredients) ? product.keyIngredients.slice(0, 40) : [],
    variationsEnabled,
    variants: sanitizedVariants,
    skinTypes: cleanedSkinTypes.length > 0 ? cleanedSkinTypes : undefined,
    skinConcerns: cleanedSkinConcerns.length > 0 ? cleanedSkinConcerns : undefined,
    status: product.status || 'published',
  };
  return saveEntityDoc('products', safeId, normalizedProduct, actor);
}

export async function deleteProduct(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('products', id, actor);
}

export async function saveCategory(
  cat: CategoryMeta,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveEntityDoc('categories', cat.id || cat.slug, { ...cat, id: cat.id || cat.slug }, actor);
}

export async function deleteCategory(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('categories', id, actor);
}

export async function saveBrand(
  brand: BrandMeta,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveEntityDoc('brands', brand.id || brand.slug, { ...brand, id: brand.id || brand.slug }, actor);
}

export async function deleteBrand(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('brands', id, actor);
}

export async function saveCollection(
  col: CmsCollection,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveEntityDoc('collections', col.id, col, actor);
}

export async function deleteCollection(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('collections', id, actor);
}

export async function saveOffer(
  offer: CmsOffer,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveEntityDoc('offers', offer.id, offer, actor);
}

export async function deleteOffer(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('offers', id, actor);
}

export async function saveHomepageSection(
  section: HomepageSection,
  actor?: { uid: string; email: string; action: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveEntityDoc('homepageSections', section.id, section, actor);
}

export async function deleteHomepageSection(
  id: string,
  actor?: { uid: string; email: string; summary: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return deleteEntityDoc('homepageSections', id, actor);
}

export async function reorderHomepageSections(
  sections: HomepageSection[],
  actor?: { uid: string; email: string }
): Promise<void> {
  try {
    await autoSyncCatalogIfNeeded(actor);
    const batch = writeBatch(db);
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const refDoc = doc(db, 'homepageSections', s.id);
      const snap = await getDoc(refDoc);
      const cleaned = stripUndefined({ ...s, order: i + 1 }) as Record<string, unknown>;
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(refDoc, {
        ...cleaned,
        createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    if (actor) {
      await logAdminActivity({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'reorder',
        entityType: 'homepageSections',
        entityId: 'all',
        summary: 'Updated homepage section display order.',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'homepageSections');
  }
}

export const saveNavigationConfig = (
  nav: NavigationConfig,
  actor?: { uid: string; email: string }
) =>
  saveSingletonDoc(
    'navigation',
    'main',
    nav as unknown as Record<string, unknown>,
    actor ? { ...actor, action: 'update', summary: 'Updated navigation menus.' } : undefined
  );

export function resolveHeroVideoUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.includes('catbox.moe/alea6q.mp4')) {
    return HERO_DEFAULT_VIDEO_URL;
  }
  return trimmed;
}

export function resolveBrandLogoUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (
    !trimmed ||
    trimmed === '/assets/aistudio/logo.png' ||
    trimmed === '/assets/aistudio/hi_oppa_logo_d6855601.png'
  ) {
    return DEFAULT_WEBSITE_SETTINGS.logoUrl;
  }
  return trimmed;
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  return digits;
}

export function toTelHref(phone: string): string {
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
}

export function toWhatsAppHref(phone: string, message?: string): string {
  const digits = normalizePhoneDigits(phone) || '94770847071';
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
}

export function getResolvedContactNumbers(contact: ContactSettings): ContactNumberEntry[] {
  const rawList = Array.isArray(contact.contactNumbers) ? contact.contactNumbers : [];
  const byId = new Map<string, ContactNumberEntry>();

  for (const item of rawList) {
    if (item && typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }

  const hotlineEntry =
    byId.get('company-hotline') ||
    rawList.find((item) => item?.label?.trim().toLowerCase() === 'company hotline');
  const ownerEntry =
    byId.get('korean-owner') ||
    rawList.find((item) => item?.label?.trim().toLowerCase() === 'korean owner');
  const whatsappEntry =
    byId.get('whatsapp-line') ||
    rawList.find((item) => item?.label?.trim().toLowerCase() === 'whatsapp');

  const companyHotline = (
    contact.companyHotline?.trim() ||
    hotlineEntry?.number?.trim() ||
    contact.primaryPhone?.trim() ||
    contact.whatsappDisplay?.trim() ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const koreanOwnerPhone = (
    contact.koreanOwnerPhone?.trim() ||
    ownerEntry?.number?.trim() ||
    contact.secondaryPhone?.trim() ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const whatsappDisplay = (
    contact.whatsappDisplay?.trim() ||
    whatsappEntry?.number?.trim() ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const coreIds = new Set([
    'company-hotline',
    'korean-owner',
    'whatsapp-line',
    hotlineEntry?.id || '',
    ownerEntry?.id || '',
    whatsappEntry?.id || '',
  ]);

  const hotlineType: ContactNumberEntry['type'] =
    hotlineEntry?.type === 'phone' || hotlineEntry?.type === 'whatsapp' || hotlineEntry?.type === 'both'
      ? hotlineEntry.type
      : 'phone';
  const ownerType: ContactNumberEntry['type'] =
    ownerEntry?.type === 'phone' || ownerEntry?.type === 'whatsapp' || ownerEntry?.type === 'both'
      ? ownerEntry.type
      : 'phone';

  const result: ContactNumberEntry[] = [
    {
      id: 'company-hotline',
      label: hotlineEntry?.label?.trim().slice(0, 80) || 'Company Hotline',
      number: companyHotline,
      type: hotlineType,
      isPrimary: true,
    },
    {
      id: 'korean-owner',
      label: ownerEntry?.label?.trim().slice(0, 80) || 'Korean Owner',
      number: koreanOwnerPhone,
      type: ownerType,
      isPrimary: false,
    },
    {
      id: 'whatsapp-line',
      label: whatsappEntry?.label?.trim().slice(0, 80) || 'WhatsApp',
      number: whatsappDisplay,
      type: 'whatsapp',
      isPrimary: false,
    },
  ];

  const seenIds = new Set(result.map((entry) => entry.id));

  for (let i = 0; i < rawList.length && result.length < 20; i++) {
    const item = rawList[i];
    if (!item) continue;
    const itemId = toSafeId(item.id || `num-${i + 1}`, 'contact');
    const itemLabel = typeof item.label === 'string' ? item.label.trim().slice(0, 80) : '';
    const isLegacySeeded =
      itemId === 'owner-primary' &&
      (!itemLabel || itemLabel.toLowerCase() === 'owner hotline & whatsapp');
    if (isLegacySeeded || coreIds.has(item.id) || seenIds.has(itemId)) continue;

    const num = typeof item.number === 'string' ? item.number.trim().slice(0, 40) : '';
    if (num.length < 5) continue;

    seenIds.add(itemId);
    const type: ContactNumberEntry['type'] =
      item.type === 'phone' || item.type === 'whatsapp' || item.type === 'both'
        ? item.type
        : 'both';
    result.push({
      id: itemId,
      label: itemLabel || `Additional Line ${result.length - 2}`,
      number: num,
      type,
      isPrimary: false,
    });
  }

  return result;
}

export function normalizeContactSettings(contact: ContactSettings): ContactSettings {
  const numbers = getResolvedContactNumbers(contact);
  const hotlineEntry = numbers.find((n) => n.id === 'company-hotline') || numbers[0];
  const ownerEntry = numbers.find((n) => n.id === 'korean-owner') || numbers[1];
  const whatsappEntry = numbers.find((n) => n.id === 'whatsapp-line') || numbers[2] || hotlineEntry;

  const rawAddress = (contact.officeAddress || '').trim();
  const isLegacyDefaultAddress =
    rawAddress === '' || rawAddress.toLowerCase() === 'colombo trade & fulfillment desk';

  const companyHotline = (
    contact.companyHotline?.trim() ||
    hotlineEntry?.number ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const koreanOwnerPhone = (
    contact.koreanOwnerPhone?.trim() ||
    ownerEntry?.number ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const whatsappDisplay = (
    contact.whatsappDisplay?.trim() ||
    whatsappEntry?.number ||
    '+94 77 084 7071'
  ).slice(0, 40);

  const whatsappNumber =
    normalizePhoneDigits(whatsappDisplay) ||
    normalizePhoneDigits(contact.whatsappNumber || '94770847071') ||
    '94770847071';

  return {
    ...contact,
    id: 'main',
    whatsappNumber: whatsappNumber.slice(0, 30),
    whatsappDisplay,
    companyHotline,
    koreanOwnerPhone,
    primaryPhone: companyHotline,
    secondaryPhone: koreanOwnerPhone,
    contactNumbers: numbers,
    email: (contact.email || 'hioppa.lk@gmail.com').trim().slice(0, 120),
    supportEmail: (contact.supportEmail || contact.email || 'hioppa.lk@gmail.com').trim().slice(0, 120),
    privacyEmail: (contact.privacyEmail || contact.email || 'hioppa.lk@gmail.com').trim().slice(0, 120),
    officeAddress: isLegacyDefaultAddress
      ? DEFAULT_CONTACT_SETTINGS.officeAddress
      : rawAddress.slice(0, 400),
    city:
      isLegacyDefaultAddress && (contact.city || '').trim().toLowerCase() === 'colombo'
        ? DEFAULT_CONTACT_SETTINGS.city
        : (contact.city || DEFAULT_CONTACT_SETTINGS.city).trim().slice(0, 100),
    province:
      isLegacyDefaultAddress && (contact.province || '').trim().toLowerCase() === 'western province'
        ? DEFAULT_CONTACT_SETTINGS.province
        : (contact.province || DEFAULT_CONTACT_SETTINGS.province).trim().slice(0, 100),
    country: (contact.country || 'Sri Lanka').trim().slice(0, 100),
    businessHours: (contact.businessHours || DEFAULT_CONTACT_SETTINGS.businessHours).trim().slice(0, 200),
    whatsappButtonLabel: (contact.whatsappButtonLabel || 'Send Order via WhatsApp').trim().slice(0, 80),
    contactButtonLabel: (contact.contactButtonLabel || 'Send Inquiry').trim().slice(0, 80),
  };
}

export const saveContactSettings = (
  contact: ContactSettings,
  actor?: { uid: string; email: string }
) =>
  saveSingletonDoc(
    'contactSettings',
    'main',
    normalizeContactSettings(contact) as unknown as Record<string, unknown>,
    actor
      ? { ...actor, action: 'update', summary: 'Updated contact, WhatsApp, and bank settings.' }
      : undefined
  );

export const saveSocialLink = (
  link: SocialLinkItem,
  actor?: { uid: string; email: string; action: string; summary: string }
) => saveEntityDoc('socialLinks', link.id, link, actor);

export const deleteSocialLink = (
  id: string,
  actor?: { uid: string; email: string; summary: string }
) => deleteEntityDoc('socialLinks', id, actor);

export const savePolicy = (
  policy: WebsitePolicy,
  actor?: { uid: string; email: string; action: string; summary: string }
) => saveEntityDoc('websitePolicies', policy.id, policy, actor);

export const deletePolicy = (
  id: string,
  actor?: { uid: string; email: string; summary: string }
) => deleteEntityDoc('websitePolicies', id, actor);

export const saveFooterSettings = (
  footer: FooterSettings,
  actor?: { uid: string; email: string }
) =>
  saveSingletonDoc(
    'footerSettings',
    'main',
    footer as unknown as Record<string, unknown>,
    actor ? { ...actor, action: 'update', summary: 'Updated footer settings.' } : undefined
  );

export async function saveWebsiteSettings(
  settings: WebsiteSettings,
  actor?: { uid: string; email: string }
): Promise<void> {
  await autoSyncCatalogIfNeeded(actor);
  return saveSingletonDoc(
    'websiteSettings',
    'main',
    { ...settings, catalogInitialized: settings.catalogInitialized ?? true } as unknown as Record<
      string,
      unknown
    >,
    actor ? { ...actor, action: 'update', summary: 'Updated global website settings.' } : undefined
  );
}

export const saveSeoSettings = (
  seo: SeoSettings,
  actor?: { uid: string; email: string }
) =>
  saveSingletonDoc(
    'seoSettings',
    'main',
    seo as unknown as Record<string, unknown>,
    actor ? { ...actor, action: 'update', summary: 'Updated SEO configuration.' } : undefined
  );

export async function uploadMediaFile(params: {
  file: File;
  mediaType: MediaItem['mediaType'];
  altText?: string;
  onProgress?: (pct: number) => void;
  actor?: { uid: string; email: string };
}): Promise<MediaItem> {
  const { file, mediaType, altText, onProgress, actor } = params;
  const maxBytes = 10 * 1024 * 1024;
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error('File must be between 1 byte and 10 MB.');
  }
  const detectedMime = inferMimeTypeFromFile(file);
  if (!ALLOWED_MEDIA_MIME_TYPES.has(detectedMime)) {
    throw new Error(
      'Unsupported media format. Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.'
    );
  }

  onProgress?.(10);
  const optimized = await optimizeImageFile(file);
  onProgress?.(30);

  const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const safeFileName = optimized.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const candidateStoragePath = `cms-media/${mediaType}/${id}_${safeFileName}`;

  let resolvedUrl = '';
  let resolvedStoragePath = '';

  // 1. Prefer server-side Owner-authenticated Firebase Storage upload (avoids browser CORS issues)
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      const formData = new FormData();
      const uploadFile = new File([optimized.blob], safeFileName, {
        type: optimized.contentType,
      });
      formData.append('file', uploadFile);
      formData.append('storagePath', candidateStoragePath);

      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      if (res.ok) {
        const result = (await res.json()) as {
          uploaded?: boolean;
          url?: string;
          storagePath?: string;
        };
        if (result.uploaded && result.url) {
          resolvedUrl = result.url;
          resolvedStoragePath = result.storagePath || candidateStoragePath;
          onProgress?.(75);
        }
      }
    }
  } catch (err) {
    console.warn('Server upload attempt fell back:', err);
  }

  // 2. Reliable Firestore publicMedia persistence for images (/api/media/[id])
  if (!resolvedUrl && optimized.base64 && optimized.base64.length <= 900000) {
    try {
      await setDoc(doc(db, 'publicMedia', id), {
        id,
        contentType: optimized.contentType,
        dataBase64: optimized.base64,
        sizeBytes: optimized.sizeBytes,
        updatedAt: serverTimestamp(),
      });
      resolvedUrl = `/api/media/${id}`;
      resolvedStoragePath = '';
      onProgress?.(80);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `publicMedia/${id}`);
    }
  }

  // 3. Direct Firebase Storage client fallback only for large video files or oversized assets
  if (!resolvedUrl) {
    const storageRef = ref(storage, candidateStoragePath);
    resolvedUrl = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        try {
          task.cancel();
        } catch {
          // ignore
        }
        reject(new Error('Storage upload timed out. Please use an image under 8 MB or paste an image URL.'));
      }, 10000);

      const task = uploadBytesResumable(storageRef, optimized.blob, {
        contentType: optimized.contentType,
      });
      task.on(
        'state_changed',
        (snapshot) => {
          if (onProgress && snapshot.totalBytes > 0) {
            onProgress(
              Math.min(85, 30 + Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 55))
            );
          }
        },
        (err) => {
          clearTimeout(timeout);
          reject(err);
        },
        async () => {
          clearTimeout(timeout);
          try {
            const downloadUrl = await getDownloadURL(task.snapshot.ref);
            resolve(downloadUrl);
          } catch (err) {
            reject(err);
          }
        }
      );
    });
    resolvedStoragePath = candidateStoragePath;
  }

  const item: MediaItem = {
    id,
    name: file.name,
    altText: altText?.trim() || file.name.replace(/\.[^.]+$/, ''),
    url: resolvedUrl,
    storagePath: resolvedStoragePath,
    mediaType,
    contentType: optimized.contentType,
    sizeBytes: optimized.sizeBytes,
  };

  onProgress?.(90);

  await saveEntityDoc(
    'mediaLibrary',
    id,
    item,
    actor
      ? { ...actor, action: 'upload', summary: `Uploaded media asset ${item.name}` }
      : undefined
  );

  onProgress?.(100);
  return item;
}

export async function registerMediaUrl(params: {
  name: string;
  url: string;
  mediaType: MediaItem['mediaType'];
  altText?: string;
  actor?: { uid: string; email: string };
}): Promise<MediaItem> {
  const normalizedUrl = normalizeExternalImageUrl(params.url);
  if (!normalizedUrl || normalizedUrl.length < 4 || normalizedUrl.length > 8000) {
    throw new Error('Please provide a valid image URL.');
  }
  const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const item: MediaItem = {
    id,
    name: params.name.trim() || 'External Image',
    altText: params.altText?.trim() || params.name.trim() || 'HI OPPA product media',
    url: normalizedUrl,
    mediaType: params.mediaType,
  };
  await saveEntityDoc(
    'mediaLibrary',
    id,
    item,
    params.actor
      ? { ...params.actor, action: 'create', summary: `Added media URL ${item.name}` }
      : undefined
  );
  return item;
}

export const updateMediaMeta = (
  item: MediaItem,
  actor?: { uid: string; email: string }
) =>
  saveEntityDoc(
    'mediaLibrary',
    item.id,
    item,
    actor
      ? { ...actor, action: 'update', summary: `Updated media details for ${item.name}` }
      : undefined
  );

export async function findMediaReferences(url: string): Promise<string[]> {
  const refs: string[] = [];
  const [prodSnap, catSnap, brandSnap, colSnap, offerSnap, webSnap] = await Promise.all([
    getDocs(collection(db, 'products')),
    getDocs(collection(db, 'categories')),
    getDocs(collection(db, 'brands')),
    getDocs(collection(db, 'collections')),
    getDocs(collection(db, 'offers')),
    getDoc(doc(db, 'websiteSettings', 'main')),
  ]);

  prodSnap.forEach((d) => {
    const p = d.data() as Product;
    if (p.image === url || p.gallery?.includes(url)) {
      refs.push(`Product: ${p.name}`);
    }
  });
  catSnap.forEach((d) => {
    const c = d.data() as CategoryMeta;
    if (c.image === url) refs.push(`Category: ${c.name}`);
  });
  brandSnap.forEach((d) => {
    const b = d.data() as BrandMeta;
    if (b.logoImage === url || b.coverImage === url) refs.push(`Brand: ${b.name}`);
  });
  colSnap.forEach((d) => {
    const col = d.data() as CmsCollection;
    if (col.image === url || col.coverImage === url) refs.push(`Collection: ${col.title}`);
  });
  offerSnap.forEach((d) => {
    const o = d.data() as CmsOffer;
    if (o.bannerImage === url) refs.push(`Offer: ${o.title}`);
  });
  if (webSnap.exists()) {
    const w = webSnap.data() as WebsiteSettings;
    if (w.logoUrl === url || w.hetlLogoUrl === url || w.faviconUrl === url) {
      refs.push('Website Settings (Logo/Favicon)');
    }
  }
  return refs;
}

export async function deleteMediaItem(
  item: MediaItem,
  force = false,
  actor?: { uid: string; email: string }
): Promise<{ deleted: boolean; references: string[] }> {
  if (!force) {
    const refs = await findMediaReferences(item.url);
    if (refs.length > 0) {
      return { deleted: false, references: refs };
    }
  }

  if (item.storagePath) {
    try {
      await deleteObject(ref(storage, item.storagePath));
    } catch (err) {
      console.warn('Storage delete skipped or already removed:', err);
    }
  }

  if (item.url?.startsWith('/api/media/')) {
    const publicMediaId = item.url.slice('/api/media/'.length).split('?')[0];
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(publicMediaId)) {
      try {
        await deleteDoc(doc(db, 'publicMedia', publicMediaId));
      } catch (err) {
        console.warn('Public media doc delete skipped:', err);
      }
    }
  }

  await deleteEntityDoc(
    'mediaLibrary',
    item.id,
    actor ? { ...actor, summary: `Deleted media asset ${item.name}` } : undefined
  );

  return { deleted: true, references: [] };
}

export async function migrateStorefrontToFirestore(actor: {
  uid: string;
  email: string;
}): Promise<{ counts: Record<string, number> }> {
  const counts: Record<string, number> = {
    products: 0,
    categories: 0,
    brands: 0,
    collections: 0,
    offers: 0,
    homepageSections: 0,
    socialLinks: 0,
    websitePolicies: 0,
    mediaLibrary: 0,
    singletons: 0,
  };

  const batch = writeBatch(db);

  for (const p of DEFAULT_PRODUCTS) {
    const cleaned = stripUndefined({ ...p, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'products', p.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.products++;
  }

  for (const c of DEFAULT_CATEGORIES) {
    const id = toSafeId(c.slug);
    const cleaned = stripUndefined({ ...c, id, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'categories', id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.categories++;
  }

  for (const b of DEFAULT_BRANDS) {
    const id = toSafeId(b.slug);
    const cleaned = stripUndefined({ ...b, id, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'brands', id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.brands++;
  }

  for (const col of DEFAULT_COLLECTIONS) {
    const cleaned = stripUndefined({ ...col, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'collections', col.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.collections++;
  }

  for (const offer of DEFAULT_OFFERS) {
    const cleaned = stripUndefined({ ...offer, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'offers', offer.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.offers++;
  }

  for (const sec of DEFAULT_HOMEPAGE_SECTIONS) {
    const cleaned = stripUndefined({ ...sec, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'homepageSections', sec.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.homepageSections++;
  }

  for (const s of DEFAULT_SOCIAL_LINKS) {
    const cleaned = stripUndefined({ ...s });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'socialLinks', s.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.socialLinks++;
  }

  for (const pol of DEFAULT_POLICIES) {
    const cleaned = stripUndefined({ ...pol, status: 'published' });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'websitePolicies', pol.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.websitePolicies++;
  }

  for (const m of DEFAULT_MEDIA_ITEMS) {
    const cleaned = stripUndefined({ ...m });
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    batch.set(doc(db, 'mediaLibrary', m.id), {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    counts.mediaLibrary++;
  }

  batch.set(doc(db, 'navigation', 'main'), {
    ...stripUndefined(DEFAULT_NAVIGATION),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'contactSettings', 'main'), {
    ...stripUndefined(DEFAULT_CONTACT_SETTINGS),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'footerSettings', 'main'), {
    ...stripUndefined(DEFAULT_FOOTER_SETTINGS),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'websiteSettings', 'main'), {
    ...stripUndefined({ ...DEFAULT_WEBSITE_SETTINGS, catalogInitialized: true }),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'seoSettings', 'main'), {
    ...stripUndefined(DEFAULT_SEO_SETTINGS),
    updatedAt: serverTimestamp(),
  });
  counts.singletons = 5;

  await batch.commit();

  await logAdminActivity({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'migrate',
    entityType: 'system',
    entityId: 'initial_storefront_sync',
    summary: `Synced initial storefront catalog (${counts.products} products, ${counts.categories} categories, ${counts.brands} brands) to Firestore CMS.`,
  });

  return { counts };
}

/**
 * Ensures built-in default storefront records exist in Firestore before an edit/delete
 * without overwriting any documents the Owner has already customized.
 */
export async function ensureStorefrontSynced(actor: {
  uid: string;
  email: string;
}): Promise<boolean> {
  const webRef = doc(db, 'websiteSettings', 'main');
  const webSnap = await getDoc(webRef);
  if (webSnap.exists() && webSnap.data()?.catalogInitialized === true) {
    catalogInitializedCache = true;
    return false;
  }

  const [
    prodSnap,
    catSnap,
    brandSnap,
    colSnap,
    offerSnap,
    secSnap,
    socialSnap,
    policySnap,
    mediaSnap,
    navSnap,
    contactSnap,
    footerSnap,
    seoSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'products'), limit(1))),
    getDocs(query(collection(db, 'categories'), limit(1))),
    getDocs(query(collection(db, 'brands'), limit(1))),
    getDocs(query(collection(db, 'collections'), limit(1))),
    getDocs(query(collection(db, 'offers'), limit(1))),
    getDocs(query(collection(db, 'homepageSections'), limit(1))),
    getDocs(query(collection(db, 'socialLinks'), limit(1))),
    getDocs(query(collection(db, 'websitePolicies'), limit(1))),
    getDocs(query(collection(db, 'mediaLibrary'), limit(1))),
    getDoc(doc(db, 'navigation', 'main')),
    getDoc(doc(db, 'contactSettings', 'main')),
    getDoc(doc(db, 'footerSettings', 'main')),
    getDoc(doc(db, 'seoSettings', 'main')),
  ]);

  const batch = writeBatch(db);

  if (prodSnap.empty) {
    for (const p of DEFAULT_PRODUCTS) {
      const cleaned = stripUndefined({ ...p, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'products', p.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (catSnap.empty) {
    for (const c of DEFAULT_CATEGORIES) {
      const id = toSafeId(c.slug);
      const cleaned = stripUndefined({ ...c, id, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'categories', id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (brandSnap.empty) {
    for (const b of DEFAULT_BRANDS) {
      const id = toSafeId(b.slug);
      const cleaned = stripUndefined({ ...b, id, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'brands', id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (colSnap.empty) {
    for (const col of DEFAULT_COLLECTIONS) {
      const cleaned = stripUndefined({ ...col, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'collections', col.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (offerSnap.empty) {
    for (const offer of DEFAULT_OFFERS) {
      const cleaned = stripUndefined({ ...offer, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'offers', offer.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (secSnap.empty) {
    for (const sec of DEFAULT_HOMEPAGE_SECTIONS) {
      const cleaned = stripUndefined({ ...sec, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'homepageSections', sec.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (socialSnap.empty) {
    for (const s of DEFAULT_SOCIAL_LINKS) {
      const cleaned = stripUndefined({ ...s });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'socialLinks', s.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (policySnap.empty) {
    for (const pol of DEFAULT_POLICIES) {
      const cleaned = stripUndefined({ ...pol, status: 'published' });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'websitePolicies', pol.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (mediaSnap.empty) {
    for (const m of DEFAULT_MEDIA_ITEMS) {
      const cleaned = stripUndefined({ ...m });
      delete cleaned.createdAt;
      delete cleaned.updatedAt;
      batch.set(doc(db, 'mediaLibrary', m.id), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (!navSnap.exists()) {
    batch.set(doc(db, 'navigation', 'main'), {
      ...stripUndefined(DEFAULT_NAVIGATION),
      updatedAt: serverTimestamp(),
    });
  }
  if (!contactSnap.exists()) {
    batch.set(doc(db, 'contactSettings', 'main'), {
      ...stripUndefined(DEFAULT_CONTACT_SETTINGS),
      updatedAt: serverTimestamp(),
    });
  }
  if (!footerSnap.exists()) {
    batch.set(doc(db, 'footerSettings', 'main'), {
      ...stripUndefined(DEFAULT_FOOTER_SETTINGS),
      updatedAt: serverTimestamp(),
    });
  }
  if (!seoSnap.exists()) {
    batch.set(doc(db, 'seoSettings', 'main'), {
      ...stripUndefined(DEFAULT_SEO_SETTINGS),
      updatedAt: serverTimestamp(),
    });
  }

  const existingWeb = webSnap.exists() ? webSnap.data() : DEFAULT_WEBSITE_SETTINGS;
  const cleanedWeb = stripUndefined({
    ...DEFAULT_WEBSITE_SETTINGS,
    ...existingWeb,
    id: 'main',
    catalogInitialized: true,
  }) as Record<string, unknown>;
  delete cleanedWeb.updatedAt;
  batch.set(webRef, {
    ...cleanedWeb,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();

  await logAdminActivity({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'sync',
    entityType: 'system',
    entityId: 'auto_storefront_sync',
    summary: 'Initialized built-in storefront items in Firestore before inline CMS update.',
  });

  catalogInitializedCache = true;
  return true;
}

export async function getDirectorAccessConfig(): Promise<WorkspaceAccessConfig> {
  const fallback: WorkspaceAccessConfig = {
    id: 'director',
    role: 'director',
    email: DEFAULT_DIRECTOR_EMAIL,
    displayName: 'HI OPPA Director',
    active: true,
  };

  try {
    const snap = await getDoc(doc(db, 'workspaceAccess', 'director'));
    if (!snap.exists()) {
      return fallback;
    }
    const data = snap.data();
    return {
      id: 'director',
      role: 'director',
      email: typeof data.email === 'string' && data.email ? data.email : DEFAULT_DIRECTOR_EMAIL,
      displayName:
        typeof data.displayName === 'string' && data.displayName
          ? data.displayName
          : 'HI OPPA Director',
      active: typeof data.active === 'boolean' ? data.active : true,
      updatedAt: normalizeDoc<WorkspaceAccessConfig>(data, 'director').updatedAt,
    };
  } catch {
    return fallback;
  }
}

export async function saveDirectorAccessConfig(
  config: { email: string; displayName: string; active: boolean },
  actor: { uid: string; email: string }
): Promise<WorkspaceAccessConfig> {
  const normalizedEmail = config.email.trim().toLowerCase();
  const displayName = config.displayName.trim() || 'HI OPPA Director';

  try {
    await setDoc(
      doc(db, 'workspaceAccess', 'director'),
      {
        id: 'director',
        role: 'director',
        email: normalizedEmail,
        displayName,
        active: config.active,
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );

    await logAdminActivity({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'update',
      entityType: 'workspaceAccess',
      entityId: 'director',
      summary: `Updated Director Dashboard authorized email to ${normalizedEmail} (${config.active ? 'active' : 'disabled'}).`,
    });

    return {
      id: 'director',
      role: 'director',
      email: normalizedEmail,
      displayName,
      active: config.active,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspaceAccess/director');
  }
}
