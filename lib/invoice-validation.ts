import { isValidEmail, isValidPhone, sanitizePhone, sanitizePlainText, sanitizeSingleLine } from './security';
import {
  InvoiceCustomerSnapshot,
  InvoiceItemRecord,
  InvoiceItemType,
  PricingType,
} from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LINE_ITEMS = 50;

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
    variantLabel?: string;
    unitPriceLkr: number;
    quantity: number;
    lineDiscountLkr?: number;
    pricingType?: PricingType;
    pricingTierLabel?: string;
    specialQuotationId?: string;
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

  const rawCustomer = input.customerSnapshot || { name: '', phone: '' };
  const customerId =
    sanitizeSingleLine(input.customerId || rawCustomer.customerId || '', 128) || undefined;
  const customerType: 'registered' | 'manual' =
    rawCustomer.customerType === 'registered' && customerId ? 'registered' : 'manual';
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

    normalizedItems.push({
      id: itemId,
      itemType,
      ...(productId ? { productId } : {}),
      ...(sku ? { sku } : {}),
      title: title || `Line Item ${idx + 1}`,
      ...(description ? { description } : {}),
      ...(variantLabel ? { variantLabel } : {}),
      unitPriceLkr: fromMinorUnits(unitPriceMinor),
      quantity: safeQty,
      lineDiscountLkr: fromMinorUnits(clampedDiscMinor),
      lineTotalLkr: fromMinorUnits(lineTotalMinor),
      ...(rawItem.pricingType ? { pricingType: rawItem.pricingType } : {}),
      ...(rawItem.pricingTierLabel
        ? { pricingTierLabel: sanitizeSingleLine(rawItem.pricingTierLabel, 120) }
        : {}),
      ...(rawItem.specialQuotationId
        ? { specialQuotationId: sanitizeSingleLine(rawItem.specialQuotationId, 120) }
        : {}),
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
