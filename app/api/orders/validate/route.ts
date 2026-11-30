import { NextRequest, NextResponse } from 'next/server';
import {
  calculateShippingLkr,
  getProductById,
  SRI_LANKA_DISTRICTS,
} from '@/lib/catalog';
import { PaymentMethod, PaymentStatus } from '@/lib/types';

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

function pruneIdempotencyCache() {
  const now = Date.now();
  for (const [key, value] of recentIdempotencyCache.entries()) {
    if (now - value.timestamp > 120_000) {
      recentIdempotencyCache.delete(key);
    }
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
      return NextResponse.json(
        { error: 'Your cart is empty.' },
        { status: 400 }
      );
    }

    let subtotal = 0;
    let itemCount = 0;
    const validatedItems = [];

    for (let index = 0; index < body.items.length; index++) {
      const rawItem = body.items[index];
      const product = getProductById(rawItem.productId);
      if (!product) {
        return NextResponse.json(
          { error: `Product "${rawItem.productId}" is no longer available.` },
          { status: 400 }
        );
      }

      const variant =
        product.variants.find((v) => v.id === rawItem.variantId) || product.variants[0];
      const qty = Math.round(Number(rawItem.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
        return NextResponse.json(
          { error: `Invalid quantity for ${product.name}.` },
          { status: 400 }
        );
      }
      if (qty > variant.stockQuantity) {
        return NextResponse.json(
          {
            error: `Only ${variant.stockQuantity} unit(s) of ${product.name} (${variant.label}) currently in stock.`,
          },
          { status: 400 }
        );
      }

      const unitPrice = variant.priceLkr;
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      itemCount += qty;

      validatedItems.push({
        id: `item_${index + 1}_${product.id.slice(0, 24)}`,
        productId: product.id,
        productName: product.name,
        variantLabel: variant.label,
        unitPrice,
        quantity: qty,
        lineTotal,
      });
    }

    const shippingFee = calculateShippingLkr(subtotal, district);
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
