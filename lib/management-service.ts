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
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { logAdminActivity, normalizeDoc, stripUndefined, toSafeId } from './cms-service';
import { COMPANY_INFO, SHIPPING_CONFIG } from './catalog';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  isValidEmail,
  isValidPhone,
  sanitizePhone,
  sanitizePlainText,
  sanitizeSingleLine,
  toSafeUserMessage,
} from './security';
import {
  AuditLogRecord,
  AvailabilityStatus,
  BusinessSettings,
  CouponRecord,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  NotificationRecord,
  OrderItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  PurchaseOrder,
  ReturnRecord,
  SalesTransaction,
  StockMovement,
  SupplierRecord,
  WorkspaceRole,
} from './types';

export interface ManagementActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
}

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  id: 'main',
  companyName: COMPANY_INFO.legalEntity,
  registrationNumber: COMPANY_INFO.registrationNo,
  taxId: '',
  headquartersAddress: 'Matara Headquarters — Trade & Fulfillment Center, Southern Province, Sri Lanka',
  warehouseAddress: 'Matara Main Warehouse & Colombo Dispatch Hub, Sri Lanka',
  defaultCurrency: 'LKR',
  lowStockThreshold: 10,
  autoDeductStockOnOrder: true,
  requireReturnApproval: true,
  enableLowStockAlerts: true,
  autoConfirmManualOrders: true,
  defaultOrderDispatchSlaHours: 24,
  notifyOnNewOrder: true,
  notifyOnLowStock: true,
  notifyOnPendingPurchase: true,
  notifyOnPendingPayment: true,
  defaultDateRangePreset: 'last_30_days',
  defaultChartGranularity: 'daily',
  fiscalYearStartMonth: 1,
  standardShippingLkr: SHIPPING_CONFIG.standardDeliveryFeeLkr,
  outstationShippingLkr: SHIPPING_CONFIG.outstationDeliveryFeeLkr,
};

function computeStockStatus(qty: number, reorderLevel: number): {
  invStatus: InventoryItem['status'];
  prodStatus: AvailabilityStatus;
} {
  if (qty <= 0) {
    return { invStatus: 'out_of_stock', prodStatus: 'out_of_stock' };
  }
  if (qty <= reorderLevel) {
    return { invStatus: 'low_stock', prodStatus: 'low_stock' };
  }
  return { invStatus: 'healthy', prodStatus: 'in_stock' };
}

export function subscribeManagementCollection<T extends object>(
  collectionName: string,
  callback: (items: T[]) => void,
  options?: {
    orderByField?: string;
    direction?: 'asc' | 'desc';
    maxItems?: number;
    onError?: (message: string) => void;
  }
): () => void {
  const maxItems = options?.maxItems ?? 250;
  const q = options?.orderByField
    ? query(
        collection(db, collectionName),
        orderBy(options.orderByField, options.direction || 'desc'),
        limit(maxItems)
      )
    : query(collection(db, collectionName), limit(maxItems));

  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<T>(d.data(), d.id)));
    },
    (err) => {
      options?.onError?.(
        toSafeUserMessage(err, `Unable to load ${collectionName} records.`)
      );
    }
  );
}

export function subscribeBusinessSettings(
  callback: (settings: BusinessSettings) => void,
  onError?: (message: string) => void
): () => void {
  return onSnapshot(
    doc(db, 'businessSettings', 'main'),
    (snap) => {
      if (!snap.exists()) {
        callback(DEFAULT_BUSINESS_SETTINGS);
        return;
      }
      callback({
        ...DEFAULT_BUSINESS_SETTINGS,
        ...normalizeDoc<BusinessSettings>(snap.data(), 'main'),
        id: 'main',
      });
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load business settings.'));
    }
  );
}

export async function writeAuditLog(params: {
  actor: ManagementActor;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  previousValues?: string;
  updatedValues?: string;
}): Promise<void> {
  const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanSummary = sanitizeSingleLine(params.summary, 480) || `${params.action} ${params.entityType}`;
  const prevClean = params.previousValues ? sanitizeSingleLine(params.previousValues, 500) : undefined;
  const updClean = params.updatedValues ? sanitizeSingleLine(params.updatedValues, 500) : undefined;
  try {
    await setDoc(doc(db, 'auditLogs', id), stripUndefined({
      id,
      actorUid: params.actor.uid,
      actorEmail: sanitizeSingleLine(params.actor.email, 160),
      actorRole: params.actor.role,
      module: sanitizeSingleLine(params.module, 60),
      action: sanitizeSingleLine(params.action, 60),
      entityType: sanitizeSingleLine(params.entityType, 60),
      entityId: sanitizeSingleLine(params.entityId, 128),
      summary: cleanSummary,
      previousValues: prevClean,
      updatedValues: updClean,
      createdAt: serverTimestamp(),
    }));
  } catch {
    // Audit logging should not crash user workflows if offline
  }

  if (params.actor.role === 'owner') {
    await logAdminActivity({
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: cleanSummary,
    });
  }
}

export async function createSystemNotification(params: {
  title: string;
  message: string;
  category: NotificationRecord['category'];
  severity: NotificationRecord['severity'];
  targetRole?: NotificationRecord['targetRole'];
  linkHref?: string;
}): Promise<void> {
  const id = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      title: sanitizeSingleLine(params.title, 140),
      message: sanitizeSingleLine(params.message, 400),
      category: params.category,
      severity: params.severity,
      targetRole: params.targetRole || 'all',
      read: false,
      ...(params.linkHref ? { linkHref: params.linkHref.slice(0, 160) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  const safeId = toSafeId(id, 'ntf');
  try {
    await setDoc(
      doc(db, 'notifications', safeId),
      { read: true },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${safeId}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids.slice(0, 100)) {
    const safeId = toSafeId(id, 'ntf');
    batch.set(doc(db, 'notifications', safeId), { read: true }, { merge: true });
  }
  await batch.commit();
}

export async function saveBusinessSettings(
  settings: BusinessSettings,
  actor: ManagementActor
): Promise<void> {
  const payload = stripUndefined({
    id: 'main' as const,
    companyName: sanitizeSingleLine(settings.companyName, 160) || COMPANY_INFO.legalEntity,
    registrationNumber: sanitizeSingleLine(settings.registrationNumber, 80) || COMPANY_INFO.registrationNo,
    taxId: sanitizeSingleLine(settings.taxId || '', 60),
    headquartersAddress: sanitizeSingleLine(settings.headquartersAddress, 300),
    warehouseAddress: sanitizeSingleLine(settings.warehouseAddress, 300),
    defaultCurrency: sanitizeSingleLine(settings.defaultCurrency || 'LKR', 10) || 'LKR',
    lowStockThreshold: Math.max(1, Math.min(5000, Math.round(Number(settings.lowStockThreshold) || 10))),
    autoDeductStockOnOrder: Boolean(settings.autoDeductStockOnOrder),
    requireReturnApproval: Boolean(settings.requireReturnApproval),
    enableLowStockAlerts: settings.enableLowStockAlerts !== false,
    autoConfirmManualOrders: settings.autoConfirmManualOrders !== false,
    defaultOrderDispatchSlaHours: Math.max(1, Math.min(240, Math.round(Number(settings.defaultOrderDispatchSlaHours) || 24))),
    notifyOnNewOrder: settings.notifyOnNewOrder !== false,
    notifyOnLowStock: settings.notifyOnLowStock !== false,
    notifyOnPendingPurchase: settings.notifyOnPendingPurchase !== false,
    notifyOnPendingPayment: settings.notifyOnPendingPayment !== false,
    defaultDateRangePreset: settings.defaultDateRangePreset || 'last_30_days',
    defaultChartGranularity: settings.defaultChartGranularity || 'daily',
    fiscalYearStartMonth: Math.max(1, Math.min(12, Math.round(Number(settings.fiscalYearStartMonth) || 1))),
    standardShippingLkr: Math.max(0, Math.min(100000, Math.round(Number(settings.standardShippingLkr) || 0))),
    outstationShippingLkr: Math.max(0, Math.min(100000, Math.round(Number(settings.outstationShippingLkr) || 0))),
    updatedByEmail: actor.email,
    updatedAt: serverTimestamp(),
  });
  try {
    const prevSnap = await getDoc(doc(db, 'businessSettings', 'main'));
    const prevData = prevSnap.exists() ? (prevSnap.data() as BusinessSettings) : null;
    await setDoc(doc(db, 'businessSettings', 'main'), payload, { merge: false });
    await writeAuditLog({
      actor,
      module: 'businessSettings',
      action: 'update',
      entityType: 'businessSettings',
      entityId: 'main',
      summary: `Updated corporate business settings (low stock threshold: ${payload.lowStockThreshold}).`,
      previousValues: prevData
        ? `threshold=${prevData.lowStockThreshold}, shipping=${prevData.standardShippingLkr}/${prevData.outstationShippingLkr}`
        : undefined,
      updatedValues: `threshold=${payload.lowStockThreshold}, shipping=${payload.standardShippingLkr}/${payload.outstationShippingLkr}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/main');
  }
}

export async function syncInventoryFromProducts(
  products: Product[],
  actor: ManagementActor
): Promise<number> {
  const existingSnap = await getDocs(collection(db, 'inventory'));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const missing = products.filter((p) => p.id && !existingIds.has(p.id));
  if (missing.length === 0) return 0;

  const batch = writeBatch(db);
  for (const p of missing.slice(0, 150)) {
    const qty = Math.max(0, Math.round(p.stockQuantity || 0));
    const reorderLevel = 10;
    const { invStatus } = computeStockStatus(qty, reorderLevel);
    batch.set(doc(db, 'inventory', p.id), {
      id: p.id,
      productId: p.id,
      sku: sanitizeSingleLine(p.sku || p.id.toUpperCase(), 64),
      productName: sanitizeSingleLine(p.name, 200),
      brand: sanitizeSingleLine(p.brand, 120),
      category: sanitizeSingleLine(p.mainCategoryLabel || p.mainCategory, 120),
      currentStock: qty,
      reservedStock: 0,
      reorderLevel,
      unitCostLkr: 0,
      sellingPriceLkr: Math.max(0, Math.round(p.priceLkr || 0)),
      warehouseLocation: 'Matara Main Warehouse',
      batchCode: sanitizeSingleLine(p.lotCode || '', 80),
      status: invStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  await writeAuditLog({
    actor,
    module: 'inventory',
    action: 'sync',
    entityType: 'inventory',
    entityId: 'catalog_sync',
    summary: `Initialized ${missing.length} inventory warehouse records from shared products catalog.`,
  });
  return missing.length;
}

export async function adjustInventoryStock(params: {
  inventoryItem?: InventoryItem;
  product?: Product;
  movementType: StockMovement['movementType'];
  quantityDelta: number;
  reason: string;
  warehouseLocation?: string;
  reorderLevel?: number;
  batchCode?: string;
  expiryDate?: string;
  unitCostLkr?: number;
  referenceId?: string;
}, actor: ManagementActor): Promise<void> {
  const targetId = toSafeId(
    params.inventoryItem?.id || params.product?.id || '',
    'inv'
  );
  const prodId = params.inventoryItem?.productId || params.product?.id || targetId;
  const reason = sanitizeSingleLine(params.reason, 280) || 'Manual stock adjustment';
  const delta = Math.round(params.quantityDelta);

  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Stock adjustment quantity must be non-zero.');
  }

  const invRef = doc(db, 'inventory', targetId);
  const prodRef = doc(db, 'products', prodId);
  const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const movRef = doc(db, 'stockMovements', movId);

  const txResult: { finalStock: number; finalStatus: InventoryItem['status'] } = {
    finalStock: 0,
    finalStatus: 'healthy',
  };
  let resolvedName =
    params.inventoryItem?.productName || params.product?.name || 'Korean Product';
  let resolvedSku =
    params.inventoryItem?.sku || params.product?.sku || targetId.toUpperCase();
  let previousStock = params.inventoryItem?.currentStock ?? params.product?.stockQuantity ?? 0;

  try {
    await runTransaction(db, async (tx) => {
      const invSnap = await tx.get(invRef);
      const prodSnap = await tx.get(prodRef);

      const invData = invSnap.exists() ? (invSnap.data() as InventoryItem) : null;
      const prodData = prodSnap.exists() ? (prodSnap.data() as Product) : null;

      previousStock = invData?.currentStock ?? prodData?.stockQuantity ?? previousStock;
      const reorderLevel = Math.max(
        0,
        Math.round(params.reorderLevel ?? invData?.reorderLevel ?? 10)
      );
      if (params.movementType === 'stock_out' && previousStock + delta < 0) {
        throw new Error(`Stock cannot go negative (available: ${previousStock} units).`);
      }
      const nextFinalStock = Math.max(0, previousStock + delta);
      const { invStatus, prodStatus } = computeStockStatus(nextFinalStock, reorderLevel);
      txResult.finalStock = nextFinalStock;
      txResult.finalStatus = invStatus;

      resolvedName = invData?.productName || prodData?.name || resolvedName;
      resolvedSku = invData?.sku || prodData?.sku || resolvedSku;

      const nextInv = stripUndefined({
        id: targetId,
        productId: prodId,
        sku: sanitizeSingleLine(resolvedSku, 64),
        productName: sanitizeSingleLine(resolvedName, 200),
        brand: sanitizeSingleLine(invData?.brand || prodData?.brand || params.product?.brand || '', 120),
        category: sanitizeSingleLine(
          invData?.category || prodData?.mainCategoryLabel || params.product?.mainCategoryLabel || '',
          120
        ),
        currentStock: nextFinalStock,
        reservedStock: invData?.reservedStock ?? 0,
        reorderLevel,
        unitCostLkr: Math.max(
          0,
          Math.round(params.unitCostLkr ?? invData?.unitCostLkr ?? 0)
        ),
        sellingPriceLkr: Math.max(
          0,
          Math.round(prodData?.priceLkr ?? invData?.sellingPriceLkr ?? params.product?.priceLkr ?? 0)
        ),
        warehouseLocation:
          sanitizeSingleLine(
            params.warehouseLocation || invData?.warehouseLocation || 'Matara Main Warehouse',
            120
          ) || 'Matara Main Warehouse',
        batchCode: sanitizeSingleLine(params.batchCode ?? invData?.batchCode ?? prodData?.lotCode ?? '', 80),
        expiryDate: sanitizeSingleLine(params.expiryDate ?? invData?.expiryDate ?? '', 40),
        supplierId: invData?.supplierId || '',
        supplierName: invData?.supplierName || '',
        status: invStatus,
        createdAt: invSnap.exists() && invData?.createdAt ? invData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(invRef, nextInv, { merge: false });

      if (prodSnap.exists()) {
        tx.update(prodRef, {
          stockQuantity: nextFinalStock,
          availabilityStatus: prodStatus,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movRef, {
        id: movId,
        productId: prodId,
        productName: sanitizeSingleLine(resolvedName, 200),
        sku: sanitizeSingleLine(resolvedSku, 64),
        movementType: params.movementType,
        quantityDelta: delta,
        previousStock,
        newStock: nextFinalStock,
        reason,
        referenceId: sanitizeSingleLine(params.referenceId || '', 100),
        actorUid: actor.uid,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });

    if (txResult.finalStatus === 'low_stock' || txResult.finalStatus === 'out_of_stock') {
      await createSystemNotification({
        title: txResult.finalStatus === 'out_of_stock' ? 'Out of Stock Alert' : 'Low Stock Alert',
        message: `${resolvedName} (${resolvedSku}) is now ${txResult.finalStatus.replace('_', ' ')} (${txResult.finalStock} units remaining).`,
        category: 'stock',
        severity: txResult.finalStatus === 'out_of_stock' ? 'critical' : 'warning',
        targetRole: 'all',
      });
    }

    await writeAuditLog({
      actor,
      module: 'inventory',
      action: params.movementType,
      entityType: 'inventory',
      entityId: targetId,
      summary: `Adjusted ${resolvedName} stock from ${previousStock} to ${txResult.finalStock} (${delta > 0 ? '+' : ''}${delta}): ${reason}.`,
      previousValues: `stock=${previousStock}`,
      updatedValues: `stock=${txResult.finalStock}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory/${targetId}`);
  }
}

export async function updateInventoryItemMeta(
  item: {
    id: string;
    productId: string;
    sku: string;
    productName: string;
    currentStock: number;
    reorderLevel: number;
    unitCostLkr: number;
    sellingPriceLkr: number;
    warehouseLocation: string;
    batchCode?: string;
    expiryDate?: string;
  },
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(item.id || item.productId, 'inv');
  const refDoc = doc(db, 'inventory', safeId);
  const reorder = Math.max(0, Math.round(item.reorderLevel));
  const { invStatus } = computeStockStatus(Math.max(0, Math.round(item.currentStock)), reorder);
  try {
    const snap = await getDoc(refDoc);
    await setDoc(
      refDoc,
      stripUndefined({
        id: safeId,
        productId: item.productId || safeId,
        sku: sanitizeSingleLine(item.sku, 64),
        productName: sanitizeSingleLine(item.productName, 200),
        currentStock: Math.max(0, Math.round(item.currentStock)),
        reorderLevel: reorder,
        unitCostLkr: Math.max(0, Math.round(item.unitCostLkr || 0)),
        sellingPriceLkr: Math.max(0, Math.round(item.sellingPriceLkr || 0)),
        warehouseLocation: sanitizeSingleLine(item.warehouseLocation, 120) || 'Matara Main Warehouse',
        batchCode: sanitizeSingleLine(item.batchCode || '', 80),
        expiryDate: sanitizeSingleLine(item.expiryDate || '', 40),
        status: invStatus,
        createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await writeAuditLog({
      actor,
      module: 'inventory',
      action: 'update',
      entityType: 'inventory',
      entityId: safeId,
      summary: `Updated inventory cost/threshold for ${item.productName} (cost: Rs. ${Math.round(item.unitCostLkr || 0).toLocaleString()}, reorder: ${reorder}).`,
      updatedValues: `unitCost=${Math.round(item.unitCostLkr || 0)}, reorder=${reorder}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory/${safeId}`);
  }
}

export async function createManualOrder(params: {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  district: string;
  city: string;
  addressLine: string;
  postalCode?: string;
  deliveryNotes?: string;
  paymentMethod: PaymentMethod;
  source: 'manual' | 'whatsapp';
  items: { product: Product; quantity: number }[];
  discountLkr?: number;
  shippingFeeLkr?: number;
  couponCode?: string;
  autoDeductStock?: boolean;
}, actor: ManagementActor): Promise<OrderRecord> {
  const cleanName = sanitizeSingleLine(params.customerName, 120);
  const cleanEmail = sanitizeSingleLine(params.customerEmail, 160).toLowerCase();
  const cleanPhone = sanitizePhone(params.customerPhone);
  const cleanDistrict = sanitizeSingleLine(params.district, 60) || 'Matara';
  const cleanCity = sanitizeSingleLine(params.city, 80) || 'Matara';
  const cleanAddress = sanitizeSingleLine(params.addressLine, 300);

  if (cleanName.length < 2) throw new Error('Customer name is required.');
  if (!isValidPhone(cleanPhone)) throw new Error('Valid Sri Lankan or international phone number required.');
  if (cleanEmail && !isValidEmail(cleanEmail)) throw new Error('Please enter a valid customer email.');
  if (cleanAddress.length < 3) throw new Error('Delivery address is required.');
  if (!params.items || params.items.length === 0) throw new Error('Add at least one product to the order.');

  const orderId = `HO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const customerDocId = toSafeId(cleanPhone.replace(/\D/g, '') || cleanEmail || cleanName, 'cust');

  let subtotal = 0;
  let itemCount = 0;
  const orderItems: OrderItem[] = params.items.slice(0, 50).map((entry, idx) => {
    const qty = Math.max(1, Math.min(99, Math.round(entry.quantity || 1)));
    const unitPrice = Math.max(0, Math.round(entry.product.priceLkr));
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    itemCount += qty;
    return {
      id: `${orderId}_item_${idx + 1}`,
      orderId,
      customerId: customerDocId,
      productId: entry.product.id,
      productName: sanitizeSingleLine(entry.product.name, 200),
      variantLabel: sanitizeSingleLine(entry.product.packSummary || 'Standard', 120),
      unitPrice,
      quantity: qty,
      lineTotal,
    };
  });

  const shippingFee = Math.max(
    0,
    Math.round(
      params.shippingFeeLkr ??
        (cleanDistrict === 'Colombo' || cleanDistrict === 'Gampaha' || cleanDistrict === 'Kalutara'
          ? SHIPPING_CONFIG.standardDeliveryFeeLkr
          : SHIPPING_CONFIG.outstationDeliveryFeeLkr)
    )
  );
  const discount = Math.max(0, Math.min(subtotal, Math.round(params.discountLkr || 0)));
  const total = Math.max(0, subtotal + shippingFee - discount);
  const paymentStatus: PaymentStatus =
    params.paymentMethod === 'cod' ? 'cash_on_delivery' : 'awaiting_transfer';

  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  batch.set(doc(db, 'orders', orderId), stripUndefined({
    orderId,
    customerId: customerDocId,
    customerName: cleanName,
    customerEmail: cleanEmail || 'orderdesk@hioppa.lk',
    customerPhone: cleanPhone,
    district: cleanDistrict,
    city: cleanCity,
    addressLine: cleanAddress,
    postalCode: sanitizeSingleLine(params.postalCode || '', 20),
    deliveryNotes: sanitizePlainText(params.deliveryNotes || '', 500),
    subtotal,
    shippingFee,
    discount,
    total,
    paymentMethod: params.paymentMethod,
    paymentStatus,
    orderStatus: 'confirmed' as OrderStatus,
    itemCount,
    couponCode: params.couponCode ? sanitizeSingleLine(params.couponCode, 32).toUpperCase() : undefined,
    source: params.source,
    assignedToUid: actor.uid,
    assignedToName: actor.email,
    items: orderItems,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));

  const txId = `tx_${orderId}`;
  batch.set(doc(db, 'salesTransactions', txId), {
    id: txId,
    orderId,
    customerName: cleanName,
    amountLkr: total,
    paymentMethod: params.paymentMethod,
    paymentStatus: 'pending',
    transactionDate: nowIso.slice(0, 10),
    recordedByEmail: actor.email,
    createdAt: serverTimestamp(),
  });

  const existingCustomerSnap = await getDoc(doc(db, 'customers', customerDocId));
  const prevCust = existingCustomerSnap.exists()
    ? (existingCustomerSnap.data() as CustomerRecord)
    : null;
  const nextTotalOrders = (prevCust?.totalOrders || 0) + 1;
  const nextTotalSpent = (prevCust?.totalSpentLkr || 0) + total;

  batch.set(
    doc(db, 'customers', customerDocId),
    stripUndefined({
      id: customerDocId,
      name: cleanName,
      email: cleanEmail || prevCust?.email || 'orderdesk@hioppa.lk',
      phone: cleanPhone,
      district: cleanDistrict,
      city: cleanCity,
      addressLine: cleanAddress,
      totalOrders: nextTotalOrders,
      totalSpentLkr: nextTotalSpent,
      loyaltyTier: nextTotalSpent >= 75000 ? 'vip' : nextTotalSpent >= 25000 ? 'silver' : 'standard',
      lastOrderAt: nowIso,
      createdAt: prevCust?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  try {
    await batch.commit();

    if (params.autoDeductStock !== false) {
      for (const entry of params.items.slice(0, 25)) {
        await adjustInventoryStock(
          {
            product: entry.product,
            movementType: 'order_deduction',
            quantityDelta: -Math.max(1, Math.round(entry.quantity)),
            reason: `Order ${orderId} created (${params.source})`,
            referenceId: orderId,
          },
          actor
        ).catch(() => {});
      }
    }

    await createSystemNotification({
      title: 'New Manual Order Created',
      message: `${orderId} for ${cleanName} (Rs. ${total.toLocaleString()}) recorded by ${actor.email}.`,
      category: 'order',
      severity: 'info',
      targetRole: 'all',
    });

    await writeAuditLog({
      actor,
      module: 'orders',
      action: 'create',
      entityType: 'orders',
      entityId: orderId,
      summary: `Created ${params.source} order ${orderId} for ${cleanName} totaling Rs. ${total.toLocaleString()}.`,
    });

    return {
      orderId,
      customerId: customerDocId,
      customerName: cleanName,
      customerEmail: cleanEmail || 'orderdesk@hioppa.lk',
      customerPhone: cleanPhone,
      district: cleanDistrict,
      city: cleanCity,
      addressLine: cleanAddress,
      subtotal,
      shippingFee,
      discount,
      total,
      paymentMethod: params.paymentMethod,
      paymentStatus,
      orderStatus: 'confirmed',
      itemCount,
      source: params.source,
      createdAt: nowIso,
      updatedAt: nowIso,
      items: orderItems,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function updateOrderStatusAndNotes(params: {
  order: OrderRecord;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  internalNotes?: string;
}, actor: ManagementActor): Promise<void> {
  const safeId = toSafeId(params.order.orderId, 'order');
  const orderRef = doc(db, 'orders', safeId);
  const cleanNotes = sanitizePlainText(params.internalNotes ?? params.order.internalNotes ?? '', 600);

  try {
    const batch = writeBatch(db);
    batch.update(orderRef, {
      orderStatus: params.orderStatus,
      paymentStatus: params.paymentStatus,
      internalNotes: cleanNotes,
      updatedAt: serverTimestamp(),
    });

    const txRef = doc(db, 'salesTransactions', `tx_${safeId}`);
    const txPaid =
      params.orderStatus === 'delivered'
        ? 'paid'
        : params.orderStatus === 'cancelled'
        ? 'refunded'
        : 'pending';

    batch.set(
      txRef,
      {
        id: `tx_${safeId}`,
        orderId: safeId,
        customerName: sanitizeSingleLine(params.order.customerName, 120),
        amountLkr: Math.max(0, Math.round(params.order.total)),
        paymentMethod: params.order.paymentMethod,
        paymentStatus: txPaid,
        transactionDate: (params.order.createdAt || new Date().toISOString()).slice(0, 10),
        recordedByEmail: actor.email,
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();

    // Auto-upsert customer summary if missing
    if (params.order.customerPhone || params.order.customerEmail) {
      const custId = toSafeId(
        params.order.customerPhone.replace(/\D/g, '') || params.order.customerEmail,
        'cust'
      );
      const custSnap = await getDoc(doc(db, 'customers', custId));
      if (!custSnap.exists()) {
        await setDoc(doc(db, 'customers', custId), {
          id: custId,
          name: sanitizeSingleLine(params.order.customerName, 120),
          email: sanitizeSingleLine(params.order.customerEmail, 160),
          phone: sanitizePhone(params.order.customerPhone),
          district: sanitizeSingleLine(params.order.district, 60),
          city: sanitizeSingleLine(params.order.city, 80),
          addressLine: sanitizeSingleLine(params.order.addressLine, 300),
          totalOrders: 1,
          totalSpentLkr: Math.max(0, Math.round(params.order.total)),
          loyaltyTier: params.order.total >= 75000 ? 'vip' : 'standard',
          lastOrderAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    await writeAuditLog({
      actor,
      module: 'orders',
      action: 'update',
      entityType: 'orders',
      entityId: safeId,
      summary: `Updated order ${safeId} status from "${params.order.orderStatus}" to "${params.orderStatus}" (payment: ${params.paymentStatus}).`,
      previousValues: `status=${params.order.orderStatus}, payment=${params.order.paymentStatus}`,
      updatedValues: `status=${params.orderStatus}, payment=${params.paymentStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${safeId}`);
  }
}

export async function saveSupplier(
  supplier: Omit<SupplierRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(supplier.id || supplier.companyName, 'sup');
  const cleanName = sanitizeSingleLine(supplier.companyName, 140);
  if (cleanName.length < 2) throw new Error('Supplier company name is required.');
  if (supplier.email && !isValidEmail(supplier.email)) {
    throw new Error('Please provide a valid supplier email address.');
  }

  const refDoc = doc(db, 'suppliers', safeId);
  try {
    const snap = await getDoc(refDoc);
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      companyName: cleanName,
      contactPerson: sanitizeSingleLine(supplier.contactPerson, 120),
      email: sanitizeSingleLine(supplier.email, 160),
      phone: sanitizePhone(supplier.phone),
      country: sanitizeSingleLine(supplier.country || 'South Korea', 80),
      categorySpecialty: sanitizeSingleLine(supplier.categorySpecialty || 'K-Beauty', 100),
      leadTimeDays: Math.max(1, Math.min(365, Math.round(Number(supplier.leadTimeDays) || 14))),
      paymentTerms: sanitizeSingleLine(supplier.paymentTerms || 'TT Wire / Net 15', 120),
      status: supplier.status === 'paused' ? 'paused' : 'active',
      notes: sanitizePlainText(supplier.notes || '', 400),
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await writeAuditLog({
      actor,
      module: 'suppliers',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'suppliers',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Added'} supplier ${cleanName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${safeId}`);
  }
}

export async function deleteSupplier(id: string, actor: ManagementActor): Promise<void> {
  const safeId = toSafeId(id, 'sup');
  try {
    await deleteDoc(doc(db, 'suppliers', safeId));
    await writeAuditLog({
      actor,
      module: 'suppliers',
      action: 'delete',
      entityType: 'suppliers',
      entityId: safeId,
      summary: `Deleted supplier ${safeId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `suppliers/${safeId}`);
  }
}

export async function savePurchaseOrder(
  po: Omit<PurchaseOrder, 'createdAt' | 'updatedAt' | 'createdByUid' | 'createdByEmail'>,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(po.id || po.poNumber, 'po');
  const refDoc = doc(db, 'purchaseOrders', safeId);
  try {
    const snap = await getDoc(refDoc);
    const items = (po.items || []).slice(0, 50).map((it) => {
      const qtyOrd = Math.max(1, Math.round(it.quantityOrdered));
      const qtyRec = Math.max(0, Math.min(qtyOrd, Math.round(it.quantityReceived || 0)));
      const unitCost = Math.max(0, Math.round(it.unitCostLkr));
      return {
        productId: sanitizeSingleLine(it.productId, 128),
        productName: sanitizeSingleLine(it.productName, 200),
        sku: sanitizeSingleLine(it.sku, 64),
        quantityOrdered: qtyOrd,
        quantityReceived: qtyRec,
        unitCostLkr: unitCost,
        lineTotalLkr: qtyOrd * unitCost,
      };
    });
    const subtotalLkr = items.reduce((sum, i) => sum + i.lineTotalLkr, 0);
    const shippingCostLkr = Math.max(0, Math.round(po.shippingCostLkr || 0));

    await setDoc(refDoc, stripUndefined({
      id: safeId,
      poNumber: sanitizeSingleLine(po.poNumber, 60),
      supplierId: sanitizeSingleLine(po.supplierId, 128),
      supplierName: sanitizeSingleLine(po.supplierName, 140),
      status: po.status,
      expectedArrivalDate: sanitizeSingleLine(po.expectedArrivalDate || '', 40),
      freightMethod: po.freightMethod,
      subtotalLkr,
      shippingCostLkr,
      totalLkr: subtotalLkr + shippingCostLkr,
      notes: sanitizePlainText(po.notes || '', 400),
      items,
      createdByUid: snap.exists() ? snap.data().createdByUid || actor.uid : actor.uid,
      createdByEmail: snap.exists() ? snap.data().createdByEmail || actor.email : actor.email,
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await writeAuditLog({
      actor,
      module: 'purchaseOrders',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'purchaseOrders',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Created'} Purchase Order ${po.poNumber} (Rs. ${(subtotalLkr + shippingCostLkr).toLocaleString()}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchaseOrders/${safeId}`);
  }
}

export async function receivePurchaseOrder(
  po: PurchaseOrder,
  actor: ManagementActor
): Promise<void> {
  if (po.status === 'received' || po.status === 'cancelled') {
    return;
  }

  const poRef = doc(db, 'purchaseOrders', po.id);
  let itemsToStock: PurchaseOrder['items'] = [];

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(poRef);
      if (!snap.exists()) {
        throw new Error('Purchase order record no longer exists.');
      }
      const livePo = snap.data() as PurchaseOrder;
      if (livePo.status === 'received' || livePo.status === 'cancelled') {
        throw new Error(`Purchase Order ${livePo.poNumber} has already been ${livePo.status}.`);
      }

      itemsToStock = (livePo.items || []).map((item) => ({
        ...item,
        remaining: Math.max(0, item.quantityOrdered - (item.quantityReceived || 0)),
      })).filter((it) => it.remaining > 0);

      const nextItems = (livePo.items || []).map((item) => ({
        ...item,
        quantityReceived: item.quantityOrdered,
      }));

      tx.update(poRef, {
        items: nextItems,
        status: 'received',
        updatedAt: serverTimestamp(),
      });
    });

    for (const item of itemsToStock) {
      const remaining = Math.max(0, item.quantityOrdered - (item.quantityReceived || 0));
      if (remaining > 0) {
        await adjustInventoryStock(
          {
            product: {
              id: item.productId,
              name: item.productName,
              sku: item.sku,
              priceLkr: Math.round(item.unitCostLkr * 1.4),
              stockQuantity: 0,
            } as Product,
            movementType: 'stock_in',
            quantityDelta: remaining,
            reason: `Received Purchase Order ${po.poNumber}`,
            unitCostLkr: item.unitCostLkr,
            referenceId: po.id,
          },
          actor
        );
      }
    }

    await writeAuditLog({
      actor,
      module: 'purchaseOrders',
      action: 'receive',
      entityType: 'purchaseOrders',
      entityId: po.id,
      summary: `Marked Purchase Order ${po.poNumber} as received and stocked inbound units into warehouse.`,
      previousValues: `status=${po.status}`,
      updatedValues: 'status=received',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

export async function saveCustomerRecord(
  cust: Omit<CustomerRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: ManagementActor
): Promise<void> {
  const cleanName = sanitizeSingleLine(cust.name, 120);
  if (cleanName.length < 2) throw new Error('Customer name is required.');
  const cleanPhone = sanitizePhone(cust.phone);
  if (!isValidPhone(cleanPhone)) throw new Error('Valid customer phone is required.');
  if (cust.email && !isValidEmail(cust.email)) throw new Error('Valid email is required.');

  const safeId = toSafeId(cust.id || cleanPhone.replace(/\D/g, ''), 'cust');
  const refDoc = doc(db, 'customers', safeId);
  try {
    const snap = await getDoc(refDoc);
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      name: cleanName,
      email: sanitizeSingleLine(cust.email, 160),
      phone: cleanPhone,
      district: sanitizeSingleLine(cust.district || 'Colombo', 60),
      city: sanitizeSingleLine(cust.city || 'Colombo', 80),
      addressLine: sanitizeSingleLine(cust.addressLine || '', 300),
      totalOrders: Math.max(0, Math.round(cust.totalOrders || 0)),
      totalSpentLkr: Math.max(0, Math.round(cust.totalSpentLkr || 0)),
      loyaltyTier: cust.loyaltyTier || 'standard',
      notes: sanitizePlainText(cust.notes || '', 400),
      lastOrderAt: cust.lastOrderAt || new Date().toISOString(),
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await writeAuditLog({
      actor,
      module: 'customers',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'customers',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Added'} customer record for ${cleanName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${safeId}`);
  }
}

export async function saveReturnRecord(
  ret: Omit<ReturnRecord, 'createdAt' | 'updatedAt'>,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(ret.id, 'ret');
  const refDoc = doc(db, 'returns', safeId);
  try {
    const snap = await getDoc(refDoc);
    const prevStatus = snap.exists() ? (snap.data().status as ReturnRecord['status']) : null;
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      orderId: sanitizeSingleLine(ret.orderId, 80),
      customerName: sanitizeSingleLine(ret.customerName, 120),
      customerPhone: sanitizePhone(ret.customerPhone),
      productId: sanitizeSingleLine(ret.productId, 128),
      productName: sanitizeSingleLine(ret.productName, 200),
      quantity: Math.max(1, Math.min(500, Math.round(ret.quantity || 1))),
      refundAmountLkr: Math.max(0, Math.round(ret.refundAmountLkr || 0)),
      reason: sanitizeSingleLine(ret.reason, 300),
      restockInventory: Boolean(ret.restockInventory),
      status: ret.status,
      resolutionNotes: sanitizePlainText(ret.resolutionNotes || '', 400),
      handledByEmail: actor.email,
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    const becomingApproved =
      (ret.status === 'approved' || ret.status === 'refunded') &&
      prevStatus !== 'approved' &&
      prevStatus !== 'refunded';

    if (becomingApproved && ret.restockInventory && ret.productId) {
      await adjustInventoryStock(
        {
          product: { id: ret.productId, name: ret.productName } as Product,
          movementType: 'return_restock',
          quantityDelta: Math.max(1, Math.round(ret.quantity)),
          reason: `Return ${safeId} restocked from order ${ret.orderId}`,
          referenceId: safeId,
        },
        actor
      ).catch(() => {});
    }

    await writeAuditLog({
      actor,
      module: 'returns',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'returns',
      entityId: safeId,
      summary: `Return ${safeId} for order ${ret.orderId} set to "${ret.status}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `returns/${safeId}`);
  }
}

export async function saveCouponRecord(
  coupon: Omit<CouponRecord, 'createdAt' | 'updatedAt'>,
  actor: ManagementActor
): Promise<void> {
  const cleanCode = coupon.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  if (cleanCode.length < 3) {
    throw new Error('Coupon code must be at least 3 alphanumeric characters.');
  }

  const refDoc = doc(db, 'coupons', cleanCode);
  try {
    const snap = await getDoc(refDoc);
    await setDoc(refDoc, stripUndefined({
      id: cleanCode,
      code: cleanCode,
      description: sanitizeSingleLine(coupon.description, 240),
      discountType: coupon.discountType === 'fixed' ? 'fixed' : 'percentage',
      discountValue:
        coupon.discountType === 'percentage'
          ? Math.max(1, Math.min(90, Math.round(coupon.discountValue || 10)))
          : Math.max(1, Math.min(500000, Math.round(coupon.discountValue || 100))),
      minOrderLkr: Math.max(0, Math.round(coupon.minOrderLkr || 0)),
      usageLimit: Math.max(1, Math.round(coupon.usageLimit || 100)),
      usedCount: Math.max(0, Math.round(coupon.usedCount || 0)),
      validFrom: sanitizeSingleLine(coupon.validFrom, 30),
      validUntil: sanitizeSingleLine(coupon.validUntil, 30),
      active: Boolean(coupon.active),
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await writeAuditLog({
      actor,
      module: 'coupons',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'coupons',
      entityId: cleanCode,
      summary: `${snap.exists() ? 'Updated' : 'Created'} coupon ${cleanCode} (${coupon.active ? 'active' : 'paused'}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coupons/${cleanCode}`);
  }
}

export async function deleteCouponRecord(code: string, actor: ManagementActor): Promise<void> {
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  try {
    await deleteDoc(doc(db, 'coupons', cleanCode));
    await writeAuditLog({
      actor,
      module: 'coupons',
      action: 'delete',
      entityType: 'coupons',
      entityId: cleanCode,
      summary: `Deleted coupon code ${cleanCode}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `coupons/${cleanCode}`);
  }
}

// Owner-only financial collections
export async function saveExpenseRecord(
  expense: Omit<ExpenseRecord, 'createdAt' | 'updatedAt' | 'recordedByUid' | 'recordedByEmail'>,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(expense.id, 'exp');
  const title = sanitizeSingleLine(expense.title, 160);
  if (title.length < 2) throw new Error('Expense title is required.');

  const refDoc = doc(db, 'expenses', safeId);
  try {
    const snap = await getDoc(refDoc);
    const prev = snap.exists() ? (snap.data() as ExpenseRecord) : null;
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      title,
      category: expense.category,
      amountLkr: Math.max(1, Math.round(expense.amountLkr || 0)),
      vendor: sanitizeSingleLine(expense.vendor, 120),
      expenseDate: sanitizeSingleLine(expense.expenseDate, 30),
      paymentMethod: expense.paymentMethod,
      notes: sanitizePlainText(expense.notes || '', 400),
      recordedByUid: actor.uid,
      recordedByEmail: actor.email,
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await writeAuditLog({
      actor,
      module: 'finance',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'expenses',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Recorded'} expense "${title}" (Rs. ${Math.round(expense.amountLkr).toLocaleString()}).`,
      previousValues: prev ? `amount=${prev.amountLkr}, category=${prev.category}` : undefined,
      updatedValues: `amount=${Math.round(expense.amountLkr)}, category=${expense.category}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${safeId}`);
  }
}

export async function deleteExpenseRecord(id: string, actor: ManagementActor): Promise<void> {
  const safeId = toSafeId(id, 'exp');
  try {
    await deleteDoc(doc(db, 'expenses', safeId));
    await writeAuditLog({
      actor,
      module: 'finance',
      action: 'delete',
      entityType: 'expenses',
      entityId: safeId,
      summary: `Deleted expense entry ${safeId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${safeId}`);
  }
}

export async function savePaymentRecord(
  payment: Omit<PaymentRecord, 'createdAt' | 'updatedAt' | 'verifiedByEmail'>,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(payment.id, 'pay');
  const refDoc = doc(db, 'payments', safeId);
  try {
    const snap = await getDoc(refDoc);
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      orderId: sanitizeSingleLine(payment.orderId || '', 80),
      customerName: sanitizeSingleLine(payment.customerName || '', 120),
      direction: payment.direction,
      method: payment.method,
      amountLkr: Math.max(1, Math.round(payment.amountLkr || 0)),
      status: payment.status,
      referenceNumber: sanitizeSingleLine(payment.referenceNumber, 100),
      notes: sanitizePlainText(payment.notes || '', 400),
      verifiedByEmail: actor.email,
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await writeAuditLog({
      actor,
      module: 'finance',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'payments',
      entityId: safeId,
      summary: `Recorded ${payment.direction} payment ${payment.referenceNumber} (Rs. ${Math.round(payment.amountLkr).toLocaleString()}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${safeId}`);
  }
}

function escapeCsvCell(raw: unknown): string {
  const text = String(raw ?? '').replace(/\r?\n/g, ' ');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, cr)
  const neutralized = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportToSafeCsv(
  filename: string,
  headers: string[],
  rows: unknown[][]
): void {
  if (typeof window === 'undefined') return;
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export type { AuditLogRecord };
