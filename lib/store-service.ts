import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  CartItem,
  CustomerAddress,
  CustomerProfile,
  OrderItem,
  OrderRecord,
  PaymentMethod,
  PaymentStatus,
} from './types';

const GUEST_CART_KEY = 'hi_oppa_guest_cart_v1';
const GUEST_WISHLIST_KEY = 'hi_oppa_guest_wishlist_v1';
const GUEST_ORDERS_KEY = 'hi_oppa_guest_orders_v1';
const RECENTLY_VIEWED_KEY = 'hi_oppa_recently_viewed_v1';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function truncate(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.trim().slice(0, max);
}

function toIsoString(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string') {
    return ts;
  }
  return new Date().toISOString();
}

// ---------- Local Guest Storage Helpers ----------
export function loadGuestCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestCart(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadGuestWishlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestWishlist(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadRecentlyViewed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pushRecentlyViewed(productId: string): string[] {
  if (typeof window === 'undefined') return [];
  const current = loadRecentlyViewed().filter((id) => id !== productId);
  const next = [productId, ...current].slice(0, 6);
  try {
    window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function saveGuestOrderLocal(order: OrderRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getGuestOrdersLocal().filter((o) => o.orderId !== order.orderId);
    window.localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify([order, ...current].slice(0, 20)));
  } catch {
    // Ignore
  }
}

export function getGuestOrdersLocal(): OrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OrderRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ---------- Customer Profile ----------
export async function ensureCustomerProfile(user: User): Promise<CustomerProfile | null> {
  if (!user.uid || !user.email) return null;
  const path = `customers/${user.uid}`;
  const ref = doc(db, 'customers', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        displayName: data.displayName,
        email: data.email,
        phone: data.phone,
        preferredDistrict: data.preferredDistrict,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    }

    const displayName = truncate(user.displayName || user.email.split('@')[0] || 'HI OPPA Guest', 120);
    await setDoc(ref, {
      uid: user.uid,
      displayName,
      email: truncate(user.email, 254),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid: user.uid,
      displayName,
      email: user.email,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCustomerProfile(
  uid: string,
  updates: { displayName: string; phone?: string; preferredDistrict?: string }
): Promise<void> {
  const path = `customers/${uid}`;
  try {
    const ref = doc(db, 'customers', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Customer profile missing');
    }
    const current = snap.data();
    await updateDoc(ref, {
      uid: current.uid,
      email: current.email,
      createdAt: current.createdAt,
      displayName: truncate(updates.displayName, 120) || current.displayName,
      phone: truncate(updates.phone, 30),
      preferredDistrict: truncate(updates.preferredDistrict, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Customer Cart (Firestore Sync) ----------
export function subscribeCustomerCart(
  uid: string,
  onData: (items: CartItem[]) => void
): Unsubscribe {
  const path = `customers/${uid}/cart`;
  const q = query(collection(db, 'customers', uid, 'cart'), where('customerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CartItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          productId: data.productId,
          variantId: data.variantId,
          quantity: data.quantity,
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertCustomerCartItem(uid: string, item: CartItem): Promise<void> {
  const docId = sanitizeId(item.id);
  const path = `customers/${uid}/cart/${docId}`;
  try {
    const ref = doc(db, 'customers', uid, 'cart', docId);
    const existing = await getDoc(ref);
    const clampedQty = Math.min(50, Math.max(1, Math.round(item.quantity)));
    if (existing.exists()) {
      const prev = existing.data();
      await updateDoc(ref, {
        id: prev.id,
        customerId: prev.customerId,
        productId: prev.productId,
        variantId: truncate(item.variantId, 128),
        quantity: clampedQty,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: docId,
        customerId: uid,
        productId: sanitizeId(item.productId),
        variantId: truncate(item.variantId, 128),
        quantity: clampedQty,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeCustomerCartItem(uid: string, itemId: string): Promise<void> {
  const docId = sanitizeId(itemId);
  const path = `customers/${uid}/cart/${docId}`;
  try {
    await deleteDoc(doc(db, 'customers', uid, 'cart', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCustomerCart(uid: string, items: CartItem[]): Promise<void> {
  if (items.length === 0) return;
  const path = `customers/${uid}/cart`;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      batch.delete(doc(db, 'customers', uid, 'cart', sanitizeId(item.id)));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function mergeGuestCartToFirestore(uid: string, guestItems: CartItem[]): Promise<void> {
  if (guestItems.length === 0) return;
  for (const item of guestItems) {
    await upsertCustomerCartItem(uid, item);
  }
}

// ---------- Customer Wishlist (Firestore Sync) ----------
export function subscribeCustomerWishlist(
  uid: string,
  onData: (productIds: string[]) => void
): Unsubscribe {
  const path = `customers/${uid}/wishlist`;
  const q = query(collection(db, 'customers', uid, 'wishlist'), where('customerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data().productId as string));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function setCustomerWishlistItem(
  uid: string,
  productId: string,
  present: boolean
): Promise<void> {
  const docId = sanitizeId(productId);
  const path = `customers/${uid}/wishlist/${docId}`;
  try {
    const ref = doc(db, 'customers', uid, 'wishlist', docId);
    if (present) {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          productId: docId,
          customerId: uid,
          addedAt: serverTimestamp(),
        });
      }
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Customer Addresses ----------
export function subscribeCustomerAddresses(
  uid: string,
  onData: (addresses: CustomerAddress[]) => void
): Unsubscribe {
  const path = `customers/${uid}/addresses`;
  const q = query(collection(db, 'customers', uid, 'addresses'), where('customerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CustomerAddress[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          customerId: data.customerId,
          label: data.label,
          fullName: data.fullName,
          phone: data.phone,
          addressLine: data.addressLine,
          district: data.district,
          city: data.city,
          postalCode: data.postalCode,
          isDefault: Boolean(data.isDefault),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveCustomerAddress(
  uid: string,
  address: Omit<CustomerAddress, 'customerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = sanitizeId(address.id);
  const path = `customers/${uid}/addresses/${id}`;
  try {
    const ref = doc(db, 'customers', uid, 'addresses', id);
    const snap = await getDoc(ref);
    const basePayload = {
      id,
      customerId: uid,
      label: truncate(address.label, 60) || 'Home',
      fullName: truncate(address.fullName, 120),
      phone: truncate(address.phone, 30),
      addressLine: truncate(address.addressLine, 300),
      district: truncate(address.district, 80),
      city: truncate(address.city, 80),
      postalCode: truncate(address.postalCode, 20),
      isDefault: Boolean(address.isDefault),
    };
    if (snap.exists()) {
      const prev = snap.data();
      await updateDoc(ref, {
        ...basePayload,
        createdAt: prev.createdAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomerAddress(uid: string, addressId: string): Promise<void> {
  const id = sanitizeId(addressId);
  const path = `customers/${uid}/addresses/${id}`;
  try {
    await deleteDoc(doc(db, 'customers', uid, 'addresses', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Orders ----------
export async function createFirestoreOrder(
  uid: string,
  order: {
    orderId: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    district: string;
    city: string;
    addressLine: string;
    postalCode?: string;
    deliveryNotes?: string;
    subtotal: number;
    shippingFee: number;
    discount: number;
    total: number;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    itemCount: number;
    items: Omit<OrderItem, 'customerId' | 'orderId'>[];
  }
): Promise<OrderRecord> {
  const safeOrderId = sanitizeId(order.orderId);
  const path = `orders/${safeOrderId}`;
  try {
    const batch = writeBatch(db);
    const orderRef = doc(db, 'orders', safeOrderId);

    const orderDocPayload: Record<string, unknown> = {
      orderId: safeOrderId,
      customerId: uid,
      customerName: truncate(order.customerName, 120),
      customerEmail: truncate(order.customerEmail, 254),
      customerPhone: truncate(order.customerPhone, 30),
      district: truncate(order.district, 80),
      city: truncate(order.city, 80),
      addressLine: truncate(order.addressLine, 300),
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shippingFee),
      discount: Number(order.discount),
      total: Number(order.total),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: 'pending',
      itemCount: Math.round(order.itemCount),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.postalCode && order.postalCode.trim().length > 0) {
      orderDocPayload.postalCode = truncate(order.postalCode, 20);
    }
    if (order.deliveryNotes && order.deliveryNotes.trim().length > 0) {
      orderDocPayload.deliveryNotes = truncate(order.deliveryNotes, 500);
    }

    batch.set(orderRef, orderDocPayload);

    const resolvedItems: OrderItem[] = order.items.map((item) => {
      const safeItemId = sanitizeId(item.id);
      const itemRef = doc(db, 'orders', safeOrderId, 'items', safeItemId);
      const itemPayload: OrderItem = {
        id: safeItemId,
        orderId: safeOrderId,
        customerId: uid,
        productId: sanitizeId(item.productId),
        productName: truncate(item.productName, 200),
        variantLabel: truncate(item.variantLabel, 120),
        unitPrice: Number(item.unitPrice),
        quantity: Math.round(item.quantity),
        lineTotal: Number(item.lineTotal),
      };
      batch.set(itemRef, itemPayload);
      return itemPayload;
    });

    await batch.commit();

    const nowIso = new Date().toISOString();
    return {
      orderId: safeOrderId,
      customerId: uid,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      district: order.district,
      city: order.city,
      addressLine: order.addressLine,
      postalCode: order.postalCode,
      deliveryNotes: order.deliveryNotes,
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      discount: order.discount,
      total: order.total,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: 'pending',
      itemCount: order.itemCount,
      createdAt: nowIso,
      updatedAt: nowIso,
      items: resolvedItems,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCustomerOrders(uid: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        orderId: data.orderId,
        customerId: data.customerId,
        customerName: data.customerName,
        customerEmail: data.customerEmail,
        customerPhone: data.customerPhone,
        district: data.district,
        city: data.city,
        addressLine: data.addressLine,
        postalCode: data.postalCode,
        deliveryNotes: data.deliveryNotes,
        subtotal: data.subtotal,
        shippingFee: data.shippingFee,
        discount: data.discount,
        total: data.total,
        paymentMethod: data.paymentMethod,
        paymentStatus: data.paymentStatus,
        orderStatus: data.orderStatus,
        itemCount: data.itemCount,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    // Fallback query without composite orderBy if index hasn't built yet
    try {
      const qFallback = query(collection(db, 'orders'), where('customerId', '==', uid));
      const snap = await getDocs(qFallback);
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          orderId: data.orderId,
          customerId: data.customerId,
          customerName: data.customerName,
          customerEmail: data.customerEmail,
          customerPhone: data.customerPhone,
          district: data.district,
          city: data.city,
          addressLine: data.addressLine,
          postalCode: data.postalCode,
          deliveryNotes: data.deliveryNotes,
          subtotal: data.subtotal,
          shippingFee: data.shippingFee,
          discount: data.discount,
          total: data.total,
          paymentMethod: data.paymentMethod,
          paymentStatus: data.paymentStatus,
          orderStatus: data.orderStatus,
          itemCount: data.itemCount,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}

export async function fetchCustomerOrderById(
  uid: string,
  orderId: string
): Promise<OrderRecord | null> {
  const safeId = sanitizeId(orderId);
  const path = `orders/${safeId}`;
  try {
    const orderSnap = await getDoc(doc(db, 'orders', safeId));
    if (!orderSnap.exists()) return null;
    const data = orderSnap.data();
    const itemsSnap = await getDocs(
      query(collection(db, 'orders', safeId, 'items'), where('customerId', '==', uid))
    );
    const items: OrderItem[] = itemsSnap.docs.map((d) => d.data() as OrderItem);
    return {
      orderId: data.orderId,
      customerId: data.customerId,
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      district: data.district,
      city: data.city,
      addressLine: data.addressLine,
      postalCode: data.postalCode,
      deliveryNotes: data.deliveryNotes,
      subtotal: data.subtotal,
      shippingFee: data.shippingFee,
      discount: data.discount,
      total: data.total,
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentStatus,
      orderStatus: data.orderStatus,
      itemCount: data.itemCount,
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
      items,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function cancelCustomerPendingOrder(orderId: string): Promise<void> {
  const safeId = sanitizeId(orderId);
  const path = `orders/${safeId}`;
  try {
    const ref = doc(db, 'orders', safeId);
    await updateDoc(ref, {
      orderStatus: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Public Intake: Newsletter & Contact ----------
export async function saveNewsletterSubscription(email: string, source: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const id = sanitizeId(normalized.replace(/[@.]/g, '_'));
  const path = `newsletter_subscribers/${id}`;
  try {
    await setDoc(doc(db, 'newsletter_subscribers', id), {
      email: truncate(normalized, 254),
      source: truncate(source, 60) || 'storefront',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveContactSubmission(payload: {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `contact_messages/${id}`;
  try {
    const docData: Record<string, unknown> = {
      name: truncate(payload.name, 120),
      email: truncate(payload.email.trim(), 254),
      subject: truncate(payload.subject, 160),
      message: truncate(payload.message, 2000),
      createdAt: serverTimestamp(),
    };
    if (payload.phone && payload.phone.trim().length > 0) {
      docData.phone = truncate(payload.phone, 30);
    }
    await setDoc(doc(db, 'contact_messages', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
