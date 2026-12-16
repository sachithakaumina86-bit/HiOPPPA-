import {
  collection,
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
  where,
} from 'firebase/firestore';
import { normalizeDoc, stripUndefined, toExactDocId, toSafeId } from './cms-service';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  createSystemNotification,
  ManagementActor,
  writeAuditLog,
} from './management-service';
import { resolveAuthorizedProductUnitPrice } from './pricing-utils';
import {
  isValidEmail,
  isValidPhone,
  sanitizePhone,
  sanitizePlainText,
  sanitizeSingleLine,
} from './security';
import {
  AvailabilityStatus,
  CustomerClassification,
  CustomerRecord,
  InventoryItem,
  PricingRequestMode,
  PricingType,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
  WalkInPaymentLogEntry,
  WalkInPaymentMethod,
  WalkInPaymentStatus,
  WalkInSaleItem,
  WalkInSaleRecord,
} from './types';
import {
  applyVariantStockDeltas,
  getVariantDisplayLabel,
  hasVariationsEnabled,
  resolveProductVariant,
  sanitizeVariantAttributes,
  VariantStockDeltaInput,
} from './variations';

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

/**
 * Canonical mobile normalization to prevent duplicate customer profiles across formats:
 * e.g. "077 123 4567", "+94771234567", "94771234567" -> "94771234567".
 */
export function normalizeMobileKey(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    return normalizeMobileKey(digits.slice(2));
  }
  if (digits.startsWith('940') && digits.length === 12) {
    return `94${digits.slice(3)}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  if (digits.length === 9 && digits.startsWith('7')) {
    return `94${digits}`;
  }
  return digits;
}

export function findCustomerByMobile(
  customers: CustomerRecord[],
  phone: string,
  excludeCustomerId?: string
): CustomerRecord | null {
  const targetKey = normalizeMobileKey(phone);
  const rawDigits = String(phone || '').replace(/\D/g, '');
  if (!targetKey && !rawDigits) return null;

  for (const cust of customers) {
    if (excludeCustomerId && cust.id === excludeCustomerId) continue;
    const custKey = cust.normalizedMobile || normalizeMobileKey(cust.phone);
    const custDigits = (cust.phone || '').replace(/\D/g, '');
    if (
      (targetKey && custKey && custKey === targetKey) ||
      (rawDigits && custDigits && custDigits === rawDigits) ||
      (targetKey && cust.id === targetKey) ||
      (rawDigits && cust.id === rawDigits)
    ) {
      return cust;
    }
  }
  return null;
}

export async function findCustomerInFirestoreByMobile(
  phone: string,
  excludeCustomerId?: string
): Promise<CustomerRecord | null> {
  const targetKey = normalizeMobileKey(phone);
  const rawDigits = String(phone || '').replace(/\D/g, '');
  if (!targetKey && !rawDigits) return null;

  const candidateIds = Array.from(new Set([targetKey, rawDigits].filter(Boolean)));
  for (const cid of candidateIds) {
    if (excludeCustomerId && cid === excludeCustomerId) continue;
    try {
      const snap = await getDoc(doc(db, 'customers', cid));
      if (snap.exists()) {
        return normalizeDoc<CustomerRecord>(snap.data(), snap.id);
      }
    } catch {
      // Fall through to query check
    }
  }

  try {
    const q = query(
      collection(db, 'customers'),
      where('normalizedMobile', '==', targetKey),
      limit(5)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      if (excludeCustomerId && d.id === excludeCustomerId) continue;
      return normalizeDoc<CustomerRecord>(d.data(), d.id);
    }
  } catch {
    // Ignore if index not needed or empty
  }

  return null;
}

export async function saveWalkInCustomer(
  input: {
    id?: string;
    name: string;
    phone: string;
    email?: string;
    addressLine?: string;
    district?: string;
    city?: string;
    loyaltyTier?: CustomerRecord['loyaltyTier'];
    notes?: string;
    customerSource?: CustomerRecord['customerSource'];
    customerClassification?: CustomerClassification;
  },
  existingCustomers: CustomerRecord[],
  actor: ManagementActor
): Promise<CustomerRecord> {
  const cleanName = sanitizeSingleLine(input.name, 120);
  if (cleanName.length < 2) throw new Error('Customer name is required (at least 2 characters).');
  const cleanPhone = sanitizePhone(input.phone);
  if (!isValidPhone(cleanPhone)) {
    throw new Error('Enter a valid customer mobile number (e.g. 0771234567 or +94771234567).');
  }
  const cleanEmail = sanitizeSingleLine(input.email || '', 160).toLowerCase();
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address or leave email blank.');
  }

  const normalizedMobile = normalizeMobileKey(cleanPhone);
  const duplicateLocal = findCustomerByMobile(existingCustomers, cleanPhone, input.id);
  if (duplicateLocal) {
    throw new Error(
      `A customer with mobile number "${duplicateLocal.phone}" already exists (${duplicateLocal.name}). Select or edit that customer instead.`
    );
  }
  const duplicateRemote = await findCustomerInFirestoreByMobile(cleanPhone, input.id);
  if (duplicateRemote) {
    throw new Error(
      `A customer with mobile number "${duplicateRemote.phone}" already exists (${duplicateRemote.name}).`
    );
  }

  const safeId = toSafeId(input.id || normalizedMobile || cleanPhone.replace(/\D/g, ''), 'cust');
  const refDoc = doc(db, 'customers', safeId);
  const cleanDistrict = sanitizeSingleLine(input.district || '', 60) || 'Matara';
  const cleanCity = sanitizeSingleLine(input.city || '', 80) || 'Matara';
  const cleanAddress = sanitizeSingleLine(input.addressLine || '', 300);
  const cleanNotes = sanitizePlainText(input.notes || '', 400);

  try {
    const snap = await getDoc(refDoc);
    const existing = snap.exists() ? normalizeDoc<CustomerRecord>(snap.data(), snap.id) : null;
    const loyaltyTier = input.loyaltyTier || existing?.loyaltyTier || 'standard';
    const customerClassification: CustomerClassification | undefined =
      input.customerClassification === 'wholesale'
        ? 'wholesale'
        : input.customerClassification === 'retail'
        ? 'retail'
        : existing?.customerClassification;
    const customerSource =
      existing?.customerSource === 'website' && input.customerSource === 'walk_in'
        ? 'omnichannel'
        : input.customerSource || existing?.customerSource || 'walk_in';

    const payload = stripUndefined({
      id: safeId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      normalizedMobile,
      district: cleanDistrict,
      city: cleanCity,
      addressLine: cleanAddress,
      totalOrders: existing?.totalOrders ?? 0,
      totalSpentLkr: existing?.totalSpentLkr ?? 0,
      walkInOrders: existing?.walkInOrders ?? 0,
      walkInSpentLkr: existing?.walkInSpentLkr ?? 0,
      outstandingBalanceLkr: existing?.outstandingBalanceLkr ?? 0,
      customerSource,
      customerClassification,
      loyaltyTier,
      notes: cleanNotes,
      lastOrderAt: existing?.lastOrderAt || new Date().toISOString(),
      createdAt: snap.exists() ? snap.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(refDoc, payload);

    await writeAuditLog({
      actor,
      module: 'customers',
      action: snap.exists() ? 'update' : 'create',
      entityType: 'customers',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Registered'} customer "${cleanName}" (${cleanPhone}).`,
    });

    return {
      id: safeId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      normalizedMobile,
      district: cleanDistrict,
      city: cleanCity,
      addressLine: cleanAddress,
      totalOrders: existing?.totalOrders ?? 0,
      totalSpentLkr: existing?.totalSpentLkr ?? 0,
      walkInOrders: existing?.walkInOrders ?? 0,
      walkInSpentLkr: existing?.walkInSpentLkr ?? 0,
      outstandingBalanceLkr: existing?.outstandingBalanceLkr ?? 0,
      customerSource,
      ...(customerClassification ? { customerClassification } : {}),
      loyaltyTier,
      notes: cleanNotes,
      lastOrderAt: existing?.lastOrderAt || new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${safeId}`);
  }
}

export function computeWalkInPaymentState(params: {
  subtotalLkr: number;
  discountLkr: number;
  amountEnteredLkr: number;
  paymentMethod: WalkInPaymentMethod;
}): {
  subtotalLkr: number;
  discountLkr: number;
  finalPayableLkr: number;
  amountPaidLkr: number;
  cashTenderedLkr: number;
  changeDueLkr: number;
  outstandingBalanceLkr: number;
  paymentStatus: WalkInPaymentStatus;
} {
  const subtotalLkr = Math.max(0, Math.round(Number(params.subtotalLkr) || 0));
  const discountLkr = Math.max(0, Math.min(subtotalLkr, Math.round(Number(params.discountLkr) || 0)));
  const finalPayableLkr = Math.max(0, subtotalLkr - discountLkr);
  const rawPaid = Math.max(0, Math.round(Number(params.amountEnteredLkr) || 0));

  const isCashOverpay = params.paymentMethod === 'cash' && rawPaid > finalPayableLkr;
  const cashTenderedLkr = isCashOverpay ? rawPaid : Math.min(finalPayableLkr, rawPaid);
  const amountPaidLkr = isCashOverpay ? finalPayableLkr : Math.min(finalPayableLkr, rawPaid);
  const changeDueLkr = isCashOverpay ? rawPaid - finalPayableLkr : 0;
  const outstandingBalanceLkr = Math.max(0, finalPayableLkr - amountPaidLkr);

  let paymentStatus: WalkInPaymentStatus = 'unpaid';
  if (outstandingBalanceLkr === 0) {
    paymentStatus = 'paid';
  } else if (amountPaidLkr > 0) {
    paymentStatus = 'partially_paid';
  }

  return {
    subtotalLkr,
    discountLkr,
    finalPayableLkr,
    amountPaidLkr,
    cashTenderedLkr,
    changeDueLkr,
    outstandingBalanceLkr,
    paymentStatus,
  };
}

export interface WalkInCartLineInput {
  product: Product;
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  quantity: number;
  pricingType?: PricingRequestMode;
  specialQuotationId?: string;
  customNegotiatedUnitPriceLkr?: number;
  validatedUnitPriceLkr?: number;
  validatedTierLabel?: string;
}

export async function completeWalkInSale(
  params: {
    customerType: 'registered' | 'guest';
    customer?: CustomerRecord | null;
    guestName?: string;
    guestPhone?: string;
    items: WalkInCartLineInput[];
    discountLkr: number;
    amountPaidInputLkr: number;
    paymentMethod: WalkInPaymentMethod;
    paymentReference?: string;
    paymentNotes?: string;
    saleNotes?: string;
  },
  actor: ManagementActor
): Promise<WalkInSaleRecord> {
  if (actor.role !== 'owner' && actor.role !== 'director') {
    throw new Error('Only authorized Owner or Director accounts can record Walk-in Office POS sales.');
  }
  if (!params.items || params.items.length === 0) {
    throw new Error('Add at least one product to the POS cart before completing the sale.');
  }
  if (params.items.length > 50) {
    throw new Error('Maximum 50 line items per walk-in invoice.');
  }
  if (params.customerType === 'registered' && !params.customer) {
    throw new Error('Please select a registered customer or choose Guest Customer.');
  }

  const saleId = `WLK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const saleDate = nowIso.slice(0, 10);

  const pricingCache = new Map<string, ProductPricingConfig | null>();
  const specialQuoteCache = new Map<string, SpecialQuotationPrice | null>();
  for (const line of params.items) {
    const pType: PricingRequestMode = line.pricingType || 'retail';
    const pid = toExactDocId(line.product.id) || toSafeId(line.product.id, 'prod');
    if (pType !== 'retail' && !pricingCache.has(pid)) {
      const snap = await getDoc(doc(db, 'productPricing', pid));
      pricingCache.set(pid, snap.exists() ? (snap.data() as ProductPricingConfig) : null);
    }
    if (pType === 'special_quotation' && line.specialQuotationId) {
      const qid = toExactDocId(line.specialQuotationId) || toSafeId(line.specialQuotationId, 'sq');
      if (!specialQuoteCache.has(qid)) {
        const snap = await getDoc(doc(db, 'specialQuotations', qid));
        specialQuoteCache.set(qid, snap.exists() ? (snap.data() as SpecialQuotationPrice) : null);
      }
    }
  }

  const customerId =
    params.customerType === 'registered' && params.customer
      ? toExactDocId(params.customer.id) || toSafeId(params.customer.id, 'cust')
      : undefined;
  const customerClassification: CustomerClassification =
    params.customerType === 'registered' && params.customer?.customerClassification === 'wholesale'
      ? 'wholesale'
      : 'retail';
  const customerName =
    params.customerType === 'registered' && params.customer
      ? sanitizeSingleLine(params.customer.name, 120)
      : sanitizeSingleLine(params.guestName || '', 120) || 'Walk-in Guest';
  const customerPhone =
    params.customerType === 'registered' && params.customer
      ? sanitizePhone(params.customer.phone)
      : sanitizePhone(params.guestPhone || '') || 'Office Counter';
  const customerEmail =
    params.customerType === 'registered' && params.customer
      ? sanitizeSingleLine(params.customer.email || '', 160)
      : '';

  let subtotalLkr = 0;
  let itemCount = 0;
  const saleItems: WalkInSaleItem[] = params.items.map((entry, idx) => {
    const qty = Math.max(1, Math.min(10000, Math.round(entry.quantity || 1)));
    const pType: PricingRequestMode = entry.pricingType || 'retail';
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
      customerId,
      customerEmail,
      customerPhone,
      customerClassification,
      allowNonRetailPrices: true,
    });

    if (!resolved.ok) {
      throw new Error(resolved.error);
    }

    const lineVariantId = matchedVariant?.id || resolved.variantId;
    const lineSku =
      resolved.sku ||
      matchedVariant?.sku ||
      entry.sku ||
      entry.product.sku ||
      entry.product.id.toUpperCase();
    const lineVariantLabel = matchedVariant
      ? getVariantDisplayLabel(matchedVariant)
      : resolved.variantLabel || entry.variantLabel || entry.product.packSummary || 'Standard';
    const lineVariantAttrs = matchedVariant
      ? sanitizeVariantAttributes(matchedVariant.attributes)
      : [];

    subtotalLkr += resolved.lineTotalLkr;
    itemCount += qty;
    return stripUndefined({
      id: `${saleId}_item_${idx + 1}`,
      productId: entry.product.id,
      sku: sanitizeSingleLine(lineSku, 64),
      productName: sanitizeSingleLine(entry.product.name, 200),
      brand: sanitizeSingleLine(entry.product.brand || '', 120),
      category: sanitizeSingleLine(
        entry.product.mainCategoryLabel || entry.product.mainCategory || '',
        120
      ),
      image: entry.product.image ? sanitizeSingleLine(entry.product.image, 500) : undefined,
      variantId: lineVariantId,
      variantLabel: sanitizeSingleLine(lineVariantLabel, 120),
      variantAttributes: lineVariantAttrs.length > 0 ? lineVariantAttrs : undefined,
      unitPriceLkr: resolved.unitPriceLkr,
      listUnitPriceLkr: resolved.listUnitPriceLkr,
      quantity: qty,
      lineTotalLkr: resolved.lineTotalLkr,
      pricingType: resolved.pricingType,
      pricingTierLabel: sanitizeSingleLine(entry.validatedTierLabel || resolved.tierLabel, 120),
      eligibilityReason: resolved.eligibilityReason
        ? sanitizeSingleLine(resolved.eligibilityReason, 200)
        : undefined,
      customNegotiatedPrice: resolved.customNegotiatedPrice ? true : undefined,
      specialQuotationId: resolved.specialQuotationId,
      discountAppliedLkr: resolved.discountAppliedLkr,
    });
  });

  const paymentCalc = computeWalkInPaymentState({
    subtotalLkr,
    discountLkr: params.discountLkr,
    amountEnteredLkr: params.amountPaidInputLkr,
    paymentMethod: params.paymentMethod,
  });

  const cleanPayRef = sanitizeSingleLine(params.paymentReference || '', 100);
  const cleanPayNotes = sanitizePlainText(params.paymentNotes || '', 400);
  const cleanSaleNotes = sanitizePlainText(params.saleNotes || '', 400);

  const initialPayEntryId = `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const paymentHistory: WalkInPaymentLogEntry[] =
    paymentCalc.amountPaidLkr > 0
      ? [
          stripUndefined({
            id: initialPayEntryId,
            amountLkr: paymentCalc.amountPaidLkr,
            paymentMethod: params.paymentMethod,
            referenceNumber: cleanPayRef || `${saleId}-P1`,
            notes: cleanPayNotes || 'Initial POS counter payment',
            recordedByEmail: actor.email,
            recordedAt: nowIso,
          }),
        ]
      : [];

  // Aggregate per-variation stock deltas per product for atomic stock deduction
  const aggregatedProducts = new Map<
    string,
    { product: Product; totalQty: number; deltas: VariantStockDeltaInput[] }
  >();
  for (const saleItem of saleItems) {
    const srcEntry = params.items.find((it) => it.product.id === saleItem.productId);
    const pid = toExactDocId(saleItem.productId) || toSafeId(saleItem.productId, 'prod');
    const qty = Math.max(1, Math.min(10000, Math.round(saleItem.quantity || 1)));
    const deltaEntry: VariantStockDeltaInput = {
      variantId: saleItem.variantId,
      variantLabel: saleItem.variantLabel,
      sku: saleItem.sku,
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

  const triggeredAlerts: Array<{
    name: string;
    sku: string;
    finalStock: number;
    status: 'low_stock' | 'out_of_stock';
  }> = [];

  try {
    await runTransaction(db, async (tx) => {
      const custRef = customerId ? doc(db, 'customers', customerId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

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
          allowNegativePreorder: false,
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
          tx.set(
            entry.invRef,
            stripUndefined({
              id: entry.pid,
              productId: entry.pid,
              sku: sanitizeSingleLine(resolvedSku, 64),
              productName: sanitizeSingleLine(resolvedName, 200),
              brand: sanitizeSingleLine(
                invData?.brand || prodData?.brand || entry.fallbackProd.brand || '',
                120
              ),
              category: sanitizeSingleLine(
                invData?.category ||
                  prodData?.mainCategoryLabel ||
                  entry.fallbackProd.mainCategoryLabel ||
                  '',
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
                Math.round(
                  prodData?.priceLkr ??
                    invData?.sellingPriceLkr ??
                    entry.fallbackProd.priceLkr ??
                    0
                )
              ),
              warehouseLocation:
                sanitizeSingleLine(invData?.warehouseLocation || 'Matara Main Warehouse', 120) ||
                'Matara Main Warehouse',
              batchCode: sanitizeSingleLine(invData?.batchCode ?? prodData?.lotCode ?? '', 80),
              expiryDate: sanitizeSingleLine(invData?.expiryDate ?? '', 40),
              supplierId: invData?.supplierId || '',
              supplierName: invData?.supplierName || '',
              status: invStatus,
              createdAt:
                entry.invSnap.exists() && invData?.createdAt ? invData.createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: false }
          );

          if (entry.prodSnap.exists()) {
            const prodUpdatePayload: Record<string, unknown> = {
              stockQuantity: clampedStock,
              availabilityStatus: prodStatus,
              updatedAt: serverTimestamp(),
            };
            if (varOutcome.variants.length > 0 && varOutcome.touchedVariantIds.length > 0) {
              prodUpdatePayload.variants = varOutcome.variants;
            }
            tx.update(entry.prodRef, prodUpdatePayload);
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
            reason: `Walk-in Office Sale ${saleId} (${customerName})`,
            referenceId: saleId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            createdAt: serverTimestamp(),
          });
        });
      }

      tx.set(
        doc(db, 'walkInSales', saleId),
        stripUndefined({
          saleId,
          channel: 'walk_in_office' as const,
          customerType: params.customerType,
          customerId,
          customerName,
          customerPhone,
          customerEmail,
          subtotalLkr: paymentCalc.subtotalLkr,
          discountLkr: paymentCalc.discountLkr,
          finalPayableLkr: paymentCalc.finalPayableLkr,
          amountPaidLkr: paymentCalc.amountPaidLkr,
          cashTenderedLkr: paymentCalc.cashTenderedLkr,
          changeDueLkr: paymentCalc.changeDueLkr,
          outstandingBalanceLkr: paymentCalc.outstandingBalanceLkr,
          paymentMethod: params.paymentMethod,
          paymentStatus: paymentCalc.paymentStatus,
          paymentReference: cleanPayRef,
          paymentNotes: cleanPayNotes,
          paymentHistory,
          saleStatus: 'completed' as const,
          itemCount,
          stockDeducted: true,
          items: saleItems,
          recordedByUid: actor.uid,
          recordedByEmail: actor.email,
          saleDate,
          notes: cleanSaleNotes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      tx.set(
        doc(db, 'salesTransactions', `tx_${saleId}`),
        stripUndefined({
          id: `tx_${saleId}`,
          orderId: saleId,
          customerName,
          amountLkr: paymentCalc.finalPayableLkr,
          paymentMethod: params.paymentMethod,
          paymentStatus: paymentCalc.paymentStatus,
          channel: 'walk_in_office',
          transactionDate: saleDate,
          referenceCode: cleanPayRef || saleId,
          recordedByEmail: actor.email,
          createdAt: serverTimestamp(),
        })
      );

      if (paymentCalc.amountPaidLkr > 0) {
        tx.set(
          doc(db, 'payments', initialPayEntryId),
          stripUndefined({
            id: initialPayEntryId,
            orderId: saleId,
            customerId,
            customerName,
            direction: 'inbound' as const,
            method: params.paymentMethod,
            amountLkr: paymentCalc.amountPaidLkr,
            status: 'verified' as const,
            referenceNumber: cleanPayRef || `${saleId}-P1`,
            notes: cleanPayNotes || `Walk-in Office POS payment (${paymentCalc.paymentStatus.replace('_', ' ')})`,
            verifiedByEmail: actor.email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (custRef && params.customerType === 'registered' && params.customer) {
        const prev = custSnap && custSnap.exists() ? (custSnap.data() as CustomerRecord) : params.customer;
        const nextTotalOrders = (prev.totalOrders || 0) + 1;
        const nextTotalSpent = (prev.totalSpentLkr || 0) + paymentCalc.finalPayableLkr;
        const nextWalkInOrders = (prev.walkInOrders || 0) + 1;
        const nextWalkInSpent = (prev.walkInSpentLkr || 0) + paymentCalc.finalPayableLkr;
        const nextOutstanding = (prev.outstandingBalanceLkr || 0) + paymentCalc.outstandingBalanceLkr;
        const nextSource: CustomerRecord['customerSource'] =
          prev.customerSource === 'website' || (prev.totalOrders || 0) > (prev.walkInOrders || 0)
            ? 'omnichannel'
            : 'walk_in';

        tx.set(
          custRef,
          stripUndefined({
            id: customerId,
            name: prev.name || customerName,
            email: prev.email ?? customerEmail ?? '',
            phone: prev.phone || customerPhone,
            normalizedMobile: prev.normalizedMobile || normalizeMobileKey(prev.phone || customerPhone),
            district: prev.district || 'Matara',
            city: prev.city || 'Matara',
            addressLine: prev.addressLine || '',
            totalOrders: nextTotalOrders,
            totalSpentLkr: nextTotalSpent,
            walkInOrders: nextWalkInOrders,
            walkInSpentLkr: nextWalkInSpent,
            outstandingBalanceLkr: nextOutstanding,
            customerSource: nextSource,
            customerClassification: prev.customerClassification,
            loyaltyTier:
              nextTotalSpent >= 75000 ? 'vip' : nextTotalSpent >= 25000 ? 'silver' : 'standard',
            notes: prev.notes || '',
            lastOrderAt: nowIso,
            createdAt: custSnap && custSnap.exists() ? custSnap.data().createdAt || serverTimestamp() : serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (const writeStock of pendingStockWrites) {
        writeStock();
      }
    });

    for (const alert of triggeredAlerts) {
      await createSystemNotification({
        title: alert.status === 'out_of_stock' ? 'Out of Stock Alert' : 'Low Stock Alert',
        message: `${alert.name} (${alert.sku}) is now ${alert.status.replace('_', ' ')} (${alert.finalStock} units remaining) after Walk-in Sale ${saleId}.`,
        category: 'stock',
        severity: alert.status === 'out_of_stock' ? 'critical' : 'warning',
        targetRole: 'all',
      });
    }

    await createSystemNotification({
      title: 'Walk-in Office Sale Completed',
      message: `${saleId} for ${customerName} — Rs. ${paymentCalc.finalPayableLkr.toLocaleString()} (${paymentCalc.paymentStatus.replace('_', ' ')}).`,
      category: 'order',
      severity: paymentCalc.outstandingBalanceLkr > 0 ? 'warning' : 'info',
      targetRole: 'all',
      linkHref: '/walk-in-history',
    });

    await writeAuditLog({
      actor,
      module: 'walkInSales',
      action: 'create',
      entityType: 'walkInSales',
      entityId: saleId,
      summary: `Completed Walk-in POS sale ${saleId} for ${customerName} (${params.customerType}): Payable Rs. ${paymentCalc.finalPayableLkr.toLocaleString()}, Paid Rs. ${paymentCalc.amountPaidLkr.toLocaleString()}, Balance Rs. ${paymentCalc.outstandingBalanceLkr.toLocaleString()}.`,
    });

    return {
      saleId,
      channel: 'walk_in_office',
      customerType: params.customerType,
      customerId,
      customerName,
      customerPhone,
      customerEmail,
      subtotalLkr: paymentCalc.subtotalLkr,
      discountLkr: paymentCalc.discountLkr,
      finalPayableLkr: paymentCalc.finalPayableLkr,
      amountPaidLkr: paymentCalc.amountPaidLkr,
      cashTenderedLkr: paymentCalc.cashTenderedLkr,
      changeDueLkr: paymentCalc.changeDueLkr,
      outstandingBalanceLkr: paymentCalc.outstandingBalanceLkr,
      paymentMethod: params.paymentMethod,
      paymentStatus: paymentCalc.paymentStatus,
      paymentReference: cleanPayRef,
      paymentNotes: cleanPayNotes,
      paymentHistory,
      saleStatus: 'completed',
      itemCount,
      stockDeducted: true,
      items: saleItems,
      recordedByUid: actor.uid,
      recordedByEmail: actor.email,
      saleDate,
      notes: cleanSaleNotes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `walkInSales/${saleId}`);
  }
}

export async function recordWalkInFollowUpPayment(
  params: {
    sale: WalkInSaleRecord;
    amountLkr: number;
    paymentMethod: WalkInPaymentMethod;
    referenceNumber?: string;
    notes?: string;
  },
  actor: ManagementActor
): Promise<WalkInSaleRecord> {
  if (actor.role !== 'owner' && actor.role !== 'director') {
    throw new Error('Only authorized Owner or Director accounts can settle walk-in balance payments.');
  }
  const safeSaleId = toExactDocId(params.sale.id || params.sale.saleId);
  if (!safeSaleId) {
    throw new Error('Walk-in sale ID is missing or invalid.');
  }
  const rawPay = Math.round(Number(params.amountLkr) || 0);
  if (rawPay <= 0) {
    throw new Error('Enter a settlement payment amount greater than zero.');
  }

  const saleRef = doc(db, 'walkInSales', safeSaleId);
  const txRef = doc(db, 'salesTransactions', `tx_${safeSaleId}`);
  const payId = `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  const cleanRef = sanitizeSingleLine(params.referenceNumber || '', 100) || `${safeSaleId}-SET-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const cleanNotes = sanitizePlainText(params.notes || '', 400);

  let updatedSale: WalkInSaleRecord | null = null;
  let appliedPayment = 0;

  try {
    await runTransaction(db, async (tx) => {
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) {
        throw new Error(`Walk-in sale ${safeSaleId} could not be found.`);
      }
      const liveSale = normalizeDoc<WalkInSaleRecord>(saleSnap.data(), saleSnap.id);
      if (liveSale.saleStatus === 'voided') {
        throw new Error('Cannot record payment on a voided sale.');
      }
      if ((liveSale.outstandingBalanceLkr || 0) <= 0) {
        throw new Error('This walk-in sale is already fully settled.');
      }

      appliedPayment = Math.min(liveSale.outstandingBalanceLkr, rawPay);
      const nextAmountPaid = liveSale.amountPaidLkr + appliedPayment;
      const nextOutstanding = Math.max(0, liveSale.finalPayableLkr - nextAmountPaid);
      const nextStatus: WalkInPaymentStatus =
        nextOutstanding === 0 ? 'paid' : nextAmountPaid > 0 ? 'partially_paid' : 'unpaid';

      const newEntry: WalkInPaymentLogEntry = stripUndefined({
        id: payId,
        amountLkr: appliedPayment,
        paymentMethod: params.paymentMethod,
        referenceNumber: cleanRef,
        notes: cleanNotes || 'Balance settlement payment',
        recordedByEmail: actor.email,
        recordedAt: nowIso,
      });

      const nextHistory = [...(liveSale.paymentHistory || []), newEntry];

      const txSnap = await tx.get(txRef);
      const custId =
        liveSale.customerType === 'registered' && liveSale.customerId
          ? toExactDocId(liveSale.customerId) || toSafeId(liveSale.customerId, 'cust')
          : '';
      const custRef = custId ? doc(db, 'customers', custId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      tx.update(saleRef, {
        amountPaidLkr: nextAmountPaid,
        outstandingBalanceLkr: nextOutstanding,
        paymentStatus: nextStatus,
        paymentHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });

      if (txSnap.exists()) {
        tx.update(txRef, {
          paymentStatus: nextStatus,
        });
      }

      tx.set(
        doc(db, 'payments', payId),
        stripUndefined({
          id: payId,
          orderId: safeSaleId,
          customerId: custId || undefined,
          customerName: liveSale.customerName,
          direction: 'inbound' as const,
          method: params.paymentMethod,
          amountLkr: appliedPayment,
          status: 'verified' as const,
          referenceNumber: cleanRef,
          notes: cleanNotes || `Walk-in balance settlement for ${safeSaleId}`,
          verifiedByEmail: actor.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      if (custRef && custSnap && custSnap.exists()) {
        const custData = custSnap.data() as CustomerRecord;
        const nextCustOutstanding = Math.max(
          0,
          (custData.outstandingBalanceLkr || 0) - appliedPayment
        );
        tx.update(custRef, {
          outstandingBalanceLkr: nextCustOutstanding,
          updatedAt: serverTimestamp(),
        });
      }

      updatedSale = {
        ...liveSale,
        amountPaidLkr: nextAmountPaid,
        outstandingBalanceLkr: nextOutstanding,
        paymentStatus: nextStatus,
        paymentHistory: nextHistory,
        updatedAt: nowIso,
      };
    });

    await writeAuditLog({
      actor,
      module: 'walkInSales',
      action: 'payment_settlement',
      entityType: 'walkInSales',
      entityId: safeSaleId,
      summary: `Recorded balance settlement of Rs. ${appliedPayment.toLocaleString()} on ${safeSaleId} (${params.paymentMethod}).`,
    });

    if (!updatedSale) {
      throw new Error('Unable to update walk-in sale record.');
    }
    return updatedSale;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `walkInSales/${safeSaleId}`);
  }
}

export function subscribeWalkInSales(
  callback: (items: WalkInSaleRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(collection(db, 'walkInSales'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<WalkInSaleRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(err instanceof Error ? err.message : 'Unable to load walk-in sales.');
    }
  );
}
