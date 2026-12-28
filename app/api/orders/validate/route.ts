import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  calculateShippingLkr,
  getProductById,
  SRI_LANKA_DISTRICTS,
} from '@/lib/catalog';
import { applyActiveOffersToProduct, isOfferCurrentlyActive } from '@/lib/cms-service';
import {
  sanitizePhone,
  sanitizePlainText,
  sanitizeSingleLine,
  isValidEmail,
  isValidPhone,
} from '@/lib/security';
import {
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
} from '@/lib/variations';
import {
  CmsOffer,
  CouponRecord,
  PaymentMethod,
  PaymentStatus,
  Product,
  WebsiteSettings,
} from '@/lib/types';
import firebaseConfig from '../../../../firebase-applet-config.json';

interface CheckoutItemInput {
  productId: string;
  variantId: string;
  quantity: number;
  pricingType?: string;
  specialQuotationId?: string;
}

interface OrderValidateBody {
  previewCouponOnly?: boolean;
  idempotencyKey?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  district?: string;
  city?: string;
  addressLine?: string;
  postalCode?: string;
  deliveryNotes?: string;
  couponCode?: string;
  paymentMethod?: PaymentMethod;
  items: CheckoutItemInput[];
}

const recentIdempotencyCache = new Map<string, { timestamp: number; payload: unknown }>();

function pruneIdempotencyCache() {
  const now = Date.now();
  for (const [key, value] of recentIdempotencyCache.entries()) {
    if (now - value.timestamp > 120_000) {
      recentIdempotencyCache.delete(key);
    }
  }
}

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};

function decodeFirestoreVal(val?: FirestoreValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeFirestoreVal(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decodeFirestoreVal(v);
    }
    return out;
  }
  return undefined;
}

function decodeDocFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  const decoded: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields || {})) {
    decoded[k] = decodeFirestoreVal(v);
  }
  return decoded;
}

type ProductFetchOutcome =
  | { status: 'found'; product: Product }
  | { status: 'not_found' }
  | { status: 'unavailable' };

async function fetchPublishedProductFromFirestore(
  productId: string
): Promise<ProductFetchOutcome> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
    return { status: 'unavailable' };
  }

  try {
    const safeId = encodeURIComponent(productId);
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/products/${safeId}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) {
      return { status: 'not_found' };
    }
    if (!res.ok) {
      return { status: 'unavailable' };
    }
    const docJson = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!docJson.fields) return { status: 'not_found' };
    const decoded = decodeDocFields(docJson.fields);
    if (decoded.status !== 'published') return { status: 'unavailable' };
    return { status: 'found', product: decoded as unknown as Product };
  } catch {
    return { status: 'unavailable' };
  }
}

async function fetchPublishedOffersFromFirestore(): Promise<CmsOffer[]> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:runQuery`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'offers' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'EQUAL',
                    value: { stringValue: 'published' },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'active' },
                    op: 'EQUAL',
                    value: { booleanValue: true },
                  },
                },
              ],
            },
          },
          limit: 50,
        },
      }),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, FirestoreValue> };
    }>;
    return rows
      .map((row) => (row.document?.fields ? (decodeDocFields(row.document.fields) as unknown as CmsOffer) : null))
      .filter((o): o is CmsOffer => Boolean(o && isOfferCurrentlyActive(o)));
  } catch {
    return [];
  }
}

async function fetchWebsiteSettingsFromFirestore(): Promise<WebsiteSettings | null> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/websiteSettings/main`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const docJson = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!docJson.fields) return null;
    return decodeDocFields(docJson.fields) as unknown as WebsiteSettings;
  } catch {
    return null;
  }
}

async function fetchCouponFromFirestore(code: string): Promise<CouponRecord | null> {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!normalized || !/^[A-Z0-9_-]{3,32}$/.test(normalized)) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/coupons/${encodeURIComponent(normalized)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const docJson = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!docJson.fields) return null;
    const coupon = decodeDocFields(docJson.fields) as unknown as CouponRecord;
    if (!coupon.active) return null;
    return coupon;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as OrderValidateBody;
    pruneIdempotencyCache();

    const previewCouponOnly = Boolean(body.previewCouponOnly);
    const idempotencyKey =
      !previewCouponOnly &&
      typeof body.idempotencyKey === 'string' &&
      /^[a-zA-Z0-9_-]{4,80}$/.test(body.idempotencyKey.trim())
        ? body.idempotencyKey.trim()
        : '';

    const name = sanitizeSingleLine(body.customerName || '', 120);
    const email = sanitizeSingleLine(body.customerEmail || '', 254).toLowerCase();
    const phone = sanitizePhone(body.customerPhone || '');
    const rawDistrict = sanitizeSingleLine(body.district || '', 60);
    const district = previewCouponOnly
      ? SRI_LANKA_DISTRICTS.includes(rawDistrict)
        ? rawDistrict
        : 'Colombo'
      : rawDistrict;
    const city = sanitizeSingleLine(body.city || '', 80);
    const addressLine = sanitizeSingleLine(body.addressLine || '', 300);
    const postalCode = sanitizeSingleLine(body.postalCode || '', 20);
    const deliveryNotes = sanitizePlainText(body.deliveryNotes || '', 500);
    const couponCode = sanitizeSingleLine(body.couponCode || '', 32).toUpperCase();

    const normalizedItemsForHash = Array.isArray(body.items)
      ? body.items.map((item) => ({
          productId: typeof item?.productId === 'string' ? item.productId.trim() : '',
          variantId: typeof item?.variantId === 'string' ? item.variantId.trim() : '',
          quantity: Math.round(Number(item?.quantity) || 0),
        }))
      : [];
    const requestHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          name,
          email,
          phone,
          district,
          city,
          addressLine,
          postalCode,
          deliveryNotes,
          couponCode,
          paymentMethod: body.paymentMethod || '',
          items: normalizedItemsForHash,
        })
      )
      .digest('hex')
      .slice(0, 24);
    const idempotencyCacheKey = idempotencyKey ? `${idempotencyKey}::${requestHash}` : '';

    if (idempotencyCacheKey && recentIdempotencyCache.has(idempotencyCacheKey)) {
      return NextResponse.json(recentIdempotencyCache.get(idempotencyCacheKey)!.payload);
    }

    // (Normalized customer & address fields extracted above for payload-bound idempotency)

    if (!previewCouponOnly) {
      if (name.length < 2 || name.length > 120) {
        return NextResponse.json(
          { error: 'Please provide a valid full name (2–120 characters).' },
          { status: 400 }
        );
      }
      if (!isValidEmail(email)) {
        return NextResponse.json(
          { error: 'Please provide a valid email address.' },
          { status: 400 }
        );
      }
      if (!isValidPhone(phone)) {
        return NextResponse.json(
          { error: 'Please provide a valid Sri Lankan contact phone number.' },
          { status: 400 }
        );
      }
      if (!SRI_LANKA_DISTRICTS.includes(district)) {
        return NextResponse.json(
          { error: 'Please select a valid Sri Lankan delivery district.' },
          { status: 400 }
        );
      }
      if (city.length < 2 || addressLine.length < 5) {
        return NextResponse.json(
          { error: 'Please enter complete city and street delivery address details.' },
          { status: 400 }
        );
      }
      if (body.paymentMethod !== 'cod' && body.paymentMethod !== 'bank_transfer') {
        return NextResponse.json(
          { error: 'Unsupported payment method. Select Cash on Delivery or Bank Transfer.' },
          { status: 400 }
        );
      }
    }

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return NextResponse.json(
        { error: 'Your cart must contain between 1 and 50 items.' },
        { status: 400 }
      );
    }

    const [activeOffers, websiteSettings] = await Promise.all([
      fetchPublishedOffersFromFirestore(),
      fetchWebsiteSettingsFromFirestore(),
    ]);

    const catalogInitialized = Boolean(websiteSettings?.catalogInitialized);
    const aggregateCounts = new Map<string, number>();

    let subtotal = 0;
    let itemCount = 0;
    const validatedItems = [];

    for (let index = 0; index < body.items.length; index++) {
      const rawItem = body.items[index];
      const requestedPricingType =
        typeof rawItem?.pricingType === 'string' ? rawItem.pricingType.trim().toLowerCase() : 'retail';
      if (
        (requestedPricingType && requestedPricingType !== 'retail') ||
        (typeof rawItem?.specialQuotationId === 'string' && rawItem.specialQuotationId.trim().length > 0)
      ) {
        return NextResponse.json(
          { error: 'Wholesale, bulk, and special quotation pricing are not available on public checkout.' },
          { status: 403 }
        );
      }

      const safeProductId =
        typeof rawItem?.productId === 'string' ? rawItem.productId.trim() : '';
      const safeVariantId =
        typeof rawItem?.variantId === 'string' ? rawItem.variantId.trim() : '';

      const fetchOutcome = await fetchPublishedProductFromFirestore(safeProductId);
      let rawProduct: Product | undefined;

      if (fetchOutcome.status === 'found') {
        rawProduct = fetchOutcome.product;
      } else if (fetchOutcome.status === 'not_found' && !catalogInitialized) {
        // Static fallback allowed only before catalog migration to Firestore
        rawProduct = getProductById(safeProductId);
      }

      if (!rawProduct) {
        return NextResponse.json(
          { error: 'One or more products in your cart are no longer available.' },
          { status: 400 }
        );
      }

      if (rawProduct.availabilityStatus === 'out_of_stock') {
        return NextResponse.json(
          { error: `"${rawProduct.name}" is currently out of stock.` },
          { status: 400 }
        );
      }

      const product =
        activeOffers.length > 0
          ? applyActiveOffersToProduct(rawProduct, activeOffers)
          : rawProduct;

      const varMode = hasVariationsEnabled(rawProduct);
      const variant = varMode
        ? resolveProductVariant(
            product,
            { variantId: safeVariantId },
            { activeOnly: true }
          )
        : resolveProductVariant(product, { variantId: safeVariantId }, { activeOnly: false }) ||
          product.variants?.[0];

      if (varMode && !variant) {
        return NextResponse.json(
          {
            error: `Please select a valid active option for "${product.name}".`,
          },
          { status: 400 }
        );
      }

      const rawVariant = variant
        ? resolveProductVariant(rawProduct, { variantId: variant.id }, { activeOnly: false })
        : rawProduct.variants?.[0];

      const unitPrice = getVariantSellingPriceLkr(product, variant);

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return NextResponse.json(
          { error: `Invalid pricing configuration for "${product.name}".` },
          { status: 400 }
        );
      }

      const qty = Math.round(Number(rawItem.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
        return NextResponse.json(
          { error: `Invalid quantity for "${product.name}".` },
          { status: 400 }
        );
      }

      const skuKey = `${product.id}::${variant?.id || 'default'}`;
      const totalRequestedForSku = (aggregateCounts.get(skuKey) || 0) + qty;
      if (totalRequestedForSku > 50) {
        return NextResponse.json(
          { error: `Maximum order quantity exceeded for "${product.name}".` },
          { status: 400 }
        );
      }

      if (varMode && variant) {
        const availableVarStock = Math.max(
          0,
          Math.round(Number(rawVariant?.stockQuantity ?? variant.stockQuantity) || 0)
        );
        if (
          rawProduct.availabilityStatus !== 'preorder' &&
          totalRequestedForSku > availableVarStock
        ) {
          return NextResponse.json(
            {
              error:
                availableVarStock <= 0
                  ? `"${rawProduct.name}" (${variant.label}) is currently out of stock.`
                  : `Only ${availableVarStock} units available for "${rawProduct.name}" (${variant.label}).`,
            },
            { status: 400 }
          );
        }
      } else if (
        rawProduct.availabilityStatus !== 'preorder' &&
        typeof rawProduct.stockQuantity === 'number' &&
        totalRequestedForSku > rawProduct.stockQuantity
      ) {
        return NextResponse.json(
          {
            error:
              rawProduct.stockQuantity <= 0
                ? `"${rawProduct.name}" is currently out of stock.`
                : `Only ${rawProduct.stockQuantity} units available for "${product.name}".`,
          },
          { status: 400 }
        );
      }
      aggregateCounts.set(skuKey, totalRequestedForSku);

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      itemCount += qty;

      const baseRetailPrice = getVariantSellingPriceLkr(rawProduct, rawVariant);
      const listUnitPriceLkr = Number.isFinite(baseRetailPrice) && baseRetailPrice > 0 ? baseRetailPrice : unitPrice;
      const lineDiscountApplied = Math.max(0, (listUnitPriceLkr - unitPrice) * qty);

      validatedItems.push({
        id: `item_${index + 1}_${product.id.slice(0, 24)}`,
        productId: product.id,
        productName: product.name,
        variantId: variant?.id,
        sku: (varMode && variant?.sku) || product.sku,
        variantLabel: variant
          ? getVariantDisplayLabel(variant, product.packSummary)
          : product.packSummary || 'Standard',
        ...(variant?.attributes && variant.attributes.length > 0
          ? { variantAttributes: variant.attributes }
          : {}),
        unitPrice,
        quantity: qty,
        lineTotal,
        pricingType: 'retail',
        pricingTierLabel: 'Retail Standard',
        listUnitPriceLkr,
        discountAppliedLkr: lineDiscountApplied,
      });
    }

    const shippingFee = calculateShippingLkr(subtotal, district);

    let discount = 0;
    let appliedCouponCode = '';
    let couponDescription = '';
    if (couponCode) {
      const coupon = await fetchCouponFromFirestore(couponCode);
      if (!coupon) {
        return NextResponse.json(
          { error: `Promo code "${couponCode}" is invalid or inactive.` },
          { status: 400 }
        );
      }
      const now = new Date();
      const validFrom = coupon.validFrom ? new Date(`${coupon.validFrom}T00:00:00`) : null;
      const validUntil = coupon.validUntil ? new Date(`${coupon.validUntil}T23:59:59`) : null;
      const withinDates =
        (!validFrom || Number.isNaN(validFrom.getTime()) || now >= validFrom) &&
        (!validUntil || Number.isNaN(validUntil.getTime()) || now <= validUntil);
      if (!withinDates) {
        return NextResponse.json(
          { error: `Promo code "${coupon.code}" has expired or is not yet active.` },
          { status: 400 }
        );
      }
      const withinUsage =
        !coupon.usageLimit || (coupon.usedCount || 0) < coupon.usageLimit;
      if (!withinUsage) {
        return NextResponse.json(
          { error: `Promo code "${coupon.code}" has reached its redemption limit.` },
          { status: 400 }
        );
      }
      if (subtotal < (coupon.minOrderLkr || 0)) {
        return NextResponse.json(
          {
            error: `Minimum order of Rs. ${Math.round(coupon.minOrderLkr || 0).toLocaleString('en-LK')} required to apply "${coupon.code}".`,
          },
          { status: 400 }
        );
      }

      discount =
        coupon.discountType === 'percentage'
          ? Math.min(subtotal, Math.round((subtotal * coupon.discountValue) / 100))
          : Math.min(subtotal, Math.round(coupon.discountValue));
      appliedCouponCode = coupon.code;
      couponDescription = coupon.description || '';
    }

    const total = Math.max(0, subtotal + shippingFee - discount);

    if (previewCouponOnly) {
      return NextResponse.json({
        preview: true,
        couponCode: appliedCouponCode || undefined,
        couponDescription: couponDescription || undefined,
        subtotal,
        shippingFee,
        discount,
        total,
        itemCount,
      });
    }

    const now = new Date();
    const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
    const orderId = `HI-OPPA-${dateStamp}-${randomPart}`;

    const paymentMethod: PaymentMethod =
      body.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cod';
    const paymentStatus: PaymentStatus =
      paymentMethod === 'cod' ? 'cash_on_delivery' : 'awaiting_transfer';

    const responsePayload = {
      validated: true,
      orderId,
      customerName: name,
      customerEmail: email,
      customerPhone: phone,
      district,
      city,
      addressLine,
      postalCode,
      deliveryNotes,
      couponCode: appliedCouponCode || undefined,
      subtotal,
      shippingFee,
      discount,
      total,
      paymentMethod,
      paymentStatus,
      itemCount,
      items: validatedItems,
    };

    if (idempotencyCacheKey) {
      recentIdempotencyCache.set(idempotencyCacheKey, {
        timestamp: Date.now(),
        payload: responsePayload,
      });
    }

    return NextResponse.json(responsePayload);
  } catch (error) {
    console.error('Order validation failed:', error);
    return NextResponse.json(
      { error: 'Unable to validate checkout details. Please try again.' },
      { status: 500 }
    );
  }
}
