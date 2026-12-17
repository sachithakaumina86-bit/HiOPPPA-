import { formatIsoDate } from './analytics-utils';
import {
  formatInvoicePaymentMethodLabel,
  formatInvoiceStatusLabel,
  fromMinorUnits,
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  INVOICE_CUSTOMER_SOURCES,
  isInvoiceOverdue,
  isValidIsoDateString,
  normalizeInvoiceCustomerSource,
  normalizeRegisteredCustomerId,
  toMinorUnits,
} from './invoice-validation';
import { InvoiceCustomerSource, InvoiceRecord, PaymentRecord } from './types';

export type InvoiceTypeKey = 'standalone' | 'website_order' | 'walkin_sale';
export type InvoiceCustomerSourceKey = InvoiceCustomerSource | 'not_recorded';
export type InvoiceCustomerSourceFilter = 'all' | InvoiceCustomerSource | 'not_recorded';

export function getInvoiceTypeKey(
  inv: Pick<InvoiceRecord, 'linkedOrderId' | 'linkedWalkInSaleId'>
): InvoiceTypeKey {
  if (inv.linkedOrderId && String(inv.linkedOrderId).trim()) return 'website_order';
  if (inv.linkedWalkInSaleId && String(inv.linkedWalkInSaleId).trim()) return 'walkin_sale';
  return 'standalone';
}

export function getInvoiceTypeLabel(
  input: InvoiceTypeKey | Pick<InvoiceRecord, 'linkedOrderId' | 'linkedWalkInSaleId'>
): 'Standalone Invoice' | 'Website Order' | 'Walk-in Sale' {
  const key = typeof input === 'string' ? input : getInvoiceTypeKey(input);
  if (key === 'website_order') return 'Website Order';
  if (key === 'walkin_sale') return 'Walk-in Sale';
  return 'Standalone Invoice';
}

export function getInvoiceCustomerSourceKey(
  inv: Pick<InvoiceRecord, 'customerSource'>
): InvoiceCustomerSourceKey {
  return normalizeInvoiceCustomerSource(inv.customerSource) ?? 'not_recorded';
}

export function getInvoiceCustomerSourceLabel(
  inv: Pick<InvoiceRecord, 'customerSource'>
): InvoiceCustomerSource | 'Not Recorded' {
  return normalizeInvoiceCustomerSource(inv.customerSource) ?? 'Not Recorded';
}

export type InvoiceReportType =
  | 'invoice_summary'
  | 'customer_wise'
  | 'outstanding'
  | 'payment_collection'
  | 'overdue'
  | 'cancelled';

export type InvoiceReportDatePreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'this_year'
  | 'last_30_days'
  | 'all'
  | 'custom';

export type InvoiceReportDateBasis = 'issueDate' | 'dueDate';

export type InvoiceReportStatusFilter =
  | 'all'
  | 'draft'
  | 'issued'
  | 'sent'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export type InvoiceReportPaymentStatusFilter =
  | 'all'
  | 'paid'
  | 'partially_paid'
  | 'unpaid'
  | 'cancelled';

export interface InvoiceReportFilterState {
  datePreset: InvoiceReportDatePreset;
  startDate: string;
  endDate: string;
  dateBasis: InvoiceReportDateBasis;
  customerId: string;
  customerQuery: string;
  invoiceStatus: InvoiceReportStatusFilter;
  paymentStatus: InvoiceReportPaymentStatusFilter;
  invoiceType?: 'all' | InvoiceTypeKey;
  customerSource?: InvoiceCustomerSourceFilter;
}

export interface InvoiceDimensionBreakdownRow {
  key: string;
  label: string;
  invoiceCount: number;
  draftCount: number;
  cancelledCount: number;
  totalRecords: number;
  totalBilledLkr: number;
  totalCollectedLkr: number;
  outstandingBalanceLkr: number;
}

export interface InvoiceFinancialSummary {
  totalInvoices: number;
  activeInvoicesCount: number;
  totalInvoiceValueLkr: number;
  totalAmountCollectedLkr: number;
  totalOutstandingBalanceLkr: number;
  paidCount: number;
  paidValueLkr: number;
  partiallyPaidCount: number;
  partiallyPaidValueLkr: number;
  unpaidCount: number;
  unpaidValueLkr: number;
  overdueCount: number;
  overdueBalanceLkr: number;
  cancelledCount: number;
  cancelledValueLkr: number;
  draftCount: number;
  draftValueLkr: number;
  verifiedPaymentCount: number;
  verifiedPaymentTotalLkr: number;
  reversedPaymentCount: number;
  reversedPaymentTotalLkr: number;
}

export interface CustomerInvoiceSummaryRow {
  customerKey: string;
  customerId?: string;
  customerName: string;
  companyName: string;
  phone: string;
  invoiceCount: number;
  paidCount: number;
  openCount: number;
  overdueCount: number;
  cancelledCount: number;
  draftCount: number;
  totalBilledLkr: number;
  totalCollectedLkr: number;
  outstandingBalanceLkr: number;
}

export interface OutstandingInvoiceReportRow {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  phone: string;
  issueDate: string;
  dueDate: string;
  statusLabel: string;
  isOverdue: boolean;
  daysOverdue: number;
  currency: string;
  grandTotalLkr: number;
  amountPaidLkr: number;
  outstandingBalanceLkr: number;
}

export interface PaymentCollectionReportRow {
  paymentId: string;
  receiptNumber: string;
  paymentDate: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  methodLabel: string;
  referenceNumber: string;
  amountLkr: number;
  status: 'verified' | 'reversed';
  reversalReason: string;
}

export interface CancelledInvoiceReportRow {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  phone: string;
  issueDate: string;
  cancelledDate: string;
  cancelledByEmail: string;
  cancellationReason: string;
  currency: string;
  originalTotalLkr: number;
}

export interface BuiltInvoiceReports {
  todayIso: string;
  bounds: { startIso: string | null; endIso: string | null };
  summary: InvoiceFinancialSummary;
  filteredInvoices: InvoiceRecord[];
  invoiceTypeBreakdown: InvoiceDimensionBreakdownRow[];
  customerSourceBreakdown: InvoiceDimensionBreakdownRow[];
  customerWiseRows: CustomerInvoiceSummaryRow[];
  outstandingRows: OutstandingInvoiceReportRow[];
  paymentCollectionRows: PaymentCollectionReportRow[];
  overdueRows: OutstandingInvoiceReportRow[];
  cancelledRows: CancelledInvoiceReportRow[];
}

export function resolveInvoiceReportDateBounds(
  filter: Pick<InvoiceReportFilterState, 'datePreset' | 'startDate' | 'endDate'>,
  now: Date = new Date()
): { startIso: string | null; endIso: string | null } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (filter.datePreset) {
    case 'today': {
      const iso = formatIsoDate(today);
      return { startIso: iso, endIso: iso };
    }
    case 'this_week': {
      const dayOfWeek = today.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(today);
      monday.setDate(today.getDate() + diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { startIso: formatIsoDate(monday), endIso: formatIsoDate(sunday) };
    }
    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(end) };
    }
    case 'this_year': {
      const start = new Date(today.getFullYear(), 0, 1);
      const end = new Date(today.getFullYear(), 11, 31);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(end) };
    }
    case 'last_30_days': {
      const start = new Date(today);
      start.setDate(today.getDate() - 29);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(today) };
    }
    case 'custom': {
      return {
        startIso: isValidIsoDateString(filter.startDate) ? filter.startDate : null,
        endIso: isValidIsoDateString(filter.endDate) ? filter.endDate : null,
      };
    }
    case 'all':
    default:
      return { startIso: null, endIso: null };
  }
}

function isIsoWithinBounds(
  isoRaw: string | undefined,
  bounds: { startIso: string | null; endIso: string | null }
): boolean {
  if (!bounds.startIso && !bounds.endIso) return true;
  if (!isoRaw) return false;
  const day = isoRaw.slice(0, 10);
  if (bounds.startIso && day < bounds.startIso) return false;
  if (bounds.endIso && day > bounds.endIso) return false;
  return true;
}

export function computeDaysOverdue(dueDate: string, todayIso: string): number {
  if (!isValidIsoDateString(dueDate) || !isValidIsoDateString(todayIso)) return 0;
  if (dueDate >= todayIso) return 0;
  const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 0;
  return Math.max(0, Math.round((todayMs - dueMs) / (1000 * 60 * 60 * 24)));
}

export function deriveInvoicePaymentBucket(
  inv: InvoiceRecord
): 'paid' | 'partially_paid' | 'unpaid' | 'cancelled' | 'draft' {
  if (inv.status === 'draft') return 'draft';
  if (inv.status === 'cancelled') return 'cancelled';
  const paidMinor = toMinorUnits(getInvoiceAmountPaid(inv));
  const outstandingMinor = toMinorUnits(getInvoiceOutstandingBalance(inv));
  if (inv.status === 'paid' || (outstandingMinor === 0 && toMinorUnits(inv.grandTotalLkr) > 0)) {
    return 'paid';
  }
  if (inv.status === 'partially_paid' || paidMinor > 0) {
    return 'partially_paid';
  }
  return 'unpaid';
}

export function matchesInvoiceReportFilters(
  inv: InvoiceRecord,
  filter: InvoiceReportFilterState,
  bounds: { startIso: string | null; endIso: string | null },
  todayIso: string
): boolean {
  const dateField =
    filter.dateBasis === 'dueDate'
      ? inv.dueDate || inv.issueDate
      : inv.issueDate || (inv.createdAt || '').slice(0, 10);

  if (!isIsoWithinBounds(dateField, bounds)) return false;

  if (filter.customerId && filter.customerId !== 'all') {
    const custKey =
      normalizeRegisteredCustomerId(inv.customerId || inv.customerSnapshot?.customerId) || '';
    const phoneKey = (inv.customerSnapshot?.phone || '').replace(/\D/g, '');
    if (filter.customerId.startsWith('phone:')) {
      const targetPhone = filter.customerId.slice('phone:'.length);
      if (phoneKey !== targetPhone) return false;
    } else if (custKey !== filter.customerId) {
      return false;
    }
  }

  const q = filter.customerQuery.trim().toLowerCase();
  if (q) {
    const haystack = [
      inv.invoiceNumber,
      inv.customerSnapshot?.name,
      inv.customerSnapshot?.companyName,
      inv.customerSnapshot?.phone,
      inv.customerSnapshot?.email,
      inv.referenceCode,
      inv.linkedOrderId,
      inv.linkedWalkInSaleId,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  if (filter.invoiceStatus !== 'all') {
    if (filter.invoiceStatus === 'overdue') {
      if (!isInvoiceOverdue(inv, todayIso)) return false;
    } else if (inv.status !== filter.invoiceStatus) {
      return false;
    }
  }

  if (filter.paymentStatus !== 'all') {
    const bucket = deriveInvoicePaymentBucket(inv);
    if (bucket !== filter.paymentStatus) return false;
  }

  if (filter.invoiceType && filter.invoiceType !== 'all') {
    if (getInvoiceTypeKey(inv) !== filter.invoiceType) return false;
  }

  if (filter.customerSource && filter.customerSource !== 'all') {
    if (getInvoiceCustomerSourceKey(inv) !== filter.customerSource) return false;
  }

  return true;
}

export function buildInvoiceReports(params: {
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  filter: InvoiceReportFilterState;
  now?: Date;
}): BuiltInvoiceReports {
  const now = params.now || new Date();
  const todayIso = formatIsoDate(now);
  const bounds = resolveInvoiceReportDateBounds(params.filter, now);

  const filteredInvoices = params.invoices
    .filter((inv) => matchesInvoiceReportFilters(inv, params.filter, bounds, todayIso))
    .sort((a, b) => (b.issueDate || b.createdAt || '').localeCompare(a.issueDate || a.createdAt || ''));

  let totalInvoices = 0;
  let activeInvoicesCount = 0;
  let totalValueMinor = 0;
  let totalCollectedMinor = 0;
  let totalOutstandingMinor = 0;

  let paidCount = 0;
  let paidValueMinor = 0;
  let partiallyPaidCount = 0;
  let partiallyPaidValueMinor = 0;
  let unpaidCount = 0;
  let unpaidValueMinor = 0;
  let overdueCount = 0;
  let overdueBalanceMinor = 0;
  let cancelledCount = 0;
  let cancelledValueMinor = 0;
  let draftCount = 0;
  let draftValueMinor = 0;

  const customerMap = new Map<string, CustomerInvoiceSummaryRow>();
  const outstandingRows: OutstandingInvoiceReportRow[] = [];
  const overdueRows: OutstandingInvoiceReportRow[] = [];
  const cancelledRows: CancelledInvoiceReportRow[] = [];
  const invoiceMap = new Map<string, InvoiceRecord>();

  type DimensionMutableAcc = {
    key: string;
    label: string;
    invoiceCount: number;
    draftCount: number;
    cancelledCount: number;
    totalRecords: number;
    billedMinor: number;
    collectedMinor: number;
    outstandingMinor: number;
  };

  const typeAccMap = new Map<InvoiceTypeKey, DimensionMutableAcc>([
    [
      'standalone',
      {
        key: 'standalone',
        label: 'Standalone Invoice',
        invoiceCount: 0,
        draftCount: 0,
        cancelledCount: 0,
        totalRecords: 0,
        billedMinor: 0,
        collectedMinor: 0,
        outstandingMinor: 0,
      },
    ],
    [
      'website_order',
      {
        key: 'website_order',
        label: 'Website Order',
        invoiceCount: 0,
        draftCount: 0,
        cancelledCount: 0,
        totalRecords: 0,
        billedMinor: 0,
        collectedMinor: 0,
        outstandingMinor: 0,
      },
    ],
    [
      'walkin_sale',
      {
        key: 'walkin_sale',
        label: 'Walk-in Sale',
        invoiceCount: 0,
        draftCount: 0,
        cancelledCount: 0,
        totalRecords: 0,
        billedMinor: 0,
        collectedMinor: 0,
        outstandingMinor: 0,
      },
    ],
  ]);

  const sourceAccMap = new Map<InvoiceCustomerSourceKey, DimensionMutableAcc>([
    ...INVOICE_CUSTOMER_SOURCES.map(
      (src): [InvoiceCustomerSourceKey, DimensionMutableAcc] => [
        src,
        {
          key: src,
          label: src,
          invoiceCount: 0,
          draftCount: 0,
          cancelledCount: 0,
          totalRecords: 0,
          billedMinor: 0,
          collectedMinor: 0,
          outstandingMinor: 0,
        },
      ]
    ),
    [
      'not_recorded',
      {
        key: 'not_recorded',
        label: 'Not Recorded',
        invoiceCount: 0,
        draftCount: 0,
        cancelledCount: 0,
        totalRecords: 0,
        billedMinor: 0,
        collectedMinor: 0,
        outstandingMinor: 0,
      },
    ],
  ]);

  for (const inv of filteredInvoices) {
    invoiceMap.set(inv.id, inv);
    const grandMinor = Math.max(0, toMinorUnits(Number(inv.grandTotalLkr || 0)));
    const paidMinor = Math.max(0, toMinorUnits(getInvoiceAmountPaid(inv)));
    const balanceMinor = Math.max(0, toMinorUnits(getInvoiceOutstandingBalance(inv)));
    const overdue = isInvoiceOverdue(inv, todayIso);
    const daysOverdue = overdue ? computeDaysOverdue(inv.dueDate, todayIso) : 0;

    const typeBucket = typeAccMap.get(getInvoiceTypeKey(inv))!;
    const sourceBucket = sourceAccMap.get(getInvoiceCustomerSourceKey(inv))!;
    typeBucket.totalRecords += 1;
    sourceBucket.totalRecords += 1;

    const normalizedCustId = normalizeRegisteredCustomerId(
      inv.customerId || inv.customerSnapshot?.customerId
    );
    const custPhoneDigits = (inv.customerSnapshot?.phone || '').replace(/\D/g, '');
    const custKey =
      normalizedCustId ||
      (custPhoneDigits
        ? `phone:${custPhoneDigits}`
        : `name:${(inv.customerSnapshot?.name || 'Customer').toLowerCase()}`);

    const custAgg = customerMap.get(custKey) || {
      customerKey: custKey,
      customerId: normalizedCustId,
      customerName: inv.customerSnapshot?.name || 'Customer',
      companyName: inv.customerSnapshot?.companyName || '',
      phone: inv.customerSnapshot?.phone || '',
      invoiceCount: 0,
      paidCount: 0,
      openCount: 0,
      overdueCount: 0,
      cancelledCount: 0,
      draftCount: 0,
      totalBilledLkr: 0,
      totalCollectedLkr: 0,
      outstandingBalanceLkr: 0,
    };

    if (inv.status === 'draft') {
      draftCount += 1;
      draftValueMinor += grandMinor;
      custAgg.draftCount += 1;
      typeBucket.draftCount += 1;
      sourceBucket.draftCount += 1;
      customerMap.set(custKey, custAgg);
      continue;
    }

    totalInvoices += 1;

    if (inv.status === 'cancelled') {
      cancelledCount += 1;
      cancelledValueMinor += grandMinor;
      custAgg.cancelledCount += 1;
      typeBucket.cancelledCount += 1;
      sourceBucket.cancelledCount += 1;
      customerMap.set(custKey, custAgg);

      cancelledRows.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerSnapshot?.name || 'Customer',
        phone: inv.customerSnapshot?.phone || '',
        issueDate: inv.issueDate,
        cancelledDate: (inv.cancelledAt || inv.updatedAt || inv.issueDate || '').slice(0, 10),
        cancelledByEmail: inv.cancelledByEmail || 'Management',
        cancellationReason: inv.cancellationReason || 'Cancelled',
        currency: inv.currency || 'LKR',
        originalTotalLkr: fromMinorUnits(grandMinor),
      });
      continue;
    }

    activeInvoicesCount += 1;
    totalValueMinor += grandMinor;
    totalCollectedMinor += paidMinor;
    totalOutstandingMinor += balanceMinor;

    typeBucket.invoiceCount += 1;
    typeBucket.billedMinor += grandMinor;
    typeBucket.collectedMinor += paidMinor;
    typeBucket.outstandingMinor += balanceMinor;

    sourceBucket.invoiceCount += 1;
    sourceBucket.billedMinor += grandMinor;
    sourceBucket.collectedMinor += paidMinor;
    sourceBucket.outstandingMinor += balanceMinor;

    const payBucket = deriveInvoicePaymentBucket(inv);
    if (payBucket === 'paid') {
      paidCount += 1;
      paidValueMinor += grandMinor;
      custAgg.paidCount += 1;
    } else if (payBucket === 'partially_paid') {
      partiallyPaidCount += 1;
      partiallyPaidValueMinor += grandMinor;
      custAgg.openCount += 1;
    } else if (payBucket === 'unpaid') {
      unpaidCount += 1;
      unpaidValueMinor += grandMinor;
      custAgg.openCount += 1;
    }

    if (overdue) {
      overdueCount += 1;
      overdueBalanceMinor += balanceMinor;
      custAgg.overdueCount += 1;
    }

    custAgg.invoiceCount += 1;
    custAgg.totalBilledLkr = fromMinorUnits(toMinorUnits(custAgg.totalBilledLkr) + grandMinor);
    custAgg.totalCollectedLkr = fromMinorUnits(
      toMinorUnits(custAgg.totalCollectedLkr) + paidMinor
    );
    custAgg.outstandingBalanceLkr = fromMinorUnits(
      toMinorUnits(custAgg.outstandingBalanceLkr) + balanceMinor
    );
    customerMap.set(custKey, custAgg);

    if (balanceMinor > 0) {
      const row: OutstandingInvoiceReportRow = {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerSnapshot?.name || 'Customer',
        phone: inv.customerSnapshot?.phone || '',
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        statusLabel: formatInvoiceStatusLabel(inv.status, overdue),
        isOverdue: overdue,
        daysOverdue,
        currency: inv.currency || 'LKR',
        grandTotalLkr: fromMinorUnits(grandMinor),
        amountPaidLkr: fromMinorUnits(paidMinor),
        outstandingBalanceLkr: fromMinorUnits(balanceMinor),
      };
      outstandingRows.push(row);
      if (overdue) {
        overdueRows.push(row);
      }
    }
  }

  const allInvoiceLookup = new Map(params.invoices.map((i) => [i.id, i]));
  const hasCustomerOrStatusFilter =
    params.filter.customerId !== 'all' ||
    Boolean(params.filter.customerQuery.trim()) ||
    params.filter.invoiceStatus !== 'all' ||
    params.filter.paymentStatus !== 'all' ||
    (Boolean(params.filter.invoiceType) && params.filter.invoiceType !== 'all') ||
    (Boolean(params.filter.customerSource) && params.filter.customerSource !== 'all');

  let verifiedPaymentCount = 0;
  let verifiedPaymentMinor = 0;
  let reversedPaymentCount = 0;
  let reversedPaymentMinor = 0;

  const paymentCollectionRows: PaymentCollectionReportRow[] = [];

  for (const pay of params.payments) {
    if (!pay.invoiceId) continue;
    const parentInv = allInvoiceLookup.get(pay.invoiceId);
    const payDate = (pay.paymentDate || pay.createdAt || '').slice(0, 10);

    if (hasCustomerOrStatusFilter) {
      if (!invoiceMap.has(pay.invoiceId)) continue;
    } else if (parentInv) {
      if (params.filter.dateBasis === 'dueDate') {
        if (!invoiceMap.has(pay.invoiceId)) continue;
      } else if (!isIsoWithinBounds(payDate, bounds)) {
        continue;
      }
    } else if (!isIsoWithinBounds(payDate, bounds)) {
      continue;
    }

    const amountMinor = Math.max(0, toMinorUnits(Number(pay.amountLkr || 0)));
    const isReversed = pay.status === 'refunded';

    if (isReversed) {
      reversedPaymentCount += 1;
      reversedPaymentMinor += amountMinor;
    } else {
      verifiedPaymentCount += 1;
      verifiedPaymentMinor += amountMinor;
    }

    paymentCollectionRows.push({
      paymentId: pay.id,
      receiptNumber: pay.receiptNumber || pay.referenceNumber || pay.id,
      paymentDate: payDate,
      invoiceId: pay.invoiceId,
      invoiceNumber: pay.invoiceNumber || parentInv?.invoiceNumber || pay.invoiceId,
      customerName: pay.customerName || parentInv?.customerSnapshot?.name || 'Customer',
      methodLabel: formatInvoicePaymentMethodLabel(pay.method),
      referenceNumber: pay.referenceNumber || '-',
      amountLkr: fromMinorUnits(amountMinor),
      status: isReversed ? 'reversed' : 'verified',
      reversalReason: pay.reversalReason || '',
    });
  }

  paymentCollectionRows.sort((a, b) =>
    (b.paymentDate || '').localeCompare(a.paymentDate || '')
  );

  outstandingRows.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return b.outstandingBalanceLkr - a.outstandingBalanceLkr;
  });

  overdueRows.sort((a, b) => {
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return b.outstandingBalanceLkr - a.outstandingBalanceLkr;
  });

  const customerWiseRows = Array.from(customerMap.values())
    .filter((row) => row.invoiceCount > 0 || row.cancelledCount > 0 || row.draftCount > 0)
    .sort((a, b) => {
      if (b.outstandingBalanceLkr !== a.outstandingBalanceLkr) {
        return b.outstandingBalanceLkr - a.outstandingBalanceLkr;
      }
      return b.totalBilledLkr - a.totalBilledLkr;
    });

  const toBreakdownRow = (acc: DimensionMutableAcc): InvoiceDimensionBreakdownRow => ({
    key: acc.key,
    label: acc.label,
    invoiceCount: acc.invoiceCount,
    draftCount: acc.draftCount,
    cancelledCount: acc.cancelledCount,
    totalRecords: acc.totalRecords,
    totalBilledLkr: fromMinorUnits(acc.billedMinor),
    totalCollectedLkr: fromMinorUnits(acc.collectedMinor),
    outstandingBalanceLkr: fromMinorUnits(acc.outstandingMinor),
  });

  const invoiceTypeBreakdown = Array.from(typeAccMap.values()).map(toBreakdownRow);
  const customerSourceBreakdown = Array.from(sourceAccMap.values()).map(toBreakdownRow);

  return {
    todayIso,
    bounds,
    summary: {
      totalInvoices,
      activeInvoicesCount,
      totalInvoiceValueLkr: fromMinorUnits(totalValueMinor),
      totalAmountCollectedLkr: fromMinorUnits(totalCollectedMinor),
      totalOutstandingBalanceLkr: fromMinorUnits(totalOutstandingMinor),
      paidCount,
      paidValueLkr: fromMinorUnits(paidValueMinor),
      partiallyPaidCount,
      partiallyPaidValueLkr: fromMinorUnits(partiallyPaidValueMinor),
      unpaidCount,
      unpaidValueLkr: fromMinorUnits(unpaidValueMinor),
      overdueCount,
      overdueBalanceLkr: fromMinorUnits(overdueBalanceMinor),
      cancelledCount,
      cancelledValueLkr: fromMinorUnits(cancelledValueMinor),
      draftCount,
      draftValueLkr: fromMinorUnits(draftValueMinor),
      verifiedPaymentCount,
      verifiedPaymentTotalLkr: fromMinorUnits(verifiedPaymentMinor),
      reversedPaymentCount,
      reversedPaymentTotalLkr: fromMinorUnits(reversedPaymentMinor),
    },
    filteredInvoices,
    invoiceTypeBreakdown,
    customerSourceBreakdown,
    customerWiseRows,
    outstandingRows,
    paymentCollectionRows,
    overdueRows,
    cancelledRows,
  };
}

export interface InvoiceReportTableSpec {
  reportType: InvoiceReportType;
  title: string;
  subtitle: string;
  headers: string[];
  numericColIndices: number[];
  rows: Array<Array<string | number>>;
  totalsRow?: Array<string | number>;
}

export function formatInvoiceReportTableSpec(params: {
  reportType: InvoiceReportType;
  reports: BuiltInvoiceReports;
  currency: string;
}): InvoiceReportTableSpec {
  const { reportType, reports, currency } = params;
  const s = reports.summary;

  switch (reportType) {
    case 'customer_wise': {
      return {
        reportType,
        title: 'Customer-wise Invoice Report',
        subtitle: `${reports.customerWiseRows.length} customer billing account(s)`,
        headers: [
          'Customer',
          'Company',
          'Phone',
          'Active Invoices',
          'Paid',
          'Open',
          'Overdue',
          `Total Billed (${currency})`,
          `Collected (${currency})`,
          `Outstanding (${currency})`,
        ],
        numericColIndices: [3, 4, 5, 6, 7, 8, 9],
        rows: reports.customerWiseRows.map((r) => [
          r.customerName,
          r.companyName || '-',
          r.phone || '-',
          r.invoiceCount,
          r.paidCount,
          r.openCount,
          r.overdueCount,
          Number(r.totalBilledLkr.toFixed(2)),
          Number(r.totalCollectedLkr.toFixed(2)),
          Number(r.outstandingBalanceLkr.toFixed(2)),
        ]),
        totalsRow: [
          'TOTAL',
          '',
          '',
          s.activeInvoicesCount,
          s.paidCount,
          s.partiallyPaidCount + s.unpaidCount,
          s.overdueCount,
          Number(s.totalInvoiceValueLkr.toFixed(2)),
          Number(s.totalAmountCollectedLkr.toFixed(2)),
          Number(s.totalOutstandingBalanceLkr.toFixed(2)),
        ],
      };
    }

    case 'outstanding': {
      const totalGrand = fromMinorUnits(
        reports.outstandingRows.reduce((acc, r) => acc + toMinorUnits(r.grandTotalLkr), 0)
      );
      const totalPaid = fromMinorUnits(
        reports.outstandingRows.reduce((acc, r) => acc + toMinorUnits(r.amountPaidLkr), 0)
      );
      const totalDue = fromMinorUnits(
        reports.outstandingRows.reduce((acc, r) => acc + toMinorUnits(r.outstandingBalanceLkr), 0)
      );
      return {
        reportType,
        title: 'Outstanding Invoice Report',
        subtitle: `${reports.outstandingRows.length} open invoice(s) with receivable balance`,
        headers: [
          'Invoice #',
          'Customer',
          'Phone',
          'Issue Date',
          'Due Date',
          'Status',
          'Days Overdue',
          `Invoice Total (${currency})`,
          `Paid (${currency})`,
          `Balance Due (${currency})`,
        ],
        numericColIndices: [6, 7, 8, 9],
        rows: reports.outstandingRows.map((r) => [
          r.invoiceNumber,
          r.customerName,
          r.phone,
          r.issueDate,
          r.dueDate,
          r.statusLabel,
          r.daysOverdue,
          Number(r.grandTotalLkr.toFixed(2)),
          Number(r.amountPaidLkr.toFixed(2)),
          Number(r.outstandingBalanceLkr.toFixed(2)),
        ]),
        totalsRow: [
          'TOTAL',
          `${reports.outstandingRows.length} Open`,
          '',
          '',
          '',
          '',
          '',
          Number(totalGrand.toFixed(2)),
          Number(totalPaid.toFixed(2)),
          Number(totalDue.toFixed(2)),
        ],
      };
    }

    case 'payment_collection': {
      return {
        reportType,
        title: 'Payment Collection Report',
        subtitle: `${s.verifiedPaymentCount} verified receipt(s) • ${s.reversedPaymentCount} reversed`,
        headers: [
          'Receipt #',
          'Payment Date',
          'Invoice #',
          'Customer',
          'Method',
          'Reference #',
          'Status',
          `Amount (${currency})`,
          'Notes / Reversal Reason',
        ],
        numericColIndices: [7],
        rows: reports.paymentCollectionRows.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.invoiceNumber,
          p.customerName,
          p.methodLabel,
          p.referenceNumber,
          p.status === 'reversed' ? 'Reversed' : 'Verified',
          Number(p.amountLkr.toFixed(2)),
          p.status === 'reversed' ? p.reversalReason || 'Payment reversed' : '-',
        ]),
        totalsRow: [
          'NET COLLECTED',
          '',
          `${s.verifiedPaymentCount} Verified`,
          '',
          '',
          '',
          '',
          Number(s.verifiedPaymentTotalLkr.toFixed(2)),
          s.reversedPaymentCount > 0
            ? `Excluded ${s.reversedPaymentCount} reversed (${currency} ${s.reversedPaymentTotalLkr.toFixed(2)})`
            : '',
        ],
      };
    }

    case 'overdue': {
      const totalGrand = fromMinorUnits(
        reports.overdueRows.reduce((acc, r) => acc + toMinorUnits(r.grandTotalLkr), 0)
      );
      const totalPaid = fromMinorUnits(
        reports.overdueRows.reduce((acc, r) => acc + toMinorUnits(r.amountPaidLkr), 0)
      );
      return {
        reportType,
        title: 'Overdue Invoice Report',
        subtitle: `${reports.overdueRows.length} past-due invoice(s) as of ${reports.todayIso}`,
        headers: [
          'Invoice #',
          'Customer',
          'Phone',
          'Issue Date',
          'Due Date',
          'Days Overdue',
          'Status',
          `Grand Total (${currency})`,
          `Paid (${currency})`,
          `Overdue Balance (${currency})`,
        ],
        numericColIndices: [5, 7, 8, 9],
        rows: reports.overdueRows.map((r) => [
          r.invoiceNumber,
          r.customerName,
          r.phone,
          r.issueDate,
          r.dueDate,
          r.daysOverdue,
          r.statusLabel,
          Number(r.grandTotalLkr.toFixed(2)),
          Number(r.amountPaidLkr.toFixed(2)),
          Number(r.outstandingBalanceLkr.toFixed(2)),
        ]),
        totalsRow: [
          'TOTAL',
          `${reports.overdueRows.length} Overdue`,
          '',
          '',
          '',
          '',
          '',
          Number(totalGrand.toFixed(2)),
          Number(totalPaid.toFixed(2)),
          Number(s.overdueBalanceLkr.toFixed(2)),
        ],
      };
    }

    case 'cancelled': {
      return {
        reportType,
        title: 'Cancelled Invoice Report',
        subtitle: `${reports.cancelledRows.length} cancelled invoice(s)`,
        headers: [
          'Invoice #',
          'Customer',
          'Phone',
          'Issue Date',
          'Cancelled Date',
          'Cancelled By',
          'Reason',
          `Original Total (${currency})`,
        ],
        numericColIndices: [7],
        rows: reports.cancelledRows.map((r) => [
          r.invoiceNumber,
          r.customerName,
          r.phone,
          r.issueDate,
          r.cancelledDate,
          r.cancelledByEmail,
          r.cancellationReason,
          Number(r.originalTotalLkr.toFixed(2)),
        ]),
        totalsRow: [
          'TOTAL',
          `${reports.cancelledRows.length} Cancelled`,
          '',
          '',
          '',
          '',
          '',
          Number(s.cancelledValueLkr.toFixed(2)),
        ],
      };
    }

    case 'invoice_summary':
    default: {
      return {
        reportType: 'invoice_summary',
        title: 'Invoice Summary Report',
        subtitle: `${reports.filteredInvoices.length} invoice record(s) (${s.activeInvoicesCount} active, ${s.draftCount} draft, ${s.cancelledCount} cancelled)`,
        headers: [
          'Invoice #',
          'Status',
          'Issue Date',
          'Due Date',
          'Customer',
          'Phone',
          'Invoice Type',
          'Linked Ref',
          'Customer Source',
          `Grand Total (${currency})`,
          `Paid (${currency})`,
          `Balance (${currency})`,
        ],
        numericColIndices: [9, 10, 11],
        rows: reports.filteredInvoices.map((inv) => {
          const overdue = isInvoiceOverdue(inv, reports.todayIso);
          const invoiceTypeLabel = getInvoiceTypeLabel(inv);
          const linkedRef = inv.linkedOrderId
            ? inv.linkedOrderId
            : inv.linkedWalkInSaleId
              ? inv.linkedWalkInSaleId
              : '-';
          const customerSourceLabel = getInvoiceCustomerSourceLabel(inv);
          return [
            inv.invoiceNumber,
            formatInvoiceStatusLabel(inv.status, overdue),
            inv.issueDate,
            inv.dueDate,
            inv.customerSnapshot?.name || 'Customer',
            inv.customerSnapshot?.phone || '',
            invoiceTypeLabel,
            linkedRef,
            customerSourceLabel,
            Number(Number(inv.grandTotalLkr || 0).toFixed(2)),
            inv.status === 'draft' ? 0 : Number(getInvoiceAmountPaid(inv).toFixed(2)),
            inv.status === 'draft' ? 0 : Number(getInvoiceOutstandingBalance(inv).toFixed(2)),
          ];
        }),
        totalsRow: [
          'ACTIVE TOTAL',
          `${s.activeInvoicesCount} Active`,
          '',
          '',
          '',
          '',
          '',
          '',
          'Excl. Drafts & Cancelled',
          Number(s.totalInvoiceValueLkr.toFixed(2)),
          Number(s.totalAmountCollectedLkr.toFixed(2)),
          Number(s.totalOutstandingBalanceLkr.toFixed(2)),
        ],
      };
    }
  }
}
