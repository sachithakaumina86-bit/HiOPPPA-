import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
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
  const id = normalized.replace(/[^a-z0-9_-]/g, '_').slice(0, 120);
  const path = `newsletter_subscribers/${id}`;
  try {
    await setDoc(doc(db, 'newsletter_subscribers', id), {
      email: normalized,
      source: source.slice(0, 60),
      subscribedAt: serverTimestamp(),
    });
  } catch (err) {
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
