import { NextRequest, NextResponse } from 'next/server';
import {
  calculateShippingLkr,
  getProductById,
  SRI_LANKA_DISTRICTS,
} from '@/lib/catalog';
import { applyActiveOffersToProduct } from '@/lib/cms-service';
import {
  CmsOffer,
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
}

interface OrderValidateBody {
  idempotencyKey?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  district: string;
  city: string;
  addressLine: string;
  postalCode?: string;
  deliveryNotes?: string;
  paymentMethod: PaymentMethod;
  items: CheckoutItemInput[];
}

const recentIdempotencyCache = new Map<string, { timestamp: number; payload: unknown }>();
const WESTERN_DISTRICTS = ['Colombo', 'Gampaha', 'Kalutara'];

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

async function fetchPublishedProductFromFirestore(productId: string): Promise<Product | undefined> {
  try {
    const safeId = encodeURIComponent(productId);
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/products/${safeId}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return undefined;
    const docJson = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!docJson.fields) return undefined;
    const decoded = decodeDocFields(docJson.fields);
    if (decoded.status !== 'published') return undefined;
    return decoded as unknown as Product;
  } catch {
    return undefined;
  }
}

async function fetchPublishedOffersFromFirestore(): Promise<CmsOffer[]> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/offers`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{ fields?: Record<string, FirestoreValue> }>;
    };
    return (data.documents || [])
      .map((d) => decodeDocFields(d.fields) as unknown as CmsOffer)
      .filter((o) => o && o.status === 'published' && o.active);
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

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as OrderValidateBody;
    pruneIdempotencyCache();

    if (body.idempotencyKey && recentIdempotencyCache.has(body.idempotencyKey)) {
      return NextResponse.json(recentIdempotencyCache.get(body.idempotencyKey)!.payload);
    }

    const name = (body.customerName || '').trim();
    const email = (body.customerEmail || '').trim();
    const phone = (body.customerPhone || '').trim();
    const district = (body.district || '').trim();
    const city = (body.city || '').trim();
    const addressLine = (body.addressLine || '').trim();
    const postalCode = (body.postalCode || '').trim().slice(0, 20);
    const deliveryNotes = (body.deliveryNotes || '').trim().slice(0, 500);

    if (name.length < 2 || name.length > 120) {
      return NextResponse.json(
        { error: 'Please provide a valid full name (2–120 characters).' },
        { status: 400 }
      );
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Please provide a valid email address.' },
        { status: 400 }
      );
    }
    if (!/^[+\d\s()-]{7,30}$/.test(phone)) {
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
    if (city.length < 2 || city.length > 80 || addressLine.length < 5 || addressLine.length > 300) {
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
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'Your cart is empty.' }, { status: 400 });
    }

    const [activeOffers, websiteSettings] = await Promise.all([
      fetchPublishedOffersFromFirestore(),
      fetchWebsiteSettingsFromFirestore(),
    ]);

    let subtotal = 0;
    let itemCount = 0;
    const validatedItems = [];

    for (let index = 0; index < body.items.length; index++) {
      const rawItem = body.items[index];
      const rawProduct =
        (await fetchPublishedProductFromFirestore(rawItem.productId)) ||
        getProductById(rawItem.productId);

      if (!rawProduct) {
        return NextResponse.json(
          { error: `Product "${rawItem.productId}" is no longer available.` },
          { status: 400 }
        );
      }

      const product =
        activeOffers.length > 0
          ? applyActiveOffersToProduct(rawProduct, activeOffers)
          : rawProduct;

      const variant =
        product.variants?.find((v) => v.id === rawItem.variantId) || product.variants?.[0];
      const isDefaultVariant = !variant || variant.id === product.variants?.[0]?.id;
      const unitPrice = isDefaultVariant
        ? product.priceLkr
        : variant?.priceLkr ?? product.priceLkr;
      const qty = Math.round(Number(rawItem.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
        return NextResponse.json(
          { error: `Invalid quantity for ${product.name}.` },
          { status: 400 }
        );
      }

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      itemCount += qty;

      validatedItems.push({
        id: `item_${index + 1}_${product.id.slice(0, 24)}`,
        productId: product.id,
        productName: product.name,
        variantLabel: variant?.label || product.packSummary || 'Standard',
        unitPrice,
        quantity: qty,
        lineTotal,
      });
    }

    let shippingFee = calculateShippingLkr(subtotal, district);
    if (websiteSettings) {
      if (subtotal <= 0) {
        shippingFee = 0;
      } else {
        const standard = websiteSettings.standardShippingFeeLkr ?? 450;
        const outstation = websiteSettings.outstationShippingFeeLkr ?? 600;
        shippingFee = WESTERN_DISTRICTS.includes(district) ? standard : outstation;
      }
    }

    const discount = 0;
    const total = subtotal + shippingFee - discount;

    const now = new Date();
    const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
    const orderId = `HI-OPPA-${dateStamp}-${randomPart}`;

    const paymentStatus: PaymentStatus =
      body.paymentMethod === 'cod' ? 'cash_on_delivery' : 'awaiting_transfer';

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
      subtotal,
      shippingFee,
      discount,
      total,
      paymentMethod: body.paymentMethod,
      paymentStatus,
      itemCount,
      items: validatedItems,
    };

    if (body.idempotencyKey) {
      recentIdempotencyCache.set(body.idempotencyKey, {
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
