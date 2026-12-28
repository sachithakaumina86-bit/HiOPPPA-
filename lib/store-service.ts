import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isValidEmail } from './security';
import { CartItem, OrderRecord } from './types';

const GUEST_CART_KEY = 'hi_oppa_guest_cart_v1';
const GUEST_WISHLIST_KEY = 'hi_oppa_guest_wishlist_v1';
const GUEST_RECENT_KEY = 'hi_oppa_recent_products_v1';
const GUEST_ORDERS_KEY = 'hi_oppa_guest_orders_v1';

export function loadGuestCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    return raw ? (JSON.parse(raw) as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestCart(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
}

export function loadGuestWishlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestWishlist(productIds: string[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(productIds));
}

export function loadRecentlyViewed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function pushRecentlyViewed(productId: string): string[] {
  const existing = loadRecentlyViewed().filter((id) => id !== productId);
  const next = [productId, ...existing].slice(0, 6);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(GUEST_RECENT_KEY, JSON.stringify(next));
  }
  return next;
}

export function saveGuestOrderLocal(order: OrderRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(GUEST_ORDERS_KEY);
    const list = raw ? (JSON.parse(raw) as OrderRecord[]) : [];
    const next = [order, ...list.filter((o) => o.orderId !== order.orderId)].slice(0, 20);
    window.localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
}

export function getGuestOrdersLocal(): OrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_ORDERS_KEY);
    return raw ? (JSON.parse(raw) as OrderRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveNewsletterSubscription(email: string, source: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmail(normalized)) {
    throw new Error('Please enter a valid email address.');
  }
  const cleanSource = source.trim().slice(0, 60) || 'storefront';
  const id = normalized.replace(/[^a-z0-9_-]/g, '_').slice(0, 120);
  const path = `newsletter_subscribers/${id}`;
  try {
    await setDoc(doc(db, 'newsletter_subscribers', id), {
      email: normalized,
      source: cleanSource,
      subscribedAt: serverTimestamp(),
    });
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code.includes('permission-denied') || code.includes('already-exists')) {
      throw new Error('This email address is already subscribed to HI OPPA updates.');
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function submitContactMessage(payload: {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
}): Promise<string> {
  const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `contact_messages/${id}`;
  try {
    await setDoc(doc(db, 'contact_messages', id), {
      id,
      name: payload.name.trim().slice(0, 120),
      email: payload.email.trim().slice(0, 160),
      ...(payload.phone?.trim() ? { phone: payload.phone.trim().slice(0, 40) } : {}),
      subject: payload.subject.trim().slice(0, 200),
      message: payload.message.trim().slice(0, 4000),
      status: 'new',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function savePublicOrder(order: OrderRecord): Promise<void> {
  const safeOrderId = order.orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!safeOrderId) {
    throw new Error('Unable to generate a valid order reference ID.');
  }

  const customerName = order.customerName.trim().slice(0, 120);
  const customerEmail = (order.customerEmail || 'guest@hioppa.lk').trim().slice(0, 160);
  const customerPhone = order.customerPhone.trim().slice(0, 30);
  const district = order.district.trim().slice(0, 60);
  const city = order.city.trim().slice(0, 80);
  const addressLine = order.addressLine.trim().slice(0, 300);
  const items = (order.items || []).slice(0, 50);

  if (customerName.length < 2 || customerPhone.length < 5 || district.length < 1 || city.length < 1 || addressLine.length < 2 || items.length === 0) {
    throw new Error('Please complete all required delivery details and ensure your cart is not empty.');
  }

  const couponCode = order.couponCode?.trim().slice(0, 32);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', safeOrderId), {
      orderId: safeOrderId,
      customerId: order.customerId || 'guest_session',
      customerName,
      customerEmail: customerEmail.length >= 3 ? customerEmail : 'guest@hioppa.lk',
      customerPhone,
      district,
      city,
      addressLine,
      postalCode: (order.postalCode || '').trim().slice(0, 20),
      deliveryNotes: (order.deliveryNotes || '').trim().slice(0, 500),
      ...(couponCode ? { couponCode } : {}),
      subtotal: Math.max(0, Math.round(order.subtotal)),
      shippingFee: Math.max(0, Math.round(order.shippingFee)),
      discount: Math.max(0, Math.round(order.discount)),
      total: Math.max(0, Math.round(order.total)),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: 'pending',
      stockDeducted: false,
      itemCount: Math.max(1, Math.round(order.itemCount)),
      source: 'website',
      items: items.map((it) => ({
        id: String(it.id).slice(0, 80),
        orderId: safeOrderId,
        customerId: String(it.customerId || 'guest_session').slice(0, 60),
        productId: String(it.productId).slice(0, 128),
        productName: String(it.productName).slice(0, 200),
        variantLabel: String(it.variantLabel).slice(0, 120),
        ...(it.variantId ? { variantId: String(it.variantId).slice(0, 64) } : {}),
        ...(it.sku ? { sku: String(it.sku).slice(0, 64) } : {}),
        ...(Array.isArray(it.variantAttributes) && it.variantAttributes.length > 0
          ? {
              variantAttributes: it.variantAttributes.slice(0, 8).map((a) => ({
                name: String(a.name || '').slice(0, 48),
                value: String(a.value || '').slice(0, 80),
              })),
            }
          : {}),
        unitPrice: Math.max(0, Math.round(it.unitPrice)),
        quantity: Math.max(1, Math.round(it.quantity)),
        lineTotal: Math.max(0, Math.round(it.lineTotal)),
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = `ord_${safeOrderId}`;
    const paymentLabel = order.paymentMethod === 'cod' ? 'COD' : 'Bank Transfer';
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      title: 'New Online Order Placed',
      message: `${safeOrderId} from ${customerName.slice(0, 80)} (${city.slice(0, 40)}, ${district.slice(0, 40)}) — Rs. ${Math.max(0, Math.round(order.total)).toLocaleString()} (${paymentLabel}).`.slice(0, 400),
      category: 'order',
      severity: 'info',
      targetRole: 'all',
      read: false,
      linkHref: '/orders',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${safeOrderId}`);
  }
}

