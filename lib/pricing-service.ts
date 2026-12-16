import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { normalizeDoc, stripUndefined, toSafeId } from './cms-service';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ManagementActor, writeAuditLog } from './management-service';
import {
  validateBulkTiers,
  validateQuotationReferenceConfig,
  validateSpecialPriceConfig,
  validateSpecialQuotationInput,
  validateVariantPricingOverrides,
  validateWholesaleConfig,
} from './pricing-utils';
import { sanitizePhone, sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  BulkPriceTier,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
  VariantPricingOverride,
} from './types';

export function subscribeProductPricingConfigs(
  callback: (items: ProductPricingConfig[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(collection(db, 'productPricing'), orderBy('updatedAt', 'desc'), limit(400));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const normalized = normalizeDoc<ProductPricingConfig>(d.data(), d.id);
        return {
          ...normalized,
          bulkTiers: Array.isArray(normalized.bulkTiers) ? normalized.bulkTiers : [],
          variantOverrides:
            normalized.variantOverrides && typeof normalized.variantOverrides === 'object'
              ? normalized.variantOverrides
              : undefined,
        };
      });
      callback(items);
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load product pricing configurations.'));
    }
  );
}

export function subscribeSpecialQuotations(
  callback: (items: SpecialQuotationPrice[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(collection(db, 'specialQuotations'), orderBy('updatedAt', 'desc'), limit(400));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<SpecialQuotationPrice>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load special quotation agreements.'));
    }
  );
}

function summarizePricingConfig(cfg?: Partial<ProductPricingConfig> | null): string {
  if (!cfg) return 'retail-only';
  const wPart = cfg.wholesaleEnabled
    ? `wholesale=Rs.${cfg.wholesalePriceLkr}/min:${cfg.wholesaleMinQty}`
    : 'wholesale=off';
  const bPart = cfg.bulkEnabled ? `bulk=${(cfg.bulkTiers || []).length}tiers` : 'bulk=off';
  const sPart = cfg.specialPriceEnabled
    ? `special=Rs.${cfg.specialPriceLkr || 0}${
        cfg.specialPriceStartDate || cfg.specialPriceEndDate
          ? `(${cfg.specialPriceStartDate || '*'}..${cfg.specialPriceEndDate || '*'})`
          : ''
      }`
    : 'special=off';
  const qPart = cfg.quotationEnabled
    ? `quoteRef=Rs.${cfg.quotationPriceLkr || 0}`
    : 'quoteRef=off';
  const vCount = cfg.variantOverrides ? Object.keys(cfg.variantOverrides).length : 0;
  const vPart = vCount > 0 ? `; varOverrides=${vCount}` : '';
  return `${wPart}; ${bPart}; ${sPart}; ${qPart}${vPart}`;
}

export async function saveProductPricingConfig(
  params: {
    product: Product;
    wholesaleEnabled: boolean;
    wholesalePriceLkr: number;
    wholesaleMinQty: number;
    bulkEnabled: boolean;
    bulkTiers: BulkPriceTier[];
    specialPriceEnabled?: boolean;
    specialPriceLkr?: number;
    specialPriceStartDate?: string;
    specialPriceEndDate?: string;
    specialPriceLabel?: string;
    quotationEnabled?: boolean;
    quotationPriceLkr?: number;
    quotationNotes?: string;
    variantOverrides?: Record<string, VariantPricingOverride>;
    notes?: string;
  },
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(params.product.id, 'prod');

  const wholesaleValidation = validateWholesaleConfig({
    wholesaleEnabled: params.wholesaleEnabled,
    wholesalePriceLkr: params.wholesalePriceLkr,
    wholesaleMinQty: params.wholesaleMinQty,
  });
  if (!wholesaleValidation.valid) {
    throw new Error(wholesaleValidation.errors[0]);
  }

  const bulkValidation = validateBulkTiers(params.bulkTiers, params.bulkEnabled);
  if (!bulkValidation.valid) {
    throw new Error(bulkValidation.errors[0]);
  }

  const specialValidation = validateSpecialPriceConfig({
    specialPriceEnabled: params.specialPriceEnabled,
    specialPriceLkr: params.specialPriceLkr,
    specialPriceStartDate: params.specialPriceStartDate,
    specialPriceEndDate: params.specialPriceEndDate,
    specialPriceLabel: params.specialPriceLabel,
  });
  if (!specialValidation.valid) {
    throw new Error(specialValidation.errors[0]);
  }

  const quotationValidation = validateQuotationReferenceConfig({
    quotationEnabled: params.quotationEnabled,
    quotationPriceLkr: params.quotationPriceLkr,
    quotationNotes: params.quotationNotes,
  });
  if (!quotationValidation.valid) {
    throw new Error(quotationValidation.errors[0]);
  }

  const variantValidation = validateVariantPricingOverrides(params.variantOverrides);
  if (!variantValidation.valid) {
    throw new Error(variantValidation.errors[0]);
  }

  const refDoc = doc(db, 'productPricing', safeId);

  try {
    const prevSnap = await getDoc(refDoc);
    const prevData = prevSnap.exists() ? (prevSnap.data() as ProductPricingConfig) : null;
    const hasVariantOverrides = Object.keys(variantValidation.normalizedOverrides).length > 0;

    const payload = stripUndefined({
      id: safeId,
      productId: safeId,
      productSku: sanitizeSingleLine(params.product.sku || safeId.toUpperCase(), 64),
      productName: sanitizeSingleLine(params.product.name, 200),
      wholesaleEnabled: Boolean(params.wholesaleEnabled),
      wholesalePriceLkr: wholesaleValidation.normalizedPrice,
      wholesaleMinQty: wholesaleValidation.normalizedMinQty,
      bulkEnabled: Boolean(params.bulkEnabled),
      bulkTiers: bulkValidation.normalizedTiers,
      specialPriceEnabled: specialValidation.normalized.specialPriceEnabled,
      specialPriceLkr: specialValidation.normalized.specialPriceLkr,
      specialPriceStartDate: specialValidation.normalized.specialPriceStartDate,
      specialPriceEndDate: specialValidation.normalized.specialPriceEndDate,
      specialPriceLabel: specialValidation.normalized.specialPriceLabel
        ? sanitizeSingleLine(specialValidation.normalized.specialPriceLabel, 80)
        : undefined,
      quotationEnabled: quotationValidation.normalized.quotationEnabled,
      quotationPriceLkr: quotationValidation.normalized.quotationPriceLkr,
      quotationNotes: quotationValidation.normalized.quotationNotes
        ? sanitizePlainText(quotationValidation.normalized.quotationNotes, 400)
        : undefined,
      variantOverrides: hasVariantOverrides ? variantValidation.normalizedOverrides : undefined,
      notes: sanitizePlainText(params.notes || '', 500),
      updatedByUid: actor.uid,
      updatedByEmail: sanitizeSingleLine(actor.email, 160),
      createdAt: prevSnap.exists() && prevData?.createdAt ? prevData.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(refDoc, payload, { merge: false });

    const nextSummary = summarizePricingConfig({
      wholesaleEnabled: Boolean(params.wholesaleEnabled),
      wholesalePriceLkr: wholesaleValidation.normalizedPrice,
      wholesaleMinQty: wholesaleValidation.normalizedMinQty,
      bulkEnabled: Boolean(params.bulkEnabled),
      bulkTiers: bulkValidation.normalizedTiers,
      specialPriceEnabled: specialValidation.normalized.specialPriceEnabled,
      specialPriceLkr: specialValidation.normalized.specialPriceLkr,
      specialPriceStartDate: specialValidation.normalized.specialPriceStartDate,
      specialPriceEndDate: specialValidation.normalized.specialPriceEndDate,
      quotationEnabled: quotationValidation.normalized.quotationEnabled,
      quotationPriceLkr: quotationValidation.normalized.quotationPriceLkr,
      variantOverrides: hasVariantOverrides ? variantValidation.normalizedOverrides : undefined,
    });

    await writeAuditLog({
      actor,
      module: 'pricing',
      action: prevSnap.exists() ? 'update' : 'create',
      entityType: 'productPricing',
      entityId: safeId,
      summary: `${prevSnap.exists() ? 'Updated' : 'Configured'} 5-tier pricing for "${params.product.name}" (Retail Rs. ${Math.round(params.product.priceLkr).toLocaleString()} untouched; ${nextSummary}).`,
      previousValues: prevData ? summarizePricingConfig(prevData) : 'retail-only',
      updatedValues: nextSummary,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `productPricing/${safeId}`);
  }
}

export async function saveSpecialQuotationPrice(
  params: {
    id?: string;
    product: Product;
    variantId?: string;
    variantLabel?: string;
    customerId?: string;
    customerName: string;
    customerEmail?: string;
    customerPhone?: string;
    arrangementLabel: string;
    unitPriceLkr: number;
    minQty: number;
    validFrom?: string;
    validUntil?: string;
    active: boolean;
    notes?: string;
  },
  actor: ManagementActor
): Promise<void> {
  const validation = validateSpecialQuotationInput({
    productId: params.product.id,
    variantId: params.variantId,
    variantLabel: params.variantLabel,
    customerName: params.customerName,
    arrangementLabel: params.arrangementLabel,
    customerId: params.customerId,
    customerEmail: params.customerEmail,
    customerPhone: params.customerPhone,
    unitPriceLkr: params.unitPriceLkr,
    minQty: params.minQty,
    validFrom: params.validFrom,
    validUntil: params.validUntil,
    active: params.active,
    notes: params.notes,
  });
  if (!validation.valid) {
    throw new Error(validation.errors[0]);
  }

  const norm = validation.normalized;
  const safeId = params.id
    ? toSafeId(params.id, 'sq')
    : `sq_${toSafeId(params.product.id, 'p').slice(0, 20)}_${Date.now().toString(36)}`;
  const refDoc = doc(db, 'specialQuotations', safeId);

  try {
    const prevSnap = await getDoc(refDoc);
    const prevData = prevSnap.exists() ? (prevSnap.data() as SpecialQuotationPrice) : null;

    const payload = stripUndefined({
      id: safeId,
      productId: toSafeId(params.product.id, 'prod'),
      productSku: sanitizeSingleLine(params.product.sku || params.product.id.toUpperCase(), 64),
      productName: sanitizeSingleLine(params.product.name, 200),
      variantId: norm.variantId ? sanitizeSingleLine(norm.variantId, 80) : undefined,
      variantLabel: norm.variantLabel ? sanitizeSingleLine(norm.variantLabel, 120) : undefined,
      customerId: norm.customerId ? sanitizeSingleLine(norm.customerId, 128) : undefined,
      customerName: sanitizeSingleLine(norm.customerName, 120),
      customerEmail: norm.customerEmail ? sanitizeSingleLine(norm.customerEmail, 160) : undefined,
      customerPhone: norm.customerPhone ? sanitizePhone(norm.customerPhone).slice(0, 40) : undefined,
      arrangementLabel: sanitizeSingleLine(norm.arrangementLabel, 120),
      unitPriceLkr: norm.unitPriceLkr,
      minQty: norm.minQty,
      validFrom: norm.validFrom || undefined,
      validUntil: norm.validUntil || undefined,
      active: norm.active,
      notes: norm.notes ? sanitizePlainText(norm.notes, 400) : undefined,
      createdByUid: prevData?.createdByUid || actor.uid,
      createdByEmail: prevData?.createdByEmail || sanitizeSingleLine(actor.email, 160),
      updatedByUid: actor.uid,
      updatedByEmail: sanitizeSingleLine(actor.email, 160),
      createdAt: prevSnap.exists() && prevData?.createdAt ? prevData.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(refDoc, payload, { merge: false });

    const varTag = norm.variantLabel ? ` [${norm.variantLabel}]` : '';
    const nextStr = `price=Rs.${norm.unitPriceLkr}, min=${norm.minQty}, active=${norm.active}, target=${norm.customerName}${varTag}`;
    await writeAuditLog({
      actor,
      module: 'pricing',
      action: prevSnap.exists() ? 'update' : 'create',
      entityType: 'specialQuotations',
      entityId: safeId,
      summary: `${prevSnap.exists() ? 'Updated' : 'Created'} special quotation for "${params.product.name}"${varTag} (${norm.arrangementLabel}: Rs. ${norm.unitPriceLkr.toLocaleString()}, min ${norm.minQty}).`,
      previousValues: prevData
        ? `price=Rs.${prevData.unitPriceLkr}, min=${prevData.minQty}, active=${prevData.active}`
        : undefined,
      updatedValues: nextStr,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `specialQuotations/${safeId}`);
  }
}

export async function toggleSpecialQuotationActive(
  quote: SpecialQuotationPrice,
  nextActive: boolean,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(quote.id, 'sq');
  try {
    await updateDoc(doc(db, 'specialQuotations', safeId), {
      active: Boolean(nextActive),
      updatedByUid: actor.uid,
      updatedByEmail: sanitizeSingleLine(actor.email, 160),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actor,
      module: 'pricing',
      action: nextActive ? 'activate' : 'deactivate',
      entityType: 'specialQuotations',
      entityId: safeId,
      summary: `${nextActive ? 'Activated' : 'Deactivated'} special quotation "${quote.arrangementLabel}" for ${quote.productName}.`,
      previousValues: `active=${quote.active}`,
      updatedValues: `active=${nextActive}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `specialQuotations/${safeId}`);
  }
}

export async function deleteSpecialQuotationPrice(
  quote: SpecialQuotationPrice,
  actor: ManagementActor
): Promise<void> {
  const safeId = toSafeId(quote.id, 'sq');
  try {
    await deleteDoc(doc(db, 'specialQuotations', safeId));
    await writeAuditLog({
      actor,
      module: 'pricing',
      action: 'delete',
      entityType: 'specialQuotations',
      entityId: safeId,
      summary: `Deleted special quotation "${quote.arrangementLabel}" for ${quote.productName} (was Rs. ${quote.unitPriceLkr.toLocaleString()}).`,
      previousValues: `price=Rs.${quote.unitPriceLkr}, target=${quote.customerName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `specialQuotations/${safeId}`);
  }
}
