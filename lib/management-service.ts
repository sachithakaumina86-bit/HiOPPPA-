import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { logAdminActivity, normalizeDoc, stripUndefined, toExactDocId, toSafeId } from './cms-service';
import { COMPANY_INFO, SHIPPING_CONFIG } from './catalog';
import { inferExpenseCostScope } from './expense-validation';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  isValidEmail,
  isValidPhone,
  sanitizePhone,
  sanitizePlainText,
  sanitizeSingleLine,
  toSafeUserMessage,
} from './security';
import { resolveAuthorizedProductUnitPrice } from './pricing-utils';
import {
  AuditLogRecord,
  AvailabilityStatus,
  BusinessSettings,
  ContentChangeRequest,
  CouponRecord,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  NewsletterSubscriberRecord,
  NotificationRecord,
  OrderItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PricingType,
  Product,
  ProductPricingConfig,
  PurchaseOrder,
  ReturnRecord,
  SalesTransaction,
  SpecialQuotationPrice,
  StockMovement,
  SupplierRecord,
  WorkspaceRole,
} from './types';
import {
  applyVariantStockDeltas,
  getVariantDisplayLabel,
  hasVariationsEnabled,
  resolveProductVariant,
  sanitizeVariantAttributes,
  VariantStockDeltaInput,
} from './variations';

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
  standardShippingLkr: 0,
  outstationShippingLkr: 0,
  invoicePrefix: 'HI-INV-',
  defaultTaxRatePercent: 0,
  defaultPaymentTerms: 'Due on Receipt',
  defaultInvoiceNotes: 'Thank you for choosing HI OPPA authentic Korean imports.',
  defaultInvoiceTerms: 'All prices are in LKR. Please reference the invoice number on bank transfers.',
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

export function subscribeOwnAuditLogs(
  uid: string,
  callback: (items: AuditLogRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  if (!uid) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, 'auditLogs'),
    where('actorUid', '==', uid),
    where('actorRole', '==', 'director'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeDoc<AuditLogRecord>(d.data(), d.id))
        .filter((log) => log.module !== 'users')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(items);
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load activity history.'));
    }
  );
}

export function subscribeContentRequests(
  role: WorkspaceRole,
  uid: string,
  callback: (items: ContentChangeRequest[]) => void,
  onError?: (message: string) => void
): () => void {
  const q =
    role === 'owner'
      ? query(collection(db, 'contentRequests'), orderBy('createdAt', 'desc'), limit(120))
      : query(
          collection(db, 'contentRequests'),
          where('requestedByUid', '==', uid),
          limit(120)
        );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeDoc<ContentChangeRequest>(d.data(), d.id))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(items);
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load website coordination requests.'));
    }
  );
}

export async function submitContentChangeRequest(
  params: {
    requestType: ContentChangeRequest['requestType'];
    targetEntityId?: string;
    title: string;
    summary: string;
    proposedChanges: string;
  },
  actor: ManagementActor & { name?: string }
): Promise<void> {
  const cleanTitle = sanitizeSingleLine(params.title, 160);
  const cleanSummary = sanitizeSingleLine(params.summary, 400);
  const cleanChanges = sanitizePlainText(params.proposedChanges, 2000);
  if (cleanTitle.length < 3) throw new Error('Request title is required (min 3 characters).');
  if (cleanSummary.length < 5) throw new Error('Summary is required (min 5 characters).');
  if (cleanChanges.length < 5) throw new Error('Proposed changes detail is required.');

  const id = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const reqRef = doc(db, 'contentRequests', id);

  try {
    await setDoc(
      reqRef,
      stripUndefined({
        id,
        requestType: params.requestType,
        targetEntityId: params.targetEntityId ? sanitizeSingleLine(params.targetEntityId, 128) : undefined,
        title: cleanTitle,
        summary: cleanSummary,
        proposedChanges: cleanChanges,
        status: 'pending_owner_approval' as const,
        requestedByUid: actor.uid,
        requestedByEmail: sanitizeSingleLine(actor.email, 160),
        requestedByName: sanitizeSingleLine(actor.name || actor.email, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await createSystemNotification({
      title: 'Director Content Approval Request',
      message: `${actor.name || actor.email} submitted "${cleanTitle}" (${params.requestType.replace(/_/g, ' ')}) for Owner approval.`,
      category: 'system',
      severity: 'info',
      targetRole: 'owner',
      linkHref: '/owner/coordination',
    });

    await writeAuditLog({
      actor,
      module: 'coordination',
      action: 'create',
      entityType: 'contentRequests',
      entityId: id,
      summary: `Submitted website content coordination request "${cleanTitle}" for Owner review.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contentRequests/${id}`);
  }
}

export async function reviewContentChangeRequest(
  params: {
    request: ContentChangeRequest;
    decision: 'approved' | 'rejected';
    reviewNote: string;
  },
  actor: ManagementActor
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Only the business Owner can approve or reject website content requests.');
  }
  const safeId = toExactDocId(params.request.id);
  if (!safeId) {
    throw new Error('Content request ID is missing or invalid.');
  }
  const cleanNote = sanitizePlainText(params.reviewNote || '', 600);
  try {
    await updateDoc(doc(db, 'contentRequests', safeId), {
      status: params.decision,
      ownerReviewNote: cleanNote,
      reviewedByEmail: actor.email,
      updatedAt: serverTimestamp(),
    });

    await createSystemNotification({
      title: `Content Request ${params.decision === 'approved' ? 'Approved' : 'Rejected'}`,
      message: `Owner reviewed "${params.request.title}": ${params.decision}${cleanNote ? ` — ${cleanNote}` : ''}.`,
      category: 'system',
      severity: params.decision === 'approved' ? 'info' : 'warning',
      targetRole: 'director',
      linkHref: '/director/coordination',
    });

    await writeAuditLog({
      actor,
      module: 'coordination',
      action: params.decision,
      entityType: 'contentRequests',
      entityId: safeId,
      summary: `Owner ${params.decision} Director content request "${params.request.title}".`,
      previousValues: `status=${params.request.status}`,
      updatedValues: `status=${params.decision}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contentRequests/${safeId}`);
  }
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
  const safeId = toExactDocId(id);
  if (!safeId) return;
  try {
    await updateDoc(doc(db, 'notifications', safeId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${safeId}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  let count = 0;
  for (const id of ids.slice(0, 100)) {
    const safeId = toExactDocId(id);
    if (!safeId) continue;
    batch.update(doc(db, 'notifications', safeId), { read: true });
    count += 1;
  }
  if (count > 0) {
    await batch.commit();
  }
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
    standardShippingLkr: 0,
    outstationShippingLkr: 0,
    invoicePrefix:
      sanitizeSingleLine(settings.invoicePrefix || 'HI-INV-', 20)
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '') || 'HI-INV-',
    defaultTaxRatePercent: Math.max(
      0,
      Math.min(100, Math.round((Number(settings.defaultTaxRatePercent) || 0) * 100) / 100)
    ),
    defaultPaymentTerms: sanitizeSingleLine(settings.defaultPaymentTerms || 'Due on Receipt', 120),
    defaultInvoiceNotes: sanitizePlainText(settings.defaultInvoiceNotes || '', 600),
    defaultInvoiceTerms: sanitizePlainText(settings.defaultInvoiceTerms || '', 1000),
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
      summary: `Updated corporate business settings (low stock threshold: ${payload.lowStockThreshold}, weight-based delivery active).`,
      previousValues: prevData
        ? `threshold=${prevData.lowStockThreshold}, delivery=weight-based`
        : undefined,
      updatedValues: `threshold=${payload.lowStockThreshold}, delivery=weight-based`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/main');
  }
}

export async function syncInventoryFromProducts(
  products: Product[],
  actor: ManagementActor
): Promise<number> {
  try {
    const existingSnap = await getDocs(collection(db, 'inventory'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const missing = products.filter((p) => p.id && !existingIds.has(p.id));
    if (missing.length === 0) return 0;

    const batch = writeBatch(db);
    for (const p of missing.slice(0, 150)) {
      const qty = Math.max(0, Math.round(p.stockQuantity || 0));
      const reorderLevel = 10;
      const { invStatus } = computeStockStatus(qty, reorderLevel);
      batch.set(
        doc(db, 'inventory', p.id),
        stripUndefined({
          id: p.id,
          productId: p.id,
          sku: sanitizeSingleLine(p.sku || p.id.toUpperCase(), 64),
          productName: sanitizeSingleLine(p.name, 200),
          brand: sanitizeSingleLine(p.brand, 120),
          category: sanitizeSingleLine(p.mainCategoryLabel || p.mainCategory, 120),
          currentStock: qty,
          reservedStock: 0,
          reorderLevel,
          unitCostLkr: actor.role === 'owner' ? 0 : undefined,
          sellingPriceLkr: Math.max(0, Math.round(p.priceLkr || 0)),
          warehouseLocation: 'Matara Main Warehouse',
          batchCode: sanitizeSingleLine(p.lotCode || '', 80),
          status: invStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'inventory');
  }
}

export async function adjustInventoryStock(params: {
  inventoryItem?: InventoryItem;
  product?: Product;
  variantId?: string;
  variantLabel?: string;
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
  const targetId =
    toExactDocId(params.inventoryItem?.id || params.product?.id || '') ||
    toSafeId(params.inventoryItem?.sku || params.product?.sku || '', 'inv');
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

      previousStock = prodData && hasVariationsEnabled(prodData)
        ? prodData.stockQuantity
        : invData?.currentStock ?? prodData?.stockQuantity ?? previousStock;
      const reorderLevel = Math.max(
        0,
        Math.round(params.reorderLevel ?? invData?.reorderLevel ?? 10)
      );

      let nextFinalStock: number;
      let updatedVariants: Product['variants'] | undefined;
      let movementSku = invData?.sku || prodData?.sku || resolvedSku;
      let variantNote = '';

      if (prodData && hasVariationsEnabled(prodData)) {
        const matchedVariant = resolveProductVariant(
          prodData,
          { variantId: params.variantId, variantLabel: params.variantLabel },
          { activeOnly: false }
        );
        if (!matchedVariant) {
          throw new Error(
            `Select a specific variation of "${prodData.name}" before adjusting inventory stock.`
          );
        }
        const varOutcome = applyVariantStockDeltas({
          product: prodData,
          deltas: [
            {
              variantId: matchedVariant.id,
              variantLabel: matchedVariant.label,
              sku: matchedVariant.sku,
              quantityDelta: delta,
            },
          ],
          allowNegativePreorder: params.movementType !== 'stock_out',
        });
        nextFinalStock = varOutcome.stockQuantity;
        updatedVariants = varOutcome.variants;
        movementSku = matchedVariant.sku || movementSku;
        variantNote = ` [Variation: ${matchedVariant.label}]`;
      } else {
        if (params.movementType === 'stock_out' && previousStock + delta < 0) {
          throw new Error(`Stock cannot go negative (available: ${previousStock} units).`);
        }
        nextFinalStock = Math.max(0, previousStock + delta);
      }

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
        unitCostLkr:
          actor.role === 'owner'
            ? Math.max(0, Math.round(params.unitCostLkr ?? invData?.unitCostLkr ?? 0))
            : typeof invData?.unitCostLkr === 'number'
            ? Math.max(0, Math.round(invData.unitCostLkr))
            : undefined,
        variantCosts: invData?.variantCosts,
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
        const prodUpdate: Record<string, unknown> = {
          stockQuantity: nextFinalStock,
          availabilityStatus: prodStatus,
          updatedAt: serverTimestamp(),
        };
        if (updatedVariants) {
          prodUpdate.variants = updatedVariants;
        }
        tx.update(prodRef, prodUpdate);
      }

      tx.set(movRef, {
        id: movId,
        productId: prodId,
        productName: sanitizeSingleLine(resolvedName, 200),
        sku: sanitizeSingleLine(movementSku, 64),
        movementType: params.movementType,
        quantityDelta: delta,
        previousStock,
        newStock: nextFinalStock,
        reason: sanitizeSingleLine(`${reason}${variantNote}`, 280),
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
  const safeId = toExactDocId(item.id || item.productId) || toSafeId(item.sku, 'inv');
  const refDoc = doc(db, 'inventory', safeId);
  const reorder = Math.max(0, Math.round(item.reorderLevel));
  const { invStatus } = computeStockStatus(Math.max(0, Math.round(item.currentStock)), reorder);
  try {
    const snap = await getDoc(refDoc);
    const existingRawCost = snap.exists() ? snap.data()?.unitCostLkr : undefined;
    const hasExistingNumericCost = typeof existingRawCost === 'number';
    const existingCost = hasExistingNumericCost ? Math.max(0, Math.round(existingRawCost)) : 0;
    const resolvedUnitCost =
      actor.role === 'owner'
        ? Math.max(0, Math.round(item.unitCostLkr || 0))
        : hasExistingNumericCost
        ? existingCost
        : undefined;

    const existingVariantCosts =
      snap.exists() && snap.data()?.variantCosts && typeof snap.data()?.variantCosts === 'object'
        ? (snap.data()?.variantCosts as Record<string, number>)
        : undefined;

    await setDoc(
      refDoc,
      stripUndefined({
        id: safeId,
        productId: item.productId || safeId,
        sku: sanitizeSingleLine(item.sku, 64),
        productName: sanitizeSingleLine(item.productName, 200),
        currentStock: Math.max(0, Math.round(item.currentStock)),
        reorderLevel: reorder,
        unitCostLkr: resolvedUnitCost,
        variantCosts: existingVariantCosts,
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
      summary:
        actor.role === 'owner'
          ? `Updated inventory cost/threshold for ${item.productName} (cost: Rs. ${(resolvedUnitCost ?? 0).toLocaleString()}, reorder: ${reorder}).`
          : `Updated warehouse threshold/batch for ${item.productName} (reorder: ${reorder}, warehouse: ${sanitizeSingleLine(item.warehouseLocation, 80)}).`,
      updatedValues:
        actor.role === 'owner'
          ? `unitCost=${resolvedUnitCost ?? 0}, reorder=${reorder}`
          : `reorder=${reorder}, batch=${sanitizeSingleLine(item.batchCode || '', 80)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory/${safeId}`);
  }
}

export async function getProductVariantCosts(
  productId: string
): Promise<Record<string, number>> {
  const safeId = toExactDocId(productId);
  if (!safeId) return {};
  try {
    const snap = await getDoc(doc(db, 'inventory', safeId));
    if (!snap.exists()) return {};
    const data = snap.data() as Partial<InventoryItem> | undefined;
    if (!data?.variantCosts || typeof data.variantCosts !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(data.variantCosts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        out[k] = Math.round(n);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveProductVariantCosts(
  product: Pick<
    Product,
    'id' | 'sku' | 'name' | 'brand' | 'mainCategoryLabel' | 'mainCategory' | 'priceLkr' | 'stockQuantity' | 'lotCode'
  >,
  variantCosts: Record<string, number>,
  actor: ManagementActor
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Only the Owner can update internal product cost prices.');
  }
  const safeId = toExactDocId(product.id) || toSafeId(product.sku, 'inv');
  const refDoc = doc(db, 'inventory', safeId);

  const sanitizedCosts: Record<string, number> = {};
  for (const [varId, rawCost] of Object.entries(variantCosts || {})) {
    const cleanId = String(varId || '').trim();
    const num = Number(rawCost);
    if (cleanId && Number.isFinite(num) && num >= 0) {
      sanitizedCosts[cleanId] = Math.round(num);
    }
  }

  try {
    const snap = await getDoc(refDoc);
    const existing = snap.exists() ? (snap.data() as Partial<InventoryItem>) : null;
    const reorderLevel = Math.max(0, Math.round(existing?.reorderLevel ?? 10));
    const currentStock = Math.max(0, Math.round(product.stockQuantity ?? existing?.currentStock ?? 0));
    const { invStatus } = computeStockStatus(currentStock, reorderLevel);

    await setDoc(
      refDoc,
      stripUndefined({
        id: safeId,
        productId: product.id || safeId,
        sku: sanitizeSingleLine(product.sku || safeId.toUpperCase(), 64),
        productName: sanitizeSingleLine(product.name || 'Product', 200),
        brand: sanitizeSingleLine(product.brand || existing?.brand || '', 120),
        category: sanitizeSingleLine(
          product.mainCategoryLabel || product.mainCategory || existing?.category || '',
          120
        ),
        currentStock,
        reservedStock: existing?.reservedStock ?? 0,
        reorderLevel,
        unitCostLkr: typeof existing?.unitCostLkr === 'number' ? existing.unitCostLkr : 0,
        variantCosts: sanitizedCosts,
        sellingPriceLkr: Math.max(0, Math.round(product.priceLkr || existing?.sellingPriceLkr || 0)),
        warehouseLocation: existing?.warehouseLocation || 'Matara Main Warehouse',
        batchCode: sanitizeSingleLine(product.lotCode || existing?.batchCode || '', 80),
        status: invStatus,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory/${safeId}`);
  }
}

function isActiveStockOrderStatus(status: OrderStatus): boolean {
  return (
    status === 'confirmed' ||
    status === 'processing' ||
    status === 'ready_for_dispatch' ||
    status === 'shipped' ||
    status === 'delivered'
  );
}

export async function createManualOrder(params: {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerClassification?: 'retail' | 'wholesale';
  district: string;
  city: string;
  addressLine: string;
  postalCode?: string;
  deliveryNotes?: string;
  paymentMethod: PaymentMethod;
  source: 'manual' | 'whatsapp';
  items: {
    product: Product;
    variantId?: string;
    variantLabel?: string;
    sku?: string;
    quantity: number;
    pricingType?: import('./types').PricingRequestMode;
    specialQuotationId?: string;
    customNegotiatedUnitPriceLkr?: number;
  }[];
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

  // Preload authorized pricing records for any non-retail order lines
  const pricingCache = new Map<string, ProductPricingConfig | null>();
  const specialQuoteCache = new Map<string, SpecialQuotationPrice | null>();
  for (const entry of params.items.slice(0, 50)) {
    const pType = entry.pricingType || 'retail';
    if (pType !== 'retail') {
      const pid = toExactDocId(entry.product.id) || toSafeId(entry.product.id, 'prod');
      if (!pricingCache.has(pid)) {
        const snap = await getDoc(doc(db, 'productPricing', pid));
        pricingCache.set(pid, snap.exists() ? (snap.data() as ProductPricingConfig) : null);
      }
    }
    if (pType === 'special_quotation' && entry.specialQuotationId) {
      const qid = toExactDocId(entry.specialQuotationId) || toSafeId(entry.specialQuotationId, 'sq');
      if (!specialQuoteCache.has(qid)) {
        const snap = await getDoc(doc(db, 'specialQuotations', qid));
        specialQuoteCache.set(qid, snap.exists() ? (snap.data() as SpecialQuotationPrice) : null);
      }
    }
  }

  let subtotal = 0;
  let itemCount = 0;
  const orderItems: OrderItem[] = params.items.slice(0, 50).map((entry, idx) => {
    const qty = Math.max(1, Math.min(10000, Math.round(entry.quantity || 1)));
    const pType = entry.pricingType || 'retail';
    const pid = toExactDocId(entry.product.id) || toSafeId(entry.product.id, 'prod');
    const quoteObj = entry.specialQuotationId
      ? specialQuoteCache.get(
          toExactDocId(entry.specialQuotationId) || toSafeId(entry.specialQuotationId, 'sq')
        ) || undefined
      : undefined;

    const variationsOn = hasVariationsEnabled(entry.product);
    const matchedVariant = variationsOn
      ? resolveProductVariant(
          entry.product,
          {
            variantId: entry.variantId,
            variantLabel: entry.variantLabel,
            sku: entry.sku,
          },
          { activeOnly: true }
        )
      : resolveProductVariant(
          entry.product,
          {
            variantId: entry.variantId,
            variantLabel: entry.variantLabel,
            sku: entry.sku,
          },
          { activeOnly: false }
        );

    const resolved = resolveAuthorizedProductUnitPrice({
      product: entry.product,
      productPricing: pricingCache.get(pid) || null,
      specialQuotations: quoteObj ? [quoteObj] : [],
      requestedPricingType: pType,
      quantity: qty,
      variantId: matchedVariant?.id || entry.variantId,
      variantLabel: matchedVariant?.label || entry.variantLabel,
      sku: matchedVariant?.sku || entry.sku,
      specialQuotationId: entry.specialQuotationId,
      customNegotiatedUnitPriceLkr: entry.customNegotiatedUnitPriceLkr,
      customerId: customerDocId,
      customerEmail: cleanEmail,
      customerPhone: cleanPhone,
      customerClassification: params.customerClassification || 'retail',
      allowNonRetailPrices: true,
    });

    if (!resolved.ok) {
      throw new Error(resolved.error);
    }

    const lineVariantAttrs = matchedVariant
      ? sanitizeVariantAttributes(matchedVariant.attributes)
      : [];

    subtotal += resolved.lineTotalLkr;
    itemCount += qty;
    return stripUndefined({
      id: `${orderId}_item_${idx + 1}`,
      orderId,
      customerId: customerDocId,
      productId: entry.product.id,
      sku: sanitizeSingleLine(
        resolved.sku || matchedVariant?.sku || entry.sku || entry.product.sku || '',
        64
      ),
      productName: sanitizeSingleLine(entry.product.name, 200),
      variantId: matchedVariant?.id || resolved.variantId,
      variantLabel: sanitizeSingleLine(
        matchedVariant
          ? getVariantDisplayLabel(matchedVariant)
          : resolved.variantLabel || entry.variantLabel || entry.product.packSummary || 'Standard',
        120
      ),
      variantAttributes: lineVariantAttrs.length > 0 ? lineVariantAttrs : undefined,
      unitPrice: resolved.unitPriceLkr,
      quantity: qty,
      lineTotal: resolved.lineTotalLkr,
      pricingType: resolved.pricingType,
      pricingTierLabel: sanitizeSingleLine(resolved.tierLabel, 120),
      specialQuotationId: resolved.specialQuotationId,
      eligibilityRef: resolved.eligibilityRef
        ? sanitizeSingleLine(resolved.eligibilityRef, 120)
        : undefined,
      eligibilityReason: resolved.eligibilityReason
        ? sanitizeSingleLine(resolved.eligibilityReason, 200)
        : undefined,
      customNegotiatedPrice: resolved.customNegotiatedPrice ? true : undefined,
      listUnitPriceLkr: resolved.listUnitPriceLkr,
      discountAppliedLkr: resolved.discountAppliedLkr,
    });
  });

  const shippingFee = Math.max(
    0,
    Math.round(params.shippingFeeLkr ?? SHIPPING_CONFIG.standardDeliveryFeeLkr)
  );
  const discount = Math.max(0, Math.min(subtotal, Math.round(params.discountLkr || 0)));
  const total = Math.max(0, subtotal + shippingFee - discount);
  const paymentStatus: PaymentStatus =
    params.paymentMethod === 'cod' ? 'cash_on_delivery' : 'awaiting_transfer';
  const shouldDeduct = params.autoDeductStock !== false;
  const cleanCoupon = params.couponCode
    ? sanitizeSingleLine(params.couponCode, 32).toUpperCase()
    : undefined;
  const nowIso = new Date().toISOString();
  const txId = `tx_${orderId}`;

  // Aggregate per-variation stock deltas per product for atomic stock deduction
  const aggregatedProducts = new Map<
    string,
    { product: Product; totalQty: number; deltas: VariantStockDeltaInput[] }
  >();
  if (shouldDeduct) {
    for (const orderItem of orderItems) {
      const srcEntry = params.items.find((it) => it.product.id === orderItem.productId);
      const pid = toExactDocId(orderItem.productId) || toSafeId(orderItem.productId, 'prod');
      const qty = Math.max(1, Math.min(10000, Math.round(orderItem.quantity || 1)));
      const deltaEntry: VariantStockDeltaInput = {
        variantId: orderItem.variantId,
        variantLabel: orderItem.variantLabel,
        sku: orderItem.sku,
        quantityDelta: -qty,
      };
      const existing = aggregatedProducts.get(pid);
      if (existing) {
        existing.totalQty += qty;
        existing.deltas.push(deltaEntry);
      } else if (srcEntry) {
        aggregatedProducts.set(pid, {
          product: srcEntry.product,
          totalQty: qty,
          deltas: [deltaEntry],
        });
      }
    }
  }

  const triggeredAlerts: Array<{
    name: string;
    sku: string;
    finalStock: number;
    status: 'low_stock' | 'out_of_stock';
  }> = [];

  try {
    await runTransaction(db, async (tx) => {
      const custRef = doc(db, 'customers', customerDocId);
      const existingCustomerSnap = await tx.get(custRef);

      const stockSnapshots: Array<{
        pid: string;
        qtyToDeduct: number;
        deltas: VariantStockDeltaInput[];
        fallbackProd: Product;
        invRef: ReturnType<typeof doc>;
        prodRef: ReturnType<typeof doc>;
        invSnap: Awaited<ReturnType<typeof tx.get>>;
        prodSnap: Awaited<ReturnType<typeof tx.get>>;
      }> = [];

      if (shouldDeduct) {
        for (const [pid, { product, totalQty, deltas }] of aggregatedProducts.entries()) {
          const invRef = doc(db, 'inventory', pid);
          const prodRef = doc(db, 'products', pid);
          const [invSnap, prodSnap] = await Promise.all([tx.get(invRef), tx.get(prodRef)]);
          stockSnapshots.push({
            pid,
            qtyToDeduct: totalQty,
            deltas,
            fallbackProd: product,
            invRef,
            prodRef,
            invSnap,
            prodSnap,
          });
        }
      }

      // Compute & validate all stock updates before issuing any writes
      const pendingStockWrites: Array<() => void> = [];
      for (const entry of stockSnapshots) {
        const invData = entry.invSnap.exists() ? (entry.invSnap.data() as InventoryItem) : null;
        const prodData = entry.prodSnap.exists() ? (entry.prodSnap.data() as Product) : null;
        const baseProduct: Product = prodData || {
          ...entry.fallbackProd,
          stockQuantity: invData?.currentStock ?? entry.fallbackProd.stockQuantity ?? 0,
        };
        const prevStock = hasVariationsEnabled(baseProduct)
          ? baseProduct.stockQuantity
          : invData?.currentStock ?? baseProduct.stockQuantity ?? 0;

        const varOutcome = applyVariantStockDeltas({
          product: hasVariationsEnabled(baseProduct)
            ? baseProduct
            : { ...baseProduct, stockQuantity: prevStock },
          deltas: entry.deltas,
          allowNegativePreorder: prodData?.availabilityStatus === 'preorder',
        });

        const clampedStock = varOutcome.stockQuantity;
        const reorderLevel = Math.max(0, Math.round(invData?.reorderLevel ?? 10));
        const { invStatus, prodStatus } = computeStockStatus(clampedStock, reorderLevel);
        const resolvedName = invData?.productName || prodData?.name || entry.fallbackProd.name;
        const resolvedSku = invData?.sku || prodData?.sku || entry.pid.toUpperCase();
        const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (invStatus === 'low_stock' || invStatus === 'out_of_stock') {
          triggeredAlerts.push({
            name: resolvedName,
            sku: resolvedSku,
            finalStock: clampedStock,
            status: invStatus,
          });
        }

        pendingStockWrites.push(() => {
          if (entry.invSnap.exists() || actor.role === 'owner') {
            tx.set(
              entry.invRef,
              stripUndefined({
                id: entry.pid,
                productId: entry.pid,
                sku: sanitizeSingleLine(resolvedSku, 64),
                productName: sanitizeSingleLine(resolvedName, 200),
                brand: sanitizeSingleLine(invData?.brand || prodData?.brand || entry.fallbackProd.brand || '', 120),
                category: sanitizeSingleLine(
                  invData?.category || prodData?.mainCategoryLabel || entry.fallbackProd.mainCategoryLabel || '',
                  120
                ),
                currentStock: clampedStock,
                reservedStock: invData?.reservedStock ?? 0,
                reorderLevel,
                unitCostLkr:
                  typeof invData?.unitCostLkr === 'number'
                    ? Math.max(0, Math.round(invData.unitCostLkr))
                    : actor.role === 'owner'
                    ? 0
                    : undefined,
                variantCosts: invData?.variantCosts,
                sellingPriceLkr: Math.max(
                  0,
                  Math.round(prodData?.priceLkr ?? invData?.sellingPriceLkr ?? entry.fallbackProd.priceLkr ?? 0)
                ),
                warehouseLocation:
                  sanitizeSingleLine(invData?.warehouseLocation || 'Matara Main Warehouse', 120) ||
                  'Matara Main Warehouse',
                batchCode: sanitizeSingleLine(invData?.batchCode ?? prodData?.lotCode ?? '', 80),
                expiryDate: sanitizeSingleLine(invData?.expiryDate ?? '', 40),
                supplierId: invData?.supplierId || '',
                supplierName: invData?.supplierName || '',
                status: invStatus,
                createdAt: entry.invSnap.exists() && invData?.createdAt ? invData.createdAt : serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              { merge: false }
            );
          }

          if (entry.prodSnap.exists()) {
            const prodUpdate: Record<string, unknown> = {
              stockQuantity: clampedStock,
              availabilityStatus: prodStatus,
              updatedAt: serverTimestamp(),
            };
            if (varOutcome.variants.length > 0 && varOutcome.touchedVariantIds.length > 0) {
              prodUpdate.variants = varOutcome.variants;
            }
            tx.update(entry.prodRef, prodUpdate);
          }

          const skuSummary =
            entry.deltas
              .map((d) => d.sku || d.variantLabel)
              .filter(Boolean)
              .join(', ') || resolvedSku;

          tx.set(doc(db, 'stockMovements', movId), {
            id: movId,
            productId: entry.pid,
            productName: sanitizeSingleLine(resolvedName, 200),
            sku: sanitizeSingleLine(skuSummary, 64),
            movementType: 'order_deduction',
            quantityDelta: -entry.qtyToDeduct,
            previousStock: prevStock,
            newStock: clampedStock,
            reason: `Order ${orderId} created (${params.source})`,
            referenceId: orderId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            createdAt: serverTimestamp(),
          });
        });
      }

      const prevCust = existingCustomerSnap.exists()
        ? (existingCustomerSnap.data() as CustomerRecord)
        : null;
      const nextTotalOrders = (prevCust?.totalOrders || 0) + 1;
      const nextTotalSpent = (prevCust?.totalSpentLkr || 0) + total;

      tx.set(
        doc(db, 'orders', orderId),
        stripUndefined({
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
          stockDeducted: shouldDeduct,
          itemCount,
          couponCode: cleanCoupon,
          source: params.source,
          assignedToUid: actor.uid,
          assignedToName: actor.email,
          items: orderItems,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'salesTransactions', txId), {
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

      tx.set(
        custRef,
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
          customerClassification: params.customerClassification ?? prevCust?.customerClassification,
          loyaltyTier: nextTotalSpent >= 75000 ? 'vip' : nextTotalSpent >= 25000 ? 'silver' : 'standard',
          lastOrderAt: nowIso,
          createdAt: prevCust?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      for (const writeStock of pendingStockWrites) {
        writeStock();
      }
    });

    for (const alert of triggeredAlerts) {
      await createSystemNotification({
        title: alert.status === 'out_of_stock' ? 'Out of Stock Alert' : 'Low Stock Alert',
        message: `${alert.name} (${alert.sku}) is now ${alert.status.replace('_', ' ')} (${alert.finalStock} units remaining).`,
        category: 'stock',
        severity: alert.status === 'out_of_stock' ? 'critical' : 'warning',
        targetRole: 'all',
      });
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
      stockDeducted: shouldDeduct,
      itemCount,
      couponCode: cleanCoupon,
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
  shippingFee?: number;
  internalNotes?: string;
}, actor: ManagementActor): Promise<void> {
  const safeId = toExactDocId(params.order.id || params.order.orderId);
  if (!safeId) {
    throw new Error('Order ID is missing or invalid.');
  }
  const orderRef = doc(db, 'orders', safeId);
  const txRef = doc(db, 'salesTransactions', `tx_${safeId}`);
  const cleanNotes = sanitizePlainText(params.internalNotes ?? params.order.internalNotes ?? '', 600);

  const triggeredAlerts: Array<{
    name: string;
    sku: string;
    finalStock: number;
    status: 'low_stock' | 'out_of_stock';
  }> = [];
  let couponCodeToIncrement = '';
  let previousStatusLog: OrderStatus = params.order.orderStatus;
  let canonicalOrderId = toExactDocId(params.order.orderId) || safeId;
  let updatedTotalForAudit = params.order.total;
  let updatedShippingForAudit = params.order.shippingFee;

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error(`Order ${safeId} could not be found.`);
      }
      const liveOrder = orderSnap.data() as OrderRecord;
      canonicalOrderId = toExactDocId(liveOrder.orderId) || safeId;
      previousStatusLog = liveOrder.orderStatus;

      const wasDeducted =
        typeof liveOrder.stockDeducted === 'boolean'
          ? liveOrder.stockDeducted
          : liveOrder.orderStatus !== 'pending' && liveOrder.orderStatus !== 'cancelled';

      const becomingActive = !wasDeducted && isActiveStockOrderStatus(params.orderStatus);
      const becomingCancelledWithStock = wasDeducted && params.orderStatus === 'cancelled';
      const stockDeltaDirection = becomingActive ? -1 : becomingCancelledWithStock ? 1 : 0;
      const nextStockDeducted = becomingActive
        ? true
        : becomingCancelledWithStock
        ? false
        : wasDeducted;

      const txSnap = await tx.get(txRef);

      const hasCustInfo = Boolean(liveOrder.customerPhone || liveOrder.customerEmail);
      const custId = hasCustInfo
        ? toSafeId(
            (liveOrder.customerPhone || '').replace(/\D/g, '') || liveOrder.customerEmail || '',
            'cust'
          )
        : '';
      const custRef = custId ? doc(db, 'customers', custId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      // Aggregate per-variation stock deltas if a stock transition is required
      const aggregatedItems = new Map<
        string,
        { name: string; totalQty: number; deltas: VariantStockDeltaInput[] }
      >();
      if (stockDeltaDirection !== 0 && Array.isArray(liveOrder.items)) {
        for (const item of liveOrder.items.slice(0, 50)) {
          if (!item.productId) continue;
          const pid = toExactDocId(item.productId) || toSafeId(item.productId, 'prod');
          const qty = Math.max(1, Math.round(item.quantity || 1));
          const deltaEntry: VariantStockDeltaInput = {
            variantId: item.variantId,
            variantLabel: item.variantLabel,
            sku: item.sku,
            quantityDelta: stockDeltaDirection * qty,
          };
          const prev = aggregatedItems.get(pid);
          if (prev) {
            prev.totalQty += qty;
            prev.deltas.push(deltaEntry);
          } else {
            aggregatedItems.set(pid, {
              name: item.productName || pid,
              totalQty: qty,
              deltas: [deltaEntry],
            });
          }
        }
      }

      const itemSnaps: Array<{
        pid: string;
        qty: number;
        deltas: VariantStockDeltaInput[];
        fallbackName: string;
        invRef: ReturnType<typeof doc>;
        prodRef: ReturnType<typeof doc>;
        invSnap: Awaited<ReturnType<typeof tx.get>>;
        prodSnap: Awaited<ReturnType<typeof tx.get>>;
      }> = [];

      if (stockDeltaDirection !== 0) {
        for (const [pid, meta] of aggregatedItems.entries()) {
          const invRef = doc(db, 'inventory', pid);
          const prodRef = doc(db, 'products', pid);
          const [invSnap, prodSnap] = await Promise.all([tx.get(invRef), tx.get(prodRef)]);
          itemSnaps.push({
            pid,
            qty: meta.totalQty,
            deltas: meta.deltas,
            fallbackName: meta.name,
            invRef,
            prodRef,
            invSnap,
            prodSnap,
          });
        }
      }

      const pendingStockWrites: Array<() => void> = [];
      for (const entry of itemSnaps) {
        const invData = entry.invSnap.exists() ? (entry.invSnap.data() as InventoryItem) : null;
        const prodData = entry.prodSnap.exists() ? (entry.prodSnap.data() as Product) : null;
        const fallbackProd: Product = prodData || ({
          id: entry.pid,
          slug: entry.pid,
          sku: entry.pid.toUpperCase(),
          name: entry.fallbackName,
          brand: '',
          brandSlug: '',
          mainCategory: 'k-beauty',
          mainCategoryLabel: 'K-Beauty',
          subcategory: '',
          shortDescription: '',
          description: '',
          benefits: [],
          usageSteps: [],
          keyIngredients: [],
          priceLkr: invData?.sellingPriceLkr ?? 0,
          originTag: 'Korea',
          stockQuantity: invData?.currentStock ?? 0,
          availabilityStatus: 'in_stock',
          rating: 5,
          reviewCount: 0,
          isSampleData: false,
          lotCode: '',
          packSummary: '',
          variants: [],
          sampleReviews: [],
        } as Product);

        const prevStock =
          prodData && hasVariationsEnabled(prodData)
            ? prodData.stockQuantity
            : invData?.currentStock ?? prodData?.stockQuantity ?? 0;

        const varOutcome = applyVariantStockDeltas({
          product:
            prodData && hasVariationsEnabled(prodData)
              ? prodData
              : { ...fallbackProd, stockQuantity: prevStock },
          deltas: entry.deltas,
          allowNegativePreorder:
            stockDeltaDirection > 0 || prodData?.availabilityStatus === 'preorder',
        });

        const delta = stockDeltaDirection * entry.qty;
        const clampedStock = varOutcome.stockQuantity;
        const reorderLevel = Math.max(0, Math.round(invData?.reorderLevel ?? 10));
        const { invStatus, prodStatus } = computeStockStatus(clampedStock, reorderLevel);
        const resolvedName = invData?.productName || prodData?.name || entry.fallbackName;
        const resolvedSku = invData?.sku || prodData?.sku || entry.pid.toUpperCase();
        const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (stockDeltaDirection < 0 && (invStatus === 'low_stock' || invStatus === 'out_of_stock')) {
          triggeredAlerts.push({
            name: resolvedName,
            sku: resolvedSku,
            finalStock: clampedStock,
            status: invStatus,
          });
        }

        pendingStockWrites.push(() => {
          if (entry.invSnap.exists()) {
            tx.update(entry.invRef, {
              currentStock: clampedStock,
              status: invStatus,
              updatedAt: serverTimestamp(),
            });
          } else if (actor.role === 'owner' && prodData) {
            tx.set(
              entry.invRef,
              stripUndefined({
                id: entry.pid,
                productId: entry.pid,
                sku: sanitizeSingleLine(resolvedSku, 64),
                productName: sanitizeSingleLine(resolvedName, 200),
                brand: sanitizeSingleLine(prodData.brand || '', 120),
                category: sanitizeSingleLine(prodData.mainCategoryLabel || prodData.mainCategory || '', 120),
                currentStock: clampedStock,
                reservedStock: 0,
                reorderLevel,
                unitCostLkr: 0,
                sellingPriceLkr: Math.max(0, Math.round(prodData.priceLkr || 0)),
                warehouseLocation: 'Matara Main Warehouse',
                batchCode: sanitizeSingleLine(prodData.lotCode || '', 80),
                status: invStatus,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
          }

          if (entry.prodSnap.exists()) {
            const prodUpdate: Record<string, unknown> = {
              stockQuantity: clampedStock,
              availabilityStatus: prodStatus,
              updatedAt: serverTimestamp(),
            };
            if (varOutcome.variants.length > 0 && varOutcome.touchedVariantIds.length > 0) {
              prodUpdate.variants = varOutcome.variants;
            }
            tx.update(entry.prodRef, prodUpdate);
          }

          const skuSummary =
            entry.deltas
              .map((d) => d.sku || d.variantLabel)
              .filter(Boolean)
              .join(', ') || resolvedSku;

          tx.set(doc(db, 'stockMovements', movId), {
            id: movId,
            productId: entry.pid,
            productName: sanitizeSingleLine(resolvedName, 200),
            sku: sanitizeSingleLine(skuSummary, 64),
            movementType: stockDeltaDirection < 0 ? 'order_deduction' : 'return_restock',
            quantityDelta: delta,
            previousStock: prevStock,
            newStock: clampedStock,
            reason:
              stockDeltaDirection < 0
                ? `Order ${safeId} confirmed/fulfilled (${params.orderStatus})`
                : `Order ${safeId} cancelled — stock restored`,
            referenceId: safeId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            createdAt: serverTimestamp(),
          });
        });
      }

      if (becomingActive && liveOrder.couponCode) {
        couponCodeToIncrement = liveOrder.couponCode.trim().toUpperCase();
      }

      const nextShippingFee =
        typeof params.shippingFee === 'number' && Number.isFinite(params.shippingFee)
          ? Math.max(0, Math.min(250000, Math.round(params.shippingFee)))
          : Math.max(0, Math.round(liveOrder.shippingFee || 0));
      const nextTotal = Math.max(
        0,
        Math.round((liveOrder.subtotal || 0) + nextShippingFee - (liveOrder.discount || 0))
      );
      updatedShippingForAudit = nextShippingFee;
      updatedTotalForAudit = nextTotal;

      tx.update(orderRef, {
        orderStatus: params.orderStatus,
        paymentStatus: params.paymentStatus,
        shippingFee: nextShippingFee,
        total: nextTotal,
        internalNotes: cleanNotes,
        stockDeducted: nextStockDeducted,
        updatedAt: serverTimestamp(),
      });

      const txPaid =
        params.orderStatus === 'delivered'
          ? 'paid'
          : params.orderStatus === 'cancelled'
          ? 'refunded'
          : 'pending';

      const createdAtVal =
        txSnap.exists() && txSnap.data()?.createdAt ? txSnap.data().createdAt : serverTimestamp();

      const rawTxDate =
        typeof params.order.createdAt === 'string' ? params.order.createdAt.trim().slice(0, 10) : '';
      const safeTxDate = /^\d{4}-\d{2}-\d{2}$/.test(rawTxDate)
        ? rawTxDate
        : new Date().toISOString().slice(0, 10);

      tx.set(
        txRef,
        {
          id: `tx_${safeId}`,
          orderId: canonicalOrderId,
          customerName: sanitizeSingleLine(liveOrder.customerName, 120),
          amountLkr: Math.max(0, Math.round(nextTotal)),
          paymentMethod: liveOrder.paymentMethod,
          paymentStatus: txPaid,
          transactionDate: safeTxDate,
          recordedByEmail: actor.email,
          createdAt: createdAtVal,
        },
        { merge: true }
      );

      if (custRef && custSnap && !custSnap.exists()) {
        tx.set(custRef, {
          id: custId,
          name: sanitizeSingleLine(liveOrder.customerName, 120),
          email: sanitizeSingleLine(liveOrder.customerEmail || '', 160),
          phone: sanitizePhone(liveOrder.customerPhone || ''),
          district: sanitizeSingleLine(liveOrder.district || 'Colombo', 60),
          city: sanitizeSingleLine(liveOrder.city || 'Colombo', 80),
          addressLine: sanitizeSingleLine(liveOrder.addressLine || '', 300),
          totalOrders: 1,
          totalSpentLkr: Math.max(0, Math.round(nextTotal)),
          loyaltyTier: nextTotal >= 75000 ? 'vip' : 'standard',
          lastOrderAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      for (const writeStock of pendingStockWrites) {
        writeStock();
      }
    });

    // Best-effort coupon usage counter increment on first confirmation (guarded against Director without coupons.edit)
    if (couponCodeToIncrement) {
      const cleanCouponDocId = couponCodeToIncrement
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 32);
      if (cleanCouponDocId) {
        await updateDoc(doc(db, 'coupons', cleanCouponDocId), {
          usedCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    for (const alert of triggeredAlerts) {
      await createSystemNotification({
        title: alert.status === 'out_of_stock' ? 'Out of Stock Alert' : 'Low Stock Alert',
        message: `${alert.name} (${alert.sku}) is now ${alert.status.replace('_', ' ')} (${alert.finalStock} units remaining).`,
        category: 'stock',
        severity: alert.status === 'out_of_stock' ? 'critical' : 'warning',
        targetRole: 'all',
      });
    }

    await writeAuditLog({
      actor,
      module: 'orders',
      action: 'update',
      entityType: 'orders',
      entityId: canonicalOrderId,
      summary: `Updated order ${canonicalOrderId} status from "${previousStatusLog}" to "${params.orderStatus}" (payment: ${params.paymentStatus}, delivery fee: Rs. ${updatedShippingForAudit.toLocaleString()}, total: Rs. ${updatedTotalForAudit.toLocaleString()}).`,
      previousValues: `status=${previousStatusLog}, payment=${params.order.paymentStatus}, shipping=${params.order.shippingFee}`,
      updatedValues: `status=${params.orderStatus}, payment=${params.paymentStatus}, shipping=${updatedShippingForAudit}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${safeId}`);
  }
}

export async function deleteOrderRecord(
  order: OrderRecord,
  actor: ManagementActor
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Only the business Owner can delete incoming orders.');
  }
  const safeId = toExactDocId(order.id || order.orderId);
  if (!safeId) {
    throw new Error('Order ID is missing or invalid.');
  }
  const orderRef = doc(db, 'orders', safeId);
  const txRef = doc(db, 'salesTransactions', `tx_${safeId}`);
  const notifRef = doc(db, 'notifications', `ord_${safeId}`);

  let deletedSummary = `Deleted order ${safeId} (${order.customerName})`;
  let restoredStockCount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error(`Order ${safeId} could not be found.`);
      }
      const liveOrder = orderSnap.data() as OrderRecord;
      const [txSnap, notifSnap] = await Promise.all([tx.get(txRef), tx.get(notifRef)]);

      const wasDeducted = liveOrder.stockDeducted === true;
      const aggregatedItems = new Map<
        string,
        { name: string; qty: number; deltas: VariantStockDeltaInput[] }
      >();
      if (wasDeducted && Array.isArray(liveOrder.items)) {
        for (const item of liveOrder.items.slice(0, 50)) {
          if (!item.productId) continue;
          const pid = toExactDocId(item.productId) || toSafeId(item.productId, 'prod');
          const qty = Math.max(1, Math.round(item.quantity || 1));
          const deltaEntry: VariantStockDeltaInput = {
            variantId: item.variantId,
            variantLabel: item.variantLabel,
            sku: item.sku,
            quantityDelta: qty,
          };
          const prev = aggregatedItems.get(pid);
          if (prev) {
            prev.qty += qty;
            prev.deltas.push(deltaEntry);
          } else {
            aggregatedItems.set(pid, {
              name: item.productName || pid,
              qty,
              deltas: [deltaEntry],
            });
          }
        }
      }

      const itemSnaps: Array<{
        pid: string;
        qty: number;
        deltas: VariantStockDeltaInput[];
        fallbackName: string;
        invRef: ReturnType<typeof doc>;
        prodRef: ReturnType<typeof doc>;
        invSnap: Awaited<ReturnType<typeof tx.get>>;
        prodSnap: Awaited<ReturnType<typeof tx.get>>;
      }> = [];

      if (wasDeducted) {
        for (const [pid, meta] of aggregatedItems.entries()) {
          const invRef = doc(db, 'inventory', pid);
          const prodRef = doc(db, 'products', pid);
          const [invSnap, prodSnap] = await Promise.all([tx.get(invRef), tx.get(prodRef)]);
          itemSnaps.push({
            pid,
            qty: meta.qty,
            deltas: meta.deltas,
            fallbackName: meta.name,
            invRef,
            prodRef,
            invSnap,
            prodSnap,
          });
        }
      }

      const pendingStockWrites: Array<() => void> = [];
      for (const entry of itemSnaps) {
        const invData = entry.invSnap.exists() ? (entry.invSnap.data() as InventoryItem) : null;
        const prodData = entry.prodSnap.exists() ? (entry.prodSnap.data() as Product) : null;
        const fallbackProd: Product = prodData || ({
          id: entry.pid,
          slug: entry.pid,
          sku: entry.pid.toUpperCase(),
          name: entry.fallbackName,
          brand: '',
          brandSlug: '',
          mainCategory: 'k-beauty',
          mainCategoryLabel: 'K-Beauty',
          subcategory: '',
          shortDescription: '',
          description: '',
          benefits: [],
          usageSteps: [],
          keyIngredients: [],
          priceLkr: invData?.sellingPriceLkr ?? 0,
          originTag: 'Korea',
          stockQuantity: invData?.currentStock ?? 0,
          availabilityStatus: 'in_stock',
          rating: 5,
          reviewCount: 0,
          isSampleData: false,
          lotCode: '',
          packSummary: '',
          variants: [],
          sampleReviews: [],
        } as Product);

        const prevStock =
          prodData && hasVariationsEnabled(prodData)
            ? prodData.stockQuantity
            : invData?.currentStock ?? prodData?.stockQuantity ?? 0;

        const varOutcome = applyVariantStockDeltas({
          product:
            prodData && hasVariationsEnabled(prodData)
              ? prodData
              : { ...fallbackProd, stockQuantity: prevStock },
          deltas: entry.deltas,
          allowNegativePreorder: true,
        });

        const nextStock = varOutcome.stockQuantity;
        const reorderLevel = Math.max(0, Math.round(invData?.reorderLevel ?? 10));
        const { invStatus, prodStatus } = computeStockStatus(nextStock, reorderLevel);
        const resolvedName = invData?.productName || prodData?.name || entry.fallbackName;
        const resolvedSku = invData?.sku || prodData?.sku || entry.pid.toUpperCase();
        const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        restoredStockCount += entry.qty;

        pendingStockWrites.push(() => {
          if (entry.invSnap.exists()) {
            tx.update(entry.invRef, {
              currentStock: nextStock,
              status: invStatus,
              updatedAt: serverTimestamp(),
            });
          }
          if (entry.prodSnap.exists()) {
            const prodUpdate: Record<string, unknown> = {
              stockQuantity: nextStock,
              availabilityStatus: prodStatus,
              updatedAt: serverTimestamp(),
            };
            if (varOutcome.variants.length > 0 && varOutcome.touchedVariantIds.length > 0) {
              prodUpdate.variants = varOutcome.variants;
            }
            tx.update(entry.prodRef, prodUpdate);
          }

          const skuSummary =
            entry.deltas
              .map((d) => d.sku || d.variantLabel)
              .filter(Boolean)
              .join(', ') || resolvedSku;

          tx.set(doc(db, 'stockMovements', movId), {
            id: movId,
            productId: entry.pid,
            productName: sanitizeSingleLine(resolvedName, 200),
            sku: sanitizeSingleLine(skuSummary, 64),
            movementType: 'return_restock',
            quantityDelta: entry.qty,
            previousStock: prevStock,
            newStock: nextStock,
            reason: `Order ${safeId} permanently deleted by Owner`,
            referenceId: safeId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            createdAt: serverTimestamp(),
          });
        });
      }

      for (const writeStock of pendingStockWrites) {
        writeStock();
      }

      tx.delete(orderRef);
      if (txSnap.exists()) {
        tx.delete(txRef);
      }
      if (notifSnap.exists()) {
        tx.delete(notifRef);
      }

      deletedSummary = `Permanently deleted order ${safeId} for ${liveOrder.customerName || order.customerName} (Rs. ${Math.round(liveOrder.total || order.total || 0).toLocaleString()}, status=${liveOrder.orderStatus}${restoredStockCount > 0 ? `, restored ${restoredStockCount} stock units` : ''}).`;
    });

    await writeAuditLog({
      actor,
      module: 'orders',
      action: 'delete',
      entityType: 'orders',
      entityId: safeId,
      summary: deletedSummary,
      previousValues: `status=${order.orderStatus}, total=${order.total}, source=${order.source}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${safeId}`);
  }
}

export async function saveSupplier(
  supplier: Omit<SupplierRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: ManagementActor
): Promise<void> {
  const safeId = supplier.id
    ? toExactDocId(supplier.id) || toSafeId(supplier.companyName, 'sup')
    : toSafeId(supplier.companyName, 'sup');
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
  const safeId = toExactDocId(id);
  if (!safeId) throw new Error('Supplier ID is missing or invalid.');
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
  const safeId = po.id
    ? toExactDocId(po.id) || toSafeId(po.poNumber, 'po')
    : toSafeId(po.poNumber, 'po');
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
      actualArrivalDate: sanitizeSingleLine(po.actualArrivalDate || '', 40),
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
      summary: `${snap.exists() ? 'Updated' : 'Created'} Purchase Order ${po.poNumber} (${items.length} line(s), status: ${po.status}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchaseOrders/${safeId}`);
  }
}

export async function receivePurchaseOrder(
  po: PurchaseOrder,
  actor: ManagementActor,
  actualArrivalDate?: string
): Promise<void> {
  if (po.status === 'received' || po.status === 'cancelled') {
    return;
  }

  const poRef = doc(db, 'purchaseOrders', po.id);
  const resolvedArrival =
    sanitizeSingleLine(actualArrivalDate || '', 40) || new Date().toISOString().slice(0, 10);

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

      // Aggregate remaining inbound units by unique productId
      const aggregatedInbound = new Map<
        string,
        { productName: string; sku: string; remaining: number; unitCostLkr: number }
      >();
      for (const item of livePo.items || []) {
        const remaining = Math.max(0, item.quantityOrdered - (item.quantityReceived || 0));
        if (remaining <= 0 || !item.productId) continue;
        const pid = toExactDocId(item.productId) || toSafeId(item.productId, 'prod');
        const prev = aggregatedInbound.get(pid);
        if (prev) {
          prev.remaining += remaining;
          if (item.unitCostLkr > 0) prev.unitCostLkr = item.unitCostLkr;
        } else {
          aggregatedInbound.set(pid, {
            productName: item.productName,
            sku: item.sku,
            remaining,
            unitCostLkr: Math.max(0, Math.round(item.unitCostLkr || 0)),
          });
        }
      }

      const itemSnaps: Array<{
        pid: string;
        meta: { productName: string; sku: string; remaining: number; unitCostLkr: number };
        invRef: ReturnType<typeof doc>;
        prodRef: ReturnType<typeof doc>;
        invSnap: Awaited<ReturnType<typeof tx.get>>;
        prodSnap: Awaited<ReturnType<typeof tx.get>>;
      }> = [];

      for (const [pid, meta] of aggregatedInbound.entries()) {
        const invRef = doc(db, 'inventory', pid);
        const prodRef = doc(db, 'products', pid);
        const [invSnap, prodSnap] = await Promise.all([tx.get(invRef), tx.get(prodRef)]);
        itemSnaps.push({ pid, meta, invRef, prodRef, invSnap, prodSnap });
      }

      const nextItems = (livePo.items || []).map((item) => ({
        ...item,
        quantityReceived: item.quantityOrdered,
      }));

      tx.update(poRef, {
        items: nextItems,
        status: 'received',
        actualArrivalDate: resolvedArrival,
        updatedAt: serverTimestamp(),
      });

      for (const entry of itemSnaps) {
        const invData = entry.invSnap.exists() ? (entry.invSnap.data() as InventoryItem) : null;
        const prodData = entry.prodSnap.exists() ? (entry.prodSnap.data() as Product) : null;
        const prevStock = invData?.currentStock ?? prodData?.stockQuantity ?? 0;
        const nextStock = Math.max(0, prevStock + entry.meta.remaining);
        const reorderLevel = Math.max(0, Math.round(invData?.reorderLevel ?? 10));
        const { invStatus, prodStatus } = computeStockStatus(nextStock, reorderLevel);
        const resolvedName = invData?.productName || prodData?.name || entry.meta.productName;
        const resolvedSku = invData?.sku || prodData?.sku || entry.meta.sku || entry.pid.toUpperCase();
        const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (entry.invSnap.exists() || actor.role === 'owner') {
          tx.set(
            entry.invRef,
            stripUndefined({
              id: entry.pid,
              productId: entry.pid,
              sku: sanitizeSingleLine(resolvedSku, 64),
              productName: sanitizeSingleLine(resolvedName, 200),
              brand: sanitizeSingleLine(invData?.brand || prodData?.brand || '', 120),
              category: sanitizeSingleLine(
                invData?.category || prodData?.mainCategoryLabel || prodData?.mainCategory || '',
                120
              ),
              currentStock: nextStock,
              reservedStock: invData?.reservedStock ?? 0,
              reorderLevel,
              unitCostLkr:
                actor.role === 'owner'
                  ? Math.max(0, Math.round(entry.meta.unitCostLkr > 0 ? entry.meta.unitCostLkr : invData?.unitCostLkr ?? 0))
                  : typeof invData?.unitCostLkr === 'number'
                  ? Math.max(0, Math.round(invData.unitCostLkr))
                  : undefined,
              sellingPriceLkr: Math.max(
                0,
                Math.round(prodData?.priceLkr ?? invData?.sellingPriceLkr ?? 0)
              ),
              warehouseLocation:
                sanitizeSingleLine(invData?.warehouseLocation || 'Matara Main Warehouse', 120) ||
                'Matara Main Warehouse',
              batchCode: sanitizeSingleLine(invData?.batchCode ?? prodData?.lotCode ?? '', 80),
              expiryDate: sanitizeSingleLine(invData?.expiryDate ?? '', 40),
              supplierId: livePo.supplierId || invData?.supplierId || '',
              supplierName: livePo.supplierName || invData?.supplierName || '',
              status: invStatus,
              createdAt: entry.invSnap.exists() && invData?.createdAt ? invData.createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: false }
          );
        }

        if (entry.prodSnap.exists()) {
          tx.update(entry.prodRef, {
            stockQuantity: nextStock,
            availabilityStatus: prodStatus,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'stockMovements', movId), {
          id: movId,
          productId: entry.pid,
          productName: sanitizeSingleLine(resolvedName, 200),
          sku: sanitizeSingleLine(resolvedSku, 64),
          movementType: 'stock_in',
          quantityDelta: entry.meta.remaining,
          previousStock: prevStock,
          newStock: nextStock,
          reason: `Received Purchase Order ${livePo.poNumber}`,
          referenceId: livePo.id,
          actorUid: actor.uid,
          actorEmail: actor.email,
          createdAt: serverTimestamp(),
        });
      }
    });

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

  const digits = cleanPhone.replace(/\D/g, '');
  const normalizedMobile =
    digits.startsWith('0') && digits.length === 10
      ? `94${digits.slice(1)}`
      : digits.length === 9 && digits.startsWith('7')
      ? `94${digits}`
      : digits;

  const safeId = toSafeId(cust.id || normalizedMobile || digits, 'cust');
  const refDoc = doc(db, 'customers', safeId);
  try {
    const snap = await getDoc(refDoc);
    const prev = snap.exists() ? (snap.data() as CustomerRecord) : null;
    await setDoc(refDoc, stripUndefined({
      id: safeId,
      name: cleanName,
      email: sanitizeSingleLine(cust.email, 160),
      phone: cleanPhone,
      normalizedMobile,
      district: sanitizeSingleLine(cust.district || prev?.district || 'Colombo', 60),
      city: sanitizeSingleLine(cust.city || prev?.city || 'Colombo', 80),
      addressLine: sanitizeSingleLine(cust.addressLine ?? prev?.addressLine ?? '', 300),
      totalOrders: Math.max(0, Math.round(cust.totalOrders || prev?.totalOrders || 0)),
      totalSpentLkr: Math.max(0, Math.round(cust.totalSpentLkr || prev?.totalSpentLkr || 0)),
      walkInOrders: prev?.walkInOrders ?? cust.walkInOrders,
      walkInSpentLkr: prev?.walkInSpentLkr ?? cust.walkInSpentLkr,
      outstandingBalanceLkr: prev?.outstandingBalanceLkr ?? cust.outstandingBalanceLkr,
      customerSource: prev?.customerSource ?? cust.customerSource,
      customerClassification: cust.customerClassification ?? prev?.customerClassification,
      loyaltyTier: cust.loyaltyTier || prev?.loyaltyTier || 'standard',
      notes: sanitizePlainText(cust.notes ?? prev?.notes ?? '', 400),
      lastOrderAt: prev?.lastOrderAt || cust.lastOrderAt || new Date().toISOString(),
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
  const safeId = toExactDocId(ret.id) || toSafeId(ret.id, 'ret');
  const refDoc = doc(db, 'returns', safeId);
  let existed = false;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(refDoc);
      existed = snap.exists();
      const prevStatus = snap.exists() ? (snap.data().status as ReturnRecord['status']) : null;
      const becomingApproved =
        (ret.status === 'approved' || ret.status === 'refunded') &&
        prevStatus !== 'approved' &&
        prevStatus !== 'refunded';

      const pid = ret.productId
        ? toExactDocId(ret.productId) || toSafeId(ret.productId, 'prod')
        : '';
      const shouldRestock = Boolean(becomingApproved && ret.restockInventory && pid);
      const invRef = pid ? doc(db, 'inventory', pid) : null;
      const prodRef = pid ? doc(db, 'products', pid) : null;

      const [invSnap, prodSnap] =
        shouldRestock && invRef && prodRef
          ? await Promise.all([tx.get(invRef), tx.get(prodRef)])
          : [null, null];

      tx.set(
        refDoc,
        stripUndefined({
          id: safeId,
          orderId: sanitizeSingleLine(ret.orderId, 80),
          customerName: sanitizeSingleLine(ret.customerName, 120),
          customerPhone: sanitizePhone(ret.customerPhone),
          productId: sanitizeSingleLine(ret.productId, 128),
          sku: ret.sku ? sanitizeSingleLine(ret.sku, 64) : undefined,
          productName: sanitizeSingleLine(ret.productName, 200),
          variantId: ret.variantId ? sanitizeSingleLine(ret.variantId, 80) : undefined,
          variantLabel: ret.variantLabel ? sanitizeSingleLine(ret.variantLabel, 120) : undefined,
          quantity: Math.max(1, Math.min(500, Math.round(ret.quantity || 1))),
          refundAmountLkr: Math.max(0, Math.round(ret.refundAmountLkr || 0)),
          reason: sanitizeSingleLine(ret.reason, 300),
          restockInventory: Boolean(ret.restockInventory),
          status: ret.status,
          operationalRecommendation: ret.operationalRecommendation,
          operationalNotes: ret.operationalNotes ? sanitizePlainText(ret.operationalNotes, 500) : undefined,
          resolutionNotes: sanitizePlainText(ret.resolutionNotes || '', 400),
          handledByEmail: actor.email,
          createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      if (shouldRestock && invRef && prodRef) {
        const invData = invSnap && invSnap.exists() ? (invSnap.data() as InventoryItem) : null;
        const prodData = prodSnap && prodSnap.exists() ? (prodSnap.data() as Product) : null;
        const qtyDelta = Math.max(1, Math.round(ret.quantity || 1));
        const prevStock =
          prodData && hasVariationsEnabled(prodData)
            ? prodData.stockQuantity
            : invData?.currentStock ?? prodData?.stockQuantity ?? 0;

        let nextStock = Math.max(0, prevStock + qtyDelta);
        let updatedVariants: Product['variants'] | undefined;
        let movementSku = ret.sku || invData?.sku || prodData?.sku || pid.toUpperCase();

        if (prodData && hasVariationsEnabled(prodData)) {
          const varOutcome = applyVariantStockDeltas({
            product: prodData,
            deltas: [
              {
                variantId: ret.variantId,
                variantLabel: ret.variantLabel,
                sku: ret.sku,
                quantityDelta: qtyDelta,
              },
            ],
            allowNegativePreorder: true,
          });
          nextStock = varOutcome.stockQuantity;
          updatedVariants = varOutcome.variants;
          if (!ret.sku && varOutcome.touchedVariantIds[0]) {
            const matched = updatedVariants.find((v) => v.id === varOutcome.touchedVariantIds[0]);
            if (matched?.sku) movementSku = matched.sku;
          }
        }

        const reorderLevel = Math.max(0, Math.round(invData?.reorderLevel ?? 10));
        const { invStatus, prodStatus } = computeStockStatus(nextStock, reorderLevel);
        const resolvedName = invData?.productName || prodData?.name || ret.productName || pid;
        const resolvedSku = invData?.sku || prodData?.sku || pid.toUpperCase();
        const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (invSnap && invSnap.exists()) {
          tx.update(invRef, {
            currentStock: nextStock,
            status: invStatus,
            updatedAt: serverTimestamp(),
          });
        } else if (actor.role === 'owner' && prodData) {
          tx.set(
            invRef,
            stripUndefined({
              id: pid,
              productId: pid,
              sku: sanitizeSingleLine(resolvedSku, 64),
              productName: sanitizeSingleLine(resolvedName, 200),
              brand: sanitizeSingleLine(prodData.brand || '', 120),
              category: sanitizeSingleLine(prodData.mainCategoryLabel || prodData.mainCategory || '', 120),
              currentStock: nextStock,
              reservedStock: 0,
              reorderLevel,
              unitCostLkr: 0,
              sellingPriceLkr: Math.max(0, Math.round(prodData.priceLkr || 0)),
              warehouseLocation: 'Matara Main Warehouse',
              status: invStatus,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }

        if (prodSnap && prodSnap.exists()) {
          const prodUpdate: Record<string, unknown> = {
            stockQuantity: nextStock,
            availabilityStatus: prodStatus,
            updatedAt: serverTimestamp(),
          };
          if (updatedVariants && updatedVariants.length > 0) {
            prodUpdate.variants = updatedVariants;
          }
          tx.update(prodRef, prodUpdate);
        }

        tx.set(doc(db, 'stockMovements', movId), {
          id: movId,
          productId: pid,
          productName: sanitizeSingleLine(resolvedName, 200),
          sku: sanitizeSingleLine(movementSku, 64),
          movementType: 'return_restock',
          quantityDelta: qtyDelta,
          previousStock: prevStock,
          newStock: nextStock,
          reason: `Return ${safeId} restocked from order ${ret.orderId}${ret.variantLabel ? ` (${ret.variantLabel})` : ''}`,
          referenceId: safeId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          createdAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog({
      actor,
      module: 'returns',
      action: existed ? 'update' : 'create',
      entityType: 'returns',
      entityId: safeId,
      summary: `Return ${safeId} for order ${ret.orderId} set to "${ret.status}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `returns/${safeId}`);
  }
}

export async function submitReturnOperationalReview(
  params: {
    returnRecord: ReturnRecord;
    recommendation: NonNullable<ReturnRecord['operationalRecommendation']>;
    operationalNotes: string;
    resolutionNotes?: string;
  },
  actor: ManagementActor
): Promise<void> {
  const safeId = toExactDocId(params.returnRecord.id);
  if (!safeId) throw new Error('Return record ID is missing or invalid.');
  const cleanOpNotes = sanitizePlainText(params.operationalNotes, 500);
  const cleanResNotes = sanitizePlainText(
    params.resolutionNotes ?? params.returnRecord.resolutionNotes ?? '',
    400
  );
  try {
    await updateDoc(doc(db, 'returns', safeId), {
      operationalRecommendation: params.recommendation,
      operationalNotes: cleanOpNotes,
      resolutionNotes: cleanResNotes,
      handledByEmail: actor.email,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      module: 'returns',
      action: 'review',
      entityType: 'returns',
      entityId: safeId,
      summary: `Submitted operational review (${params.recommendation.replace(/_/g, ' ')}) on return ${safeId} for order ${params.returnRecord.orderId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `returns/${safeId}`);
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
  const safeId = toExactDocId(expense.id) || toSafeId(expense.id, 'exp');
  const title = sanitizeSingleLine(expense.title, 160);
  if (title.length < 2) throw new Error('Expense title is required.');
  const finalAmount = Math.max(1, Math.round(expense.finalAmountLkr ?? expense.amountLkr ?? 0));

  const refDoc = doc(db, 'expenses', safeId);
  try {
    const snap = await getDoc(refDoc);
    const prev = snap.exists() ? (snap.data() as ExpenseRecord) : null;
    const prevPaid = prev?.amountPaidLkr ?? finalAmount;
    const amountPaid = snap.exists()
      ? Math.min(finalAmount, Math.max(0, Math.round(prevPaid)))
      : finalAmount;
    const outstanding = Math.max(0, finalAmount - amountPaid);
    const paymentStatus =
      outstanding === 0 ? 'paid' : amountPaid > 0 ? 'partially_paid' : 'unpaid';

    await setDoc(refDoc, stripUndefined({
      id: safeId,
      expenseNumber:
        prev?.expenseNumber ||
        expense.expenseNumber ||
        `EXP-${safeId.replace(/^exp_?/i, '').slice(0, 8).toUpperCase()}`,
      title,
      category: expense.category,
      categoryId: prev?.categoryId || expense.categoryId,
      categoryName: prev?.categoryName || expense.categoryName,
      baseAmountLkr: expense.baseAmountLkr ?? finalAmount,
      additionalChargesLkr: expense.additionalChargesLkr ?? 0,
      taxLkr: expense.taxLkr ?? 0,
      discountLkr: expense.discountLkr ?? 0,
      finalAmountLkr: finalAmount,
      amountLkr: finalAmount,
      vendor: sanitizeSingleLine(expense.vendor, 120),
      expenseDate: sanitizeSingleLine(expense.expenseDate, 30),
      paymentMethod: expense.paymentMethod,
      paymentStatus: prev?.paymentStatus ? paymentStatus : 'paid',
      amountPaidLkr: amountPaid,
      outstandingBalanceLkr: outstanding,
      paymentDate: expense.expenseDate,
      attachmentCount: prev?.attachmentCount ?? 0,
      costScope: inferExpenseCostScope(expense.category, expense.categoryId, expense.costScope),
      notes: sanitizePlainText(expense.notes || '', 400),
      recordedByUid: prev?.recordedByUid || actor.uid,
      recordedByEmail: prev?.recordedByEmail || actor.email,
      updatedByEmail: actor.email,
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await writeAuditLog({
      actor,
      module: 'finance',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'expenses',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Recorded'} expense "${title}" (Rs. ${finalAmount.toLocaleString()}).`,
      previousValues: prev ? `amount=${prev.amountLkr}, category=${prev.category}` : undefined,
      updatedValues: `amount=${finalAmount}, category=${expense.category}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${safeId}`);
  }
}

export async function deleteExpenseRecord(id: string, actor: ManagementActor): Promise<void> {
  const safeId = toExactDocId(id);
  if (!safeId) throw new Error('Expense ID is missing or invalid.');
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
  const safeId = toExactDocId(payment.id) || toSafeId(payment.id, 'pay');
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

export async function deleteNewsletterSubscriber(
  subscriber: NewsletterSubscriberRecord,
  actor: ManagementActor
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Only the business Owner can delete newsletter subscriber records.');
  }
  const safeId = sanitizeSingleLine(subscriber.id, 128);
  if (!safeId || !/^[a-zA-Z0-9_-]+$/.test(safeId)) {
    throw new Error('Invalid newsletter subscriber ID.');
  }
  const subRef = doc(db, 'newsletter_subscribers', safeId);
  try {
    await deleteDoc(subRef);
    await writeAuditLog({
      actor,
      module: 'newsletterSubscribers',
      action: 'delete',
      entityType: 'newsletter_subscribers',
      entityId: safeId,
      summary: `Removed newsletter subscriber ${subscriber.email} (source: ${subscriber.source || 'storefront'}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `newsletter_subscribers/${safeId}`);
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
