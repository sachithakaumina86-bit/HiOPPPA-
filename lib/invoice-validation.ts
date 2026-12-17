import { isValidEmail, isValidPhone, sanitizePhone, sanitizePlainText, sanitizeSingleLine } from './security';
import {
  InvoiceCustomerSnapshot,
  InvoiceCustomerSource,
  InvoiceItemRecord,
  InvoiceItemType,
  InvoiceRecord,
  InvoiceStatus,
  PricingRequestMode,
  PricingType,
  ProductVariantAttribute,
} from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LINE_ITEMS = 50;

const GUEST_CUSTOMER_SENTINEL_IDS = new Set([
  'guest_session',
  'guest',
  'guest_customer',
  'anonymous',
  'walkin_guest',
]);

export function isGuestCustomerIdentifier(rawId: unknown): boolean {
  if (typeof rawId !== 'string') return false;
  const normalized = sanitizeSingleLine(rawId, 128).toLowerCase();
  if (!normalized) return false;
  return (
    GUEST_CUSTOMER_SENTINEL_IDS.has(normalized) ||
    normalized.startsWith('guest_session_')
  );
}

export function normalizeRegisteredCustomerId(rawId: unknown): string | undefined {
  if (typeof rawId !== 'string') return undefined;
  const cleaned = sanitizeSingleLine(rawId, 128);
  if (!cleaned || isGuestCustomerIdentifier(cleaned)) {
    return undefined;
  }
  return cleaned;
}

export const INVOICE_CUSTOMER_SOURCES = [
  'Facebook',
  'Instagram',
  'YouTube',
  'WhatsApp',
  'OMS',
] as const;

export function normalizeInvoiceCustomerSource(
  raw: unknown
): InvoiceCustomerSource | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = INVOICE_CUSTOMER_SOURCES.find(
    (opt) => opt.toLowerCase() === trimmed.toLowerCase()
  );
  return match;
}

export type InvoicePaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'online_payment';

export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

export function normalizeInvoicePrefix(rawPrefix?: string): string {
  const cleaned = sanitizeSingleLine(rawPrefix || '', 16)
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return 'HI-INV-';
  return cleaned.endsWith('-') ? cleaned : `${cleaned}-`;
}

export function formatSequentialInvoiceNumber(prefix: string | undefined, sequenceNumber: number): string {
  const normalizedPrefix = normalizeInvoicePrefix(prefix);
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `${normalizedPrefix}${String(safeSeq).padStart(6, '0')}`;
}

export function generateDraftInvoiceNumber(referenceDate?: Date): string {
  const d = referenceDate || new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `HI-DRAFT-${ymd}-${suffix}`;
}

export function isValidIsoDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value.trim())) return false;
  const trimmed = value.trim();
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export interface InvoiceValidationInput {
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency?: string;
  referenceCode?: string;
  linkedOrderId?: string;
  linkedWalkInSaleId?: string;
  customerSource?: InvoiceCustomerSource | string;
  customerId?: string;
  customerSnapshot: {
    customerId?: string;
    customerType?: 'registered' | 'manual';
    name: string;
    companyName?: string;
    phone: string;
    email?: string;
    addressLine?: string;
    city?: string;
    district?: string;
    taxId?: string;
  };
  items: Array<{
    id?: string;
    itemType: InvoiceItemType;
    productId?: string;
    sku?: string;
    title: string;
    description?: string;
    variantId?: string;
    variantLabel?: string;
    variantAttributes?: ProductVariantAttribute[];
    unitPriceLkr: number;
    quantity: number;
    lineDiscountLkr?: number;
    pricingType?: PricingRequestMode;
    pricingTierLabel?: string;
    specialQuotationId?: string;
    customNegotiatedUnitPriceLkr?: number;
    eligibilityReason?: string;
    customNegotiatedPrice?: boolean;
  }>;
  invoiceDiscountType: 'fixed' | 'percentage';
  invoiceDiscountValue: number;
  taxRatePercent: number;
  additionalChargeLkr: number;
  notes?: string;
  termsAndConditions?: string;
}

export interface ComputedInvoiceData {
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency: string;
  referenceCode?: string;
  linkedOrderId?: string;
  linkedWalkInSaleId?: string;
  customerSource?: InvoiceCustomerSource;
  customerId?: string;
  customerSnapshot: InvoiceCustomerSnapshot;
  items: InvoiceItemRecord[];
  itemCount: number;
  subtotalLkr: number;
  lineDiscountTotalLkr: number;
  invoiceDiscountType: 'fixed' | 'percentage';
  invoiceDiscountValue: number;
  invoiceDiscountAmountLkr: number;
  taxRatePercent: number;
  taxAmountLkr: number;
  additionalChargeLkr: number;
  grandTotalLkr: number;
  notes?: string;
  termsAndConditions?: string;
}

export type InvoiceValidationOutcome =
  | { valid: true; data: ComputedInvoiceData }
  | { valid: false; errors: string[] };

export function validateAndComputeInvoice(input: InvoiceValidationInput): InvoiceValidationOutcome {
  const errors: string[] = [];

  const issueDate = sanitizeSingleLine(input.issueDate, 20);
  const dueDate = sanitizeSingleLine(input.dueDate, 20);
  if (!isValidIsoDateString(issueDate)) {
    errors.push('Issue date must be a valid YYYY-MM-DD date.');
  }
  if (!isValidIsoDateString(dueDate)) {
    errors.push('Due date must be a valid YYYY-MM-DD date.');
  }
  if (isValidIsoDateString(issueDate) && isValidIsoDateString(dueDate) && dueDate < issueDate) {
    errors.push('Due date cannot be earlier than the invoice issue date.');
  }

  const paymentTerms = sanitizeSingleLine(input.paymentTerms || 'Due on Receipt', 120) || 'Due on Receipt';
  const currency = sanitizeSingleLine(input.currency || 'LKR', 12).toUpperCase() || 'LKR';
  const referenceCode = sanitizeSingleLine(input.referenceCode || '', 80) || undefined;
  const linkedOrderId = sanitizeSingleLine(input.linkedOrderId || '', 120) || undefined;
  const linkedWalkInSaleId = sanitizeSingleLine(input.linkedWalkInSaleId || '', 120) || undefined;
  const rawCustomerSource =
    typeof input.customerSource === 'string' ? input.customerSource.trim() : '';
  const customerSource = normalizeInvoiceCustomerSource(rawCustomerSource);
  if (rawCustomerSource && !customerSource) {
    errors.push(
      'Customer source must be one of: Facebook, Instagram, YouTube, WhatsApp, or OMS.'
    );
  }

  const rawCustomer = input.customerSnapshot || { name: '', phone: '' };
  const customerId = normalizeRegisteredCustomerId(
    input.customerId || rawCustomer.customerId
  );
  const customerType: 'registered' | 'manual' =
    rawCustomer.customerType === 'registered' && Boolean(customerId)
      ? 'registered'
      : 'manual';
  const custName = sanitizeSingleLine(rawCustomer.name, 140);
  const custPhone = sanitizePhone(rawCustomer.phone);
  const custEmail = sanitizeSingleLine(rawCustomer.email || '', 254).toLowerCase();

  if (custName.length < 2) {
    errors.push('Customer name is required and must be at least 2 characters.');
  }
  if (!isValidPhone(custPhone)) {
    errors.push('Customer contact phone number must contain 7 to 15 digits.');
  }
  if (custEmail && !isValidEmail(custEmail)) {
    errors.push('Customer email address format is invalid.');
  }

  const customerSnapshot: InvoiceCustomerSnapshot = {
    ...(customerId ? { customerId } : {}),
    customerType,
    name: custName,
    ...(sanitizeSingleLine(rawCustomer.companyName || '', 160)
      ? { companyName: sanitizeSingleLine(rawCustomer.companyName || '', 160) }
      : {}),
    phone: custPhone,
    ...(custEmail ? { email: custEmail } : {}),
    ...(sanitizePlainText(rawCustomer.addressLine || '', 300)
      ? { addressLine: sanitizePlainText(rawCustomer.addressLine || '', 300) }
      : {}),
    ...(sanitizeSingleLine(rawCustomer.city || '', 80)
      ? { city: sanitizeSingleLine(rawCustomer.city || '', 80) }
      : {}),
    ...(sanitizeSingleLine(rawCustomer.district || '', 80)
      ? { district: sanitizeSingleLine(rawCustomer.district || '', 80) }
      : {}),
    ...(sanitizeSingleLine(rawCustomer.taxId || '', 60)
      ? { taxId: sanitizeSingleLine(rawCustomer.taxId || '', 60) }
      : {}),
  };

  const rawItems = Array.isArray(input.items) ? input.items : [];
  if (rawItems.length === 0) {
    errors.push('Add at least one invoice line item before saving or finalising.');
  } else if (rawItems.length > MAX_LINE_ITEMS) {
    errors.push(`An invoice cannot contain more than ${MAX_LINE_ITEMS} line items.`);
  }

  const normalizedItems: InvoiceItemRecord[] = [];
  let subtotalMinor = 0;
  let lineDiscountTotalMinor = 0;

  rawItems.forEach((rawItem, idx) => {
    const rowLabel = `Item #${idx + 1}`;
    const itemType: InvoiceItemType =
      rawItem.itemType === 'erp_product' ? 'erp_product' : 'manual_item';
    const title = sanitizeSingleLine(rawItem.title, 180);
    const description = sanitizePlainText(rawItem.description || '', 500) || undefined;
    const variantLabel = sanitizeSingleLine(rawItem.variantLabel || '', 100) || undefined;
    const productId = sanitizeSingleLine(rawItem.productId || '', 120) || undefined;
    const sku = sanitizeSingleLine(rawItem.sku || '', 80) || undefined;

    if (!title) {
      errors.push(`${rowLabel}: Item title is required.`);
    }
    if (itemType === 'erp_product' && !productId) {
      errors.push(`${rowLabel}: ERP product items must reference a valid product ID.`);
    }

    const qtyNum = Number(rawItem.quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > 100_000) {
      errors.push(`${rowLabel}: Quantity must be greater than 0 and at most 100,000.`);
    }

    const unitPriceNum = Number(rawItem.unitPriceLkr);
    if (!Number.isFinite(unitPriceNum) || unitPriceNum < 0 || unitPriceNum > 100_000_000) {
      errors.push(`${rowLabel}: Unit price must be a non-negative amount.`);
    }

    const lineDiscountNum = Number(rawItem.lineDiscountLkr ?? 0);
    if (!Number.isFinite(lineDiscountNum) || lineDiscountNum < 0) {
      errors.push(`${rowLabel}: Line discount cannot be negative.`);
    }

    const safeQty = Number.isFinite(qtyNum) && qtyNum > 0 ? Math.round(qtyNum * 1000) / 1000 : 0;
    const unitPriceMinor = Number.isFinite(unitPriceNum) && unitPriceNum >= 0 ? toMinorUnits(unitPriceNum) : 0;
    const lineGrossMinor = Math.round(unitPriceMinor * safeQty);
    const lineDiscMinor =
      Number.isFinite(lineDiscountNum) && lineDiscountNum >= 0 ? toMinorUnits(lineDiscountNum) : 0;

    if (lineDiscMinor > lineGrossMinor) {
      errors.push(`${rowLabel}: Line discount cannot exceed the line gross total.`);
    }

    const clampedDiscMinor = Math.min(lineDiscMinor, lineGrossMinor);
    const lineTotalMinor = Math.max(0, lineGrossMinor - clampedDiscMinor);

    subtotalMinor += lineTotalMinor;
    lineDiscountTotalMinor += clampedDiscMinor;

    const itemId = sanitizeSingleLine(rawItem.id || `item_${idx + 1}`, 80) || `item_${idx + 1}`;
    const variantId = sanitizeSingleLine(rawItem.variantId || '', 80) || undefined;
    const variantAttributes = Array.isArray(rawItem.variantAttributes)
      ? rawItem.variantAttributes
          .map((attr) => ({
            name: sanitizeSingleLine(attr?.name || '', 60),
            value: sanitizeSingleLine(attr?.value || '', 80),
          }))
          .filter((attr) => attr.name && attr.value)
          .slice(0, 12)
      : undefined;

    normalizedItems.push({
      id: itemId,
      itemType,
      ...(productId ? { productId } : {}),
      ...(sku ? { sku } : {}),
      title: title || `Line Item ${idx + 1}`,
      ...(description ? { description } : {}),
      ...(variantId ? { variantId } : {}),
      ...(variantLabel ? { variantLabel } : {}),
      ...(variantAttributes && variantAttributes.length > 0 ? { variantAttributes } : {}),
      unitPriceLkr: fromMinorUnits(unitPriceMinor),
      quantity: safeQty,
      lineDiscountLkr: fromMinorUnits(clampedDiscMinor),
      lineTotalLkr: fromMinorUnits(lineTotalMinor),
      ...(rawItem.pricingType && rawItem.pricingType !== 'auto'
        ? { pricingType: rawItem.pricingType as PricingType }
        : {}),
      ...(rawItem.pricingTierLabel
        ? { pricingTierLabel: sanitizeSingleLine(rawItem.pricingTierLabel, 120) }
        : {}),
      ...(rawItem.specialQuotationId
        ? { specialQuotationId: sanitizeSingleLine(rawItem.specialQuotationId, 120) }
        : {}),
      ...(rawItem.eligibilityReason
        ? { eligibilityReason: sanitizeSingleLine(rawItem.eligibilityReason, 200) }
        : {}),
      ...(rawItem.customNegotiatedPrice ? { customNegotiatedPrice: true } : {}),
    });
  });

  const invoiceDiscountType: 'fixed' | 'percentage' =
    input.invoiceDiscountType === 'percentage' ? 'percentage' : 'fixed';
  const rawDiscVal = Number(input.invoiceDiscountValue ?? 0);
  if (!Number.isFinite(rawDiscVal) || rawDiscVal < 0) {
    errors.push('Invoice discount value cannot be negative.');
  }

  let invoiceDiscountMinor = 0;
  let normalizedDiscVal = 0;

  if (invoiceDiscountType === 'percentage') {
    if (Number.isFinite(rawDiscVal) && rawDiscVal > 100) {
      errors.push('Percentage invoice discount cannot exceed 100%.');
    }
    const clampedPct = Number.isFinite(rawDiscVal) ? Math.min(100, Math.max(0, rawDiscVal)) : 0;
    normalizedDiscVal = Math.round(clampedPct * 100) / 100;
    invoiceDiscountMinor = Math.round((subtotalMinor * normalizedDiscVal) / 100);
  } else {
    const fixedMinor = Number.isFinite(rawDiscVal) && rawDiscVal >= 0 ? toMinorUnits(rawDiscVal) : 0;
    if (fixedMinor > subtotalMinor && subtotalMinor > 0) {
      errors.push('Fixed invoice discount cannot exceed the invoice subtotal.');
    }
    invoiceDiscountMinor = Math.min(subtotalMinor, fixedMinor);
    normalizedDiscVal = fromMinorUnits(fixedMinor);
  }

  const taxableMinor = Math.max(0, subtotalMinor - invoiceDiscountMinor);

  const rawTaxRate = Number(input.taxRatePercent ?? 0);
  if (!Number.isFinite(rawTaxRate) || rawTaxRate < 0 || rawTaxRate > 100) {
    errors.push('Tax rate percentage must be between 0% and 100%.');
  }
  const taxRatePercent =
    Number.isFinite(rawTaxRate) ? Math.min(100, Math.max(0, Math.round(rawTaxRate * 100) / 100)) : 0;
  const taxAmountMinor = Math.round((taxableMinor * taxRatePercent) / 100);

  const rawAdditional = Number(input.additionalChargeLkr ?? 0);
  if (!Number.isFinite(rawAdditional) || rawAdditional < 0 || rawAdditional > 100_000_000) {
    errors.push('Additional charges must be zero or a positive amount.');
  }
  const additionalChargeMinor =
    Number.isFinite(rawAdditional) && rawAdditional >= 0 ? toMinorUnits(rawAdditional) : 0;

  const grandTotalMinor = taxableMinor + taxAmountMinor + additionalChargeMinor;

  if (errors.length > 0) {
    return { valid: false, errors: Array.from(new Set(errors)) };
  }

  const notes = sanitizePlainText(input.notes || '', 2000) || undefined;
  const termsAndConditions =
    sanitizePlainText(input.termsAndConditions || '', 2500) || undefined;

  return {
    valid: true,
    data: {
      issueDate,
      dueDate,
      paymentTerms,
      currency,
      ...(referenceCode ? { referenceCode } : {}),
      ...(linkedOrderId ? { linkedOrderId } : {}),
      ...(linkedWalkInSaleId ? { linkedWalkInSaleId } : {}),
      ...(customerSource ? { customerSource } : {}),
      ...(customerId ? { customerId } : {}),
      customerSnapshot,
      items: normalizedItems,
      itemCount: normalizedItems.length,
      subtotalLkr: fromMinorUnits(subtotalMinor),
      lineDiscountTotalLkr: fromMinorUnits(lineDiscountTotalMinor),
      invoiceDiscountType,
      invoiceDiscountValue: normalizedDiscVal,
      invoiceDiscountAmountLkr: fromMinorUnits(invoiceDiscountMinor),
      taxRatePercent,
      taxAmountLkr: fromMinorUnits(taxAmountMinor),
      additionalChargeLkr: fromMinorUnits(additionalChargeMinor),
      grandTotalLkr: fromMinorUnits(grandTotalMinor),
      ...(notes ? { notes } : {}),
      ...(termsAndConditions ? { termsAndConditions } : {}),
    },
  };
}

export function getInvoiceAmountPaid(inv: Pick<InvoiceRecord, 'amountPaidLkr'>): number {
  const raw = Number(inv.amountPaidLkr ?? 0);
  return Number.isFinite(raw) && raw > 0 ? fromMinorUnits(toMinorUnits(raw)) : 0;
}

export function getInvoiceOutstandingBalance(
  inv: Pick<InvoiceRecord, 'status' | 'grandTotalLkr' | 'amountPaidLkr' | 'outstandingBalanceLkr'>
): number {
  if (inv.status === 'draft' || inv.status === 'cancelled') {
    return 0;
  }
  const grandMinor = Math.max(0, toMinorUnits(Number(inv.grandTotalLkr || 0)));
  const paidMinor = Math.max(0, toMinorUnits(getInvoiceAmountPaid(inv)));
  if (typeof inv.outstandingBalanceLkr === 'number' && Number.isFinite(inv.outstandingBalanceLkr)) {
    const storedMinor = Math.max(0, toMinorUnits(inv.outstandingBalanceLkr));
    // Guard against stale legacy discrepancy by keeping consistency with grandTotal - paid when possible
    return fromMinorUnits(Math.min(grandMinor, storedMinor));
  }
  return fromMinorUnits(Math.max(0, grandMinor - paidMinor));
}

export function isInvoiceOverdue(
  inv: Pick<InvoiceRecord, 'status' | 'dueDate' | 'grandTotalLkr' | 'amountPaidLkr' | 'outstandingBalanceLkr'>,
  todayIso?: string
): boolean {
  if (inv.status === 'draft' || inv.status === 'paid' || inv.status === 'cancelled') {
    return false;
  }
  const outstanding = getInvoiceOutstandingBalance(inv);
  if (outstanding <= 0) return false;
  if (!inv.dueDate || !isValidIsoDateString(inv.dueDate)) return false;
  const cmpDate = todayIso && isValidIsoDateString(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
  return inv.dueDate < cmpDate;
}

export function computePostPaymentInvoiceState(params: {
  grandTotalLkr: number;
  currentAmountPaidLkr: number;
  paymentDeltaLkr: number;
  wasSentPreviously: boolean;
}): {
  amountPaidLkr: number;
  outstandingBalanceLkr: number;
  nextStatus: Exclude<InvoiceStatus, 'draft' | 'cancelled'>;
} {
  const grandMinor = Math.max(0, toMinorUnits(params.grandTotalLkr));
  const currentMinor = Math.max(0, toMinorUnits(params.currentAmountPaidLkr));
  const deltaMinor = toMinorUnits(params.paymentDeltaLkr);
  const nextPaidMinor = Math.max(0, Math.min(grandMinor, currentMinor + deltaMinor));
  const nextOutstandingMinor = Math.max(0, grandMinor - nextPaidMinor);

  let nextStatus: Exclude<InvoiceStatus, 'draft' | 'cancelled'>;
  if (nextOutstandingMinor === 0 && grandMinor > 0) {
    nextStatus = 'paid';
  } else if (nextOutstandingMinor === 0 && grandMinor === 0 && deltaMinor > 0) {
    nextStatus = 'paid';
  } else if (nextPaidMinor > 0) {
    nextStatus = 'partially_paid';
  } else {
    nextStatus = params.wasSentPreviously ? 'sent' : 'issued';
  }

  return {
    amountPaidLkr: fromMinorUnits(nextPaidMinor),
    outstandingBalanceLkr: fromMinorUnits(nextOutstandingMinor),
    nextStatus,
  };
}

export interface InvoicePaymentValidationInput {
  amountLkr: number;
  method: InvoicePaymentMethod;
  paymentDate: string;
  referenceNumber?: string;
  notes?: string;
  outstandingBalanceLkr: number;
}

export function validateInvoicePaymentInput(
  input: InvoicePaymentValidationInput
):
  | {
      valid: true;
      data: {
        amountLkr: number;
        method: InvoicePaymentMethod;
        paymentDate: string;
        referenceNumber: string;
        notes?: string;
      };
    }
  | { valid: false; error: string } {
  const allowedMethods: InvoicePaymentMethod[] = [
    'cash',
    'bank_transfer',
    'card',
    'online_payment',
  ];
  const method = allowedMethods.includes(input.method) ? input.method : null;
  if (!method) {
    return { valid: false, error: 'Select a valid payment method.' };
  }

  const paymentDate = sanitizeSingleLine(input.paymentDate || '', 20);
  if (!isValidIsoDateString(paymentDate)) {
    return { valid: false, error: 'Payment date must be a valid YYYY-MM-DD date.' };
  }

  const amountMinor = toMinorUnits(Number(input.amountLkr || 0));
  const outstandingMinor = toMinorUnits(Math.max(0, Number(input.outstandingBalanceLkr || 0)));

  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return { valid: false, error: 'Payment amount must be greater than zero.' };
  }
  if (outstandingMinor <= 0) {
    return { valid: false, error: 'This invoice has no remaining balance due.' };
  }
  if (amountMinor > outstandingMinor) {
    return {
      valid: false,
      error: `Payment amount (${fromMinorUnits(amountMinor).toFixed(2)}) cannot exceed the outstanding balance (${fromMinorUnits(outstandingMinor).toFixed(2)}).`,
    };
  }

  const refClean = sanitizeSingleLine(input.referenceNumber || '', 100);
  if ((method === 'bank_transfer' || method === 'online_payment' || method === 'card') && refClean.length < 2) {
    return {
      valid: false,
      error: 'Enter a transaction or slip reference number for non-cash payments.',
    };
  }

  const fallbackRef = `CASH-${paymentDate.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const notes = sanitizePlainText(input.notes || '', 400) || undefined;

  return {
    valid: true,
    data: {
      amountLkr: fromMinorUnits(amountMinor),
      method,
      paymentDate,
      referenceNumber: refClean || fallbackRef,
      ...(notes ? { notes } : {}),
    },
  };
}

export function generateReceiptNumber(referenceDate?: Date): string {
  const d = referenceDate || new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `HI-RCP-${ymd}-${suffix}`;
}

export function formatInvoicePaymentMethodLabel(method?: string): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'card':
      return 'Card Payment';
    case 'online_payment':
      return 'Online Payment';
    case 'cod':
      return 'Cash on Delivery';
    default:
      return 'Other';
  }
}

export function formatInvoiceStatusLabel(status: InvoiceStatus, overdue = false): string {
  if (overdue && status !== 'paid' && status !== 'cancelled' && status !== 'draft') {
    return status === 'partially_paid' ? 'Overdue (Partial)' : 'Overdue';
  }
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'issued':
      return 'Issued';
    case 'sent':
      return 'Sent';
    case 'partially_paid':
      return 'Partially Paid';
    case 'paid':
      return 'Paid';
    case 'cancelled':
      return 'Cancelled';
    default:
      return String(status);
  }
}

