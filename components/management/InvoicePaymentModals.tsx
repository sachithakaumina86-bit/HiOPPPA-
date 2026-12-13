'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  Eye,
  FileDown,
  FileText,
  History,
  Loader2,
  Printer,
  Receipt,
  RotateCcw,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { COMPANY_INFO } from '@/lib/catalog';
import {
  downloadPaymentReceiptPdf,
  generatePaymentReceiptPdfBlob,
  InvoicePdfContext,
  InvoicePdfDocumentInput,
} from '@/lib/invoice-pdf';
import {
  fetchInvoicePaymentsByInvoiceId,
  recordInvoicePayment,
  reverseInvoicePayment,
  updateInvoiceLifecycleStatus,
} from '@/lib/invoice-service';
import {
  formatInvoicePaymentMethodLabel,
  formatInvoiceStatusLabel,
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  InvoicePaymentMethod,
  isInvoiceOverdue,
  validateInvoicePaymentInput,
} from '@/lib/invoice-validation';
import { BusinessSettings, InvoiceRecord, InvoiceStatus, PaymentRecord } from '@/lib/types';

function formatMoney(currency: string, val: number): string {
  return `${currency} ${Number(val || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function InvoiceStatusBadge({
  invoice,
}: {
  invoice: Pick<
    InvoiceRecord,
    'status' | 'dueDate' | 'grandTotalLkr' | 'amountPaidLkr' | 'outstandingBalanceLkr'
  >;
}) {
  const overdue = isInvoiceOverdue(invoice);
  const label = formatInvoiceStatusLabel(invoice.status, overdue);

  let classes = 'bg-[#f5f7f5] border-[#c0c9bb] text-[#4a554a]';
  if (invoice.status === 'cancelled') {
    classes = 'bg-[#ffdad6]/70 border-[#ffb4ab] text-[#93000a]';
  } else if (overdue) {
    classes = 'bg-[#ffdad6]/70 border-[#ffb4ab] text-[#93000a]';
  } else if (invoice.status === 'paid') {
    classes = 'bg-[#1b5e20] border-[#1b5e20] text-white';
  } else if (invoice.status === 'partially_paid') {
    classes = 'bg-[#fff8e1] border-[#ffe082] text-[#7a5200]';
  } else if (invoice.status === 'sent') {
    classes = 'bg-[#e3f2fd] border-[#90caf9] text-[#0d47a1]';
  } else if (invoice.status === 'issued') {
    classes = 'bg-[#e8f5e9] border-[#81c784] text-[#1b5e20]';
  } else if (invoice.status === 'draft') {
    classes = 'bg-[#f5f7f5] border-[#c0c9bb] text-[#4a554a]';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${classes}`}
    >
      {label}
    </span>
  );
}

export function PaymentReceiptPreviewModal({
  payment,
  invoice,
  businessSettings,
  onClose,
}: {
  payment: PaymentRecord;
  invoice: InvoicePdfDocumentInput;
  businessSettings?: BusinessSettings | null;
  onClose: () => void;
}) {
  const { websiteSettings, contactSettings } = useCms();
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfPreviewMode, setPdfPreviewMode] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const currency = invoice.currency || websiteSettings.currencyCode || 'LKR';
  const companyName = businessSettings?.companyName || COMPANY_INFO.legalEntity;
  const regNo = businessSettings?.registrationNumber || COMPANY_INFO.registrationNo;
  const officeAddress =
    businessSettings?.headquartersAddress ||
    contactSettings.officeAddress ||
    COMPANY_INFO.headquarters;

  const pdfContext: InvoicePdfContext = useMemo(
    () => ({
      businessSettings,
      websiteSettings,
      contactSettings,
    }),
    [businessSettings, contactSettings, websiteSettings]
  );

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  const handleDownloadPdf = async () => {
    setPdfDownloading(true);
    setPdfError(null);
    try {
      await downloadPaymentReceiptPdf({ payment, invoice, context: pdfContext });
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to export receipt PDF.');
    } finally {
      setPdfDownloading(false);
    }
  };

  const handleTogglePdfViewer = async () => {
    if (pdfPreviewMode) {
      setPdfPreviewMode(false);
      return;
    }
    setPdfError(null);
    setPdfDownloading(true);
    try {
      const blob = await generatePaymentReceiptPdfBlob({ payment, invoice, context: pdfContext });
      const nextUrl = URL.createObjectURL(blob);
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPdfPreviewMode(true);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate PDF preview.');
    } finally {
      setPdfDownloading(false);
    }
  };

  const isReversed = payment.status === 'refunded';
  const receiptNo = payment.receiptNumber || payment.referenceNumber || payment.id;
  const totalPaid = getInvoiceAmountPaid(invoice);
  const balanceDue = getInvoiceOutstandingBalance(invoice);
  const cust = invoice.customerSnapshot;
  const custAddr = [cust.addressLine, cust.city, cust.district].filter(Boolean).join(', ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="fixed inset-0 bg-black/60 no-print" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        <div className="px-5 py-3.5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#1b5e20]">
            <Receipt className="w-4 h-4" />
            <span>
              {isReversed ? 'Payment Reversal Receipt' : 'Official Payment Receipt'} —{' '}
              <span className="font-mono">{receiptNo}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pdfDownloading}
              onClick={() => void handleTogglePdfViewer()}
              className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-[#171c18] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>{pdfPreviewMode ? 'Document View' : 'PDF View'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              disabled={pdfDownloading}
              onClick={() => void handleDownloadPdf()}
              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {pdfDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Download Receipt PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt preview"
              className="p-1.5 rounded-lg text-[#4a554a] hover:bg-white border border-transparent hover:border-[#e6ebe6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="px-5 py-2.5 bg-[#ffdad6]/70 border-b border-[#ffb4ab] text-xs font-semibold text-[#93000a] no-print">
            {pdfError}
          </div>
        )}

        {pdfPreviewMode && pdfBlobUrl ? (
          <div className="flex-1 min-h-[70vh] bg-[#e6ebe6] flex flex-col">
            <div className="px-4 py-2 bg-white border-b border-[#e6ebe6] flex items-center justify-between text-xs no-print">
              <span className="text-[#4a554a] font-semibold">
                Generated A4 Portrait Payment Receipt PDF
              </span>
              <a
                href={pdfBlobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#1b5e20] hover:underline"
              >
                Open PDF in new tab &rarr;
              </a>
            </div>
            <iframe
              src={pdfBlobUrl}
              title={`Receipt ${receiptNo}`}
              className="w-full flex-1 min-h-[65vh] border-0"
            />
          </div>
        ) : (
          <div className="overflow-auto flex-1 bg-[#ebebeb] p-4 sm:p-6">
            <div
              id="payment-receipt-printable"
              className="w-[210mm] max-w-none mx-auto bg-white shadow-md border border-[#d6ded6] text-[#171c18] p-10 space-y-6"
            >
              <div className="h-1 w-full bg-[#1b5e20] -mt-6 mb-4" />

              <div className="flex items-start justify-between gap-6 pb-5 border-b border-[#d6ded6]">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <StoreImage
                      src={websiteSettings.logoUrl || COMPANY_INFO.brandName ? (websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png') : '/assets/aistudio/hi-oppa-logo_a658686b.png'}
                      alt={websiteSettings.websiteName || COMPANY_INFO.brandName}
                      className="h-11 w-auto object-contain"
                    />
                    <div>
                      <div className="text-lg font-extrabold text-[#1b5e20]">
                        {websiteSettings.websiteName || COMPANY_INFO.brandName}
                      </div>
                      <div className="text-xs font-bold text-[#171c18]">{companyName}</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#4a554a]">
                    Reg. No: {regNo} &bull; {officeAddress}
                  </p>
                  <p className="text-[11px] text-[#4a554a]">
                    Tel: {contactSettings.whatsappDisplay || contactSettings.primaryPhone || COMPANY_INFO.whatsappDisplay} &bull;{' '}
                    {contactSettings.email || COMPANY_INFO.email}
                  </p>
                </div>

                <div className="text-right space-y-1">
                  <div
                    className={`text-xl font-extrabold tracking-tight ${
                      isReversed ? 'text-[#93000a]' : 'text-[#1b5e20]'
                    }`}
                  >
                    {isReversed ? 'PAYMENT REVERSAL RECEIPT' : 'PAYMENT RECEIPT'}
                  </div>
                  <div className="text-sm font-mono font-extrabold text-[#171c18]">{receiptNo}</div>
                  <div className="text-[11px] text-[#4a554a]">
                    Date: {payment.paymentDate || (payment.createdAt || '').slice(0, 10) || '—'}
                  </div>
                </div>
              </div>

              <div
                className={`rounded-xl border p-5 flex items-center justify-between ${
                  isReversed
                    ? 'bg-[#ffdad6]/40 border-[#93000a] text-[#93000a]'
                    : 'bg-[#f2f7f2] border-[#1b5e20] text-[#1b5e20]'
                }`}
              >
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider">
                    {isReversed ? 'Reversed Payment Amount' : 'Amount Received'}
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    {formatMoney(currency, payment.amountLkr)}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-md bg-white border border-current text-[11px] font-extrabold uppercase">
                  {isReversed ? 'Reversed' : 'Verified & Applied'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl border border-[#d6ded6] p-4 space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                    Receipt &amp; Invoice Details
                  </div>
                  <div>
                    <span className="text-[#4a554a]">Receipt No:</span>{' '}
                    <span className="font-mono font-bold">{receiptNo}</span>
                  </div>
                  <div>
                    <span className="text-[#4a554a]">Invoice No:</span>{' '}
                    <span className="font-mono font-bold">
                      {payment.invoiceNumber || invoice.invoiceNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#4a554a]">Method:</span>{' '}
                    <span className="font-bold">{formatInvoicePaymentMethodLabel(payment.method)}</span>
                  </div>
                  <div>
                    <span className="text-[#4a554a]">Transaction Ref:</span>{' '}
                    <span className="font-mono font-bold">{payment.referenceNumber}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#d6ded6] p-4 space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                    Received From
                  </div>
                  <div className="font-extrabold text-sm">{cust.name}</div>
                  {cust.companyName && <div className="font-semibold text-[#4a554a]">{cust.companyName}</div>}
                  <div className="font-mono text-[#4a554a]">{cust.phone}</div>
                  {cust.email && <div className="text-[#4a554a]">{cust.email}</div>}
                  {custAddr && <div className="text-[#4a554a]">{custAddr}</div>}
                </div>
              </div>

              <div className="border border-[#d6ded6] rounded-xl overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-[#ecf3ec] border-b border-[#d6ded6] text-[#1b5e20] uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-4 font-extrabold">Invoice Settlement Summary</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    <tr>
                      <td className="py-2.5 px-4 font-semibold">Invoice Grand Total</td>
                      <td className="py-2.5 px-4 text-right font-bold tabular-nums">
                        {formatMoney(currency, invoice.grandTotalLkr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold">This Payment Amount</td>
                      <td className="py-2.5 px-4 text-right font-bold tabular-nums">
                        {isReversed ? '(Reversed) ' : ''}
                        {formatMoney(currency, payment.amountLkr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold">Total Paid Against Invoice</td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#1b5e20] tabular-nums">
                        {formatMoney(currency, totalPaid)}
                      </td>
                    </tr>
                    <tr className="bg-[#f5f7f5]">
                      <td className="py-2.5 px-4 font-extrabold">Remaining Balance Due</td>
                      <td className="py-2.5 px-4 text-right font-extrabold tabular-nums">
                        {formatMoney(currency, balanceDue)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {payment.notes && (
                <div className="rounded-xl border border-[#d6ded6] p-3.5 text-xs">
                  <span className="font-bold text-[#1b5e20]">Notes: </span>
                  <span>{payment.notes}</span>
                </div>
              )}

              {isReversed && payment.reversalReason && (
                <div className="rounded-xl border border-[#93000a] bg-[#ffdad6]/40 p-3.5 text-xs text-[#93000a]">
                  <strong>Reversal Reason:</strong> {payment.reversalReason}
                  {payment.reversedByEmail ? ` (${payment.reversedByEmail})` : ''}
                </div>
              )}

              <div className="pt-8 flex items-end justify-between text-xs border-t border-[#e6ebe6]">
                <div>
                  <div className="w-52 border-t border-[#4a554a] pt-1.5 font-bold">
                    Recorded &amp; Verified By
                  </div>
                  <div className="text-[11px] text-[#4a554a]">
                    {payment.recordedByEmail || payment.verifiedByEmail || companyName}
                  </div>
                </div>
                <div className="text-[10px] text-[#717a6d]">
                  Official Receipt &bull; {companyName}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RecordInvoicePaymentModal({
  invoice,
  onClose,
  onSuccess,
}: {
  invoice: InvoiceRecord;
  onClose: () => void;
  onSuccess: (payment: PaymentRecord, summaryMessage: string) => void;
}) {
  const remainingBalance = getInvoiceOutstandingBalance(invoice);
  const currentPaid = getInvoiceAmountPaid(invoice);
  const currency = invoice.currency || 'LKR';

  const [amountStr, setAmountStr] = useState<string>(() =>
    remainingBalance > 0 ? String(remainingBalance) : '0'
  );
  const [method, setMethod] = useState<InvoicePaymentMethod>('bank_transfer');
  const [paymentDate, setPaymentDate] = useState<string>(() => getTodayIso());
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const numericAmount = Number(amountStr || 0);
    const check = validateInvoicePaymentInput({
      amountLkr: numericAmount,
      method,
      paymentDate,
      referenceNumber,
      notes,
      outstandingBalanceLkr: remainingBalance,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await recordInvoicePayment({
        invoiceId: invoice.id,
        amountLkr: check.data.amountLkr,
        method: check.data.method,
        paymentDate: check.data.paymentDate,
        referenceNumber: check.data.referenceNumber,
        notes: check.data.notes,
        idempotencyKey,
      });

      onSuccess(
        res.payment,
        `Payment ${res.payment.receiptNumber || res.payment.referenceNumber} (${formatMoney(
          currency,
          check.data.amountLkr
        )}) recorded against invoice ${invoice.invoiceNumber}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record invoice payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/55"
        onClick={() => !submitting && onClose()}
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-lg bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
          <div className="flex items-center gap-2 text-[#1b5e20]">
            <CreditCard className="w-5 h-5" />
            <div>
              <h3 className="text-base font-extrabold">Record Invoice Payment</h3>
              <p className="text-[11px] text-[#4a554a] font-mono">
                {invoice.invoiceNumber} &bull; {invoice.customerSnapshot?.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#f5f7f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3 text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Invoice Total</div>
            <div className="font-extrabold text-[#171c18] tabular-nums">
              {formatMoney(currency, invoice.grandTotalLkr)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Paid So Far</div>
            <div className="font-extrabold text-[#1b5e20] tabular-nums">
              {formatMoney(currency, currentPaid)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Remaining Due</div>
            <div className="font-extrabold text-[#93000a] tabular-nums">
              {formatMoney(currency, remainingBalance)}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#ffdad6]/70 border border-[#ffb4ab] text-xs font-semibold text-[#93000a] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold text-[#4a554a]">Payment Amount ({currency}) *</span>
            <input
              type="number"
              required
              min={0.01}
              max={remainingBalance}
              step="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none tabular-nums font-bold"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold text-[#4a554a]">Payment Method *</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as InvoicePaymentMethod)}
              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white"
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="card">Card Payment</option>
              <option value="online_payment">Online Payment</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="font-bold text-[#4a554a]">Payment Date *</span>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold text-[#4a554a]">
              Reference / Slip #{method === 'cash' ? ' (Optional)' : ' *'}
            </span>
            <input
              type="text"
              required={method !== 'cash'}
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder={method === 'cash' ? 'Optional cash ref' : 'Bank slip / TX ID'}
              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white font-mono"
            />
          </label>

          <label className="sm:col-span-2 space-y-1 block">
            <span className="font-bold text-[#4a554a]">Payment Notes (Optional)</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Deposit branch, payer details, or instalment remark..."
              className="w-full p-2.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || remainingBalance <= 0}
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>{submitting ? 'Recording...' : 'Confirm & Record Payment'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function InvoicePaymentHistoryModal({
  invoice,
  businessSettings,
  canApprove,
  canRecordPayment,
  onOpenRecordPayment,
  onChanged,
  onClose,
}: {
  invoice: InvoiceRecord;
  businessSettings?: BusinessSettings | null;
  canApprove: boolean;
  canRecordPayment: boolean;
  onOpenRecordPayment?: () => void;
  onChanged?: (message: string) => void;
  onClose: () => void;
}) {
  const { websiteSettings, contactSettings } = useCms();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [reverseTarget, setReverseTarget] = useState<PaymentRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const currency = invoice.currency || websiteSettings.currencyCode || 'LKR';
  const paidAmount = getInvoiceAmountPaid(invoice);
  const outstandingAmount = getInvoiceOutstandingBalance(invoice);

  const pdfContext: InvoicePdfContext = useMemo(
    () => ({ businessSettings, websiteSettings, contactSettings }),
    [businessSettings, contactSettings, websiteSettings]
  );

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchInvoicePaymentsByInvoiceId(invoice.id);
      setPayments(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment history.');
    } finally {
      setLoading(false);
    }
  }, [invoice.id]);

  useEffect(() => {
    let active = true;
    fetchInvoicePaymentsByInvoiceId(invoice.id)
      .then((list) => {
        if (!active) return;
        setPayments(list);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load payment history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [invoice.id]);

  const handleDownloadReceipt = async (payment: PaymentRecord) => {
    setDownloadingId(payment.id);
    setError(null);
    try {
      await downloadPaymentReceiptPdf({
        payment,
        invoice,
        context: pdfContext,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget || reversing) return;
    if (reverseReason.trim().length < 3) {
      setError('Enter a clear reason (at least 3 characters) to reverse this payment.');
      return;
    }
    setReversing(true);
    setError(null);
    try {
      await reverseInvoicePayment({
        invoiceId: invoice.id,
        paymentId: reverseTarget.id,
        reason: reverseReason.trim(),
      });
      const label = reverseTarget.receiptNumber || reverseTarget.referenceNumber;
      setReverseTarget(null);
      setReverseReason('');
      await loadPayments();
      onChanged?.(`Reversed payment ${label} on invoice ${invoice.invoiceNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reverse payment.');
    } finally {
      setReversing(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/55" onClick={onClose} />
        <div className="relative z-10 w-full max-w-3xl bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
          <div className="px-5 py-4 bg-[#f5f7f5] border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 text-[#1b5e20]" />
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Invoice Payment History &amp; Receipts
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  <span className="font-mono font-bold text-[#171c18]">{invoice.invoiceNumber}</span>{' '}
                  &bull; {invoice.customerSnapshot?.name}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canRecordPayment &&
                invoice.status !== 'draft' &&
                invoice.status !== 'cancelled' &&
                outstandingAmount > 0 &&
                onOpenRecordPayment && (
                  <button
                    type="button"
                    onClick={onOpenRecordPayment}
                    className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Record Payment</span>
                  </button>
                )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-white border border-transparent hover:border-[#e6ebe6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-5 border-b border-[#e6ebe6] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white">
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Status</div>
              <div className="mt-1">
                <InvoiceStatusBadge invoice={invoice} />
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Grand Total</div>
              <div className="text-sm font-extrabold text-[#171c18] tabular-nums mt-0.5">
                {formatMoney(currency, invoice.grandTotalLkr)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Total Paid</div>
              <div className="text-sm font-extrabold text-[#1b5e20] tabular-nums mt-0.5">
                {formatMoney(currency, paidAmount)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Outstanding</div>
              <div
                className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                  outstandingAmount > 0 && invoice.status !== 'cancelled'
                    ? 'text-[#93000a]'
                    : 'text-[#1b5e20]'
                }`}
              >
                {formatMoney(currency, outstandingAmount)}
              </div>
            </div>
          </div>

          <div className="p-5 overflow-y-auto flex-1 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-[#ffdad6]/70 border border-[#ffb4ab] text-xs font-semibold text-[#93000a]">
                {error}
              </div>
            )}

            {reverseTarget && (
              <form
                onSubmit={handleConfirmReverse}
                className="p-4 rounded-xl bg-[#ffdad6]/35 border border-[#ffb4ab] space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-extrabold text-[#93000a] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Reverse Payment {reverseTarget.receiptNumber || reverseTarget.referenceNumber} (
                      {formatMoney(currency, reverseTarget.amountLkr)})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={() => {
                      setReverseTarget(null);
                      setReverseReason('');
                    }}
                    className="p-1 rounded hover:bg-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#4a554a]">
                  Payment records remain preserved as Reversed for audit accountability, and the invoice balance is restored automatically.
                </p>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Enter mandatory reversal reason (e.g., Duplicate deposit / Returned cheque)..."
                  className="w-full h-9 px-3 rounded-lg border border-[#ffb4ab] bg-white outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={() => {
                      setReverseTarget(null);
                      setReverseReason('');
                    }}
                    className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-white font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reversing || reverseReason.trim().length < 3}
                    className="h-8 px-3 rounded-lg bg-[#93000a] text-white font-extrabold disabled:opacity-50"
                  >
                    {reversing ? 'Reversing...' : 'Confirm Payment Reversal'}
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs font-semibold text-[#4a554a]">
                <Loader2 className="w-4 h-4 animate-spin text-[#1b5e20]" />
                <span>Loading invoice payments...</span>
              </div>
            ) : payments.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#c0c9bb] rounded-xl space-y-2 text-xs">
                <Receipt className="w-7 h-7 text-[#81c784] mx-auto" />
                <p className="font-bold text-[#171c18]">No payments recorded yet</p>
                <p className="text-[#4a554a]">
                  Record partial or full settlements to issue verified payment receipts.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {payments.map((p) => {
                  const isReversed = p.status === 'refunded';
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                        isReversed
                          ? 'bg-[#ffdad6]/25 border-[#ffb4ab]'
                          : 'bg-[#f5f7f5] border-[#e6ebe6]'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-[#1b5e20]">
                            {p.receiptNumber || p.referenceNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              isReversed
                                ? 'bg-[#ffdad6] text-[#93000a]'
                                : 'bg-[#e8f5e9] text-[#1b5e20]'
                            }`}
                          >
                            {isReversed ? 'Reversed' : 'Verified'}
                          </span>
                          <span className="text-[11px] font-semibold text-[#4a554a]">
                            {p.paymentDate || (p.createdAt || '').slice(0, 10)}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white border border-[#e6ebe6] text-[10px] font-bold">
                            {formatInvoicePaymentMethodLabel(p.method)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#4a554a]">
                          Ref: <span className="font-mono font-semibold">{p.referenceNumber}</span> &bull;
                          Recorded by {p.recordedByEmail || p.verifiedByEmail || 'Management'}
                        </div>
                        {p.notes && <div className="text-[11px] text-[#171c18]">{p.notes}</div>}
                        {isReversed && p.reversalReason && (
                          <div className="text-[11px] text-[#93000a] font-semibold">
                            Reversed: {p.reversalReason}
                            {p.reversedByEmail ? ` (${p.reversedByEmail})` : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                        <div
                          className={`text-sm font-extrabold tabular-nums ${
                            isReversed ? 'line-through text-[#93000a]' : 'text-[#1b5e20]'
                          }`}
                        >
                          {formatMoney(currency, p.amountLkr)}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Receipt</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === p.id}
                            onClick={() => void handleDownloadReceipt(p)}
                            className="h-7 px-2.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            {downloadingId === p.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <FileDown className="w-3 h-3" />
                            )}
                            <span>PDF</span>
                          </button>
                          {canApprove && !isReversed && invoice.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTarget(p);
                                setReverseReason('');
                              }}
                              className="h-7 px-2.5 rounded-lg border border-[#ffb4ab] bg-white hover:bg-[#ffdad6]/50 text-[#93000a] text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reverse</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {receiptPayment && (
        <PaymentReceiptPreviewModal
          payment={receiptPayment}
          invoice={invoice}
          businessSettings={businessSettings}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </>
  );
}

export function CancelInvoiceModal({
  invoice,
  onClose,
  onSuccess,
}: {
  invoice: InvoiceRecord;
  onClose: () => void;
  onSuccess: (nextStatus: InvoiceStatus, message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paidAmount = getInvoiceAmountPaid(invoice);
  const currency = invoice.currency || 'LKR';
  const blockedByPayments =
    paidAmount > 0 || invoice.status === 'paid' || invoice.status === 'partially_paid';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || blockedByPayments) return;
    if (reason.trim().length < 3) {
      setError('Enter a clear cancellation reason (minimum 3 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await updateInvoiceLifecycleStatus({
        action: 'cancel',
        invoiceId: invoice.id,
        reason: reason.trim(),
      });
      onSuccess(
        res.status,
        `Invoice ${invoice.invoiceNumber} has been permanently marked as Cancelled.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/55" onClick={() => !submitting && onClose()} />
      <form
        onSubmit={handleConfirm}
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-[#93000a]">
            <Ban className="w-5 h-5" />
            <h3 className="text-base font-extrabold">Cancel Issued Invoice</h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#f5f7f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#4a554a] leading-relaxed">
          Cancelling{' '}
          <span className="font-mono font-bold text-[#171c18]">{invoice.invoiceNumber}</span> keeps
          the sequential document permanently preserved for audit integrity while marking it{' '}
          <strong>Cancelled</strong>. Issued invoices cannot be deleted.
        </p>

        {blockedByPayments && (
          <div className="p-3 rounded-xl bg-[#ffdad6]/70 border border-[#ffb4ab] text-xs font-semibold text-[#93000a] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              This invoice currently has {formatMoney(currency, paidAmount)} in active recorded
              payment(s). Reverse all recorded payments in Payment History before cancelling.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[#ffdad6]/70 border border-[#ffb4ab] text-xs font-semibold text-[#93000a]">
            {error}
          </div>
        )}

        {!blockedByPayments && (
          <label className="block space-y-1.5 text-xs">
            <span className="font-bold text-[#4a554a]">Mandatory Cancellation Reason *</span>
            <textarea
              required
              rows={3}
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this issued invoice is being cancelled..."
              className="w-full p-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#93000a] outline-none"
            />
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
          >
            Close
          </button>
          {!blockedByPayments && (
            <button
              type="submit"
              disabled={submitting || reason.trim().length < 3}
              className="h-9 px-4 rounded-lg bg-[#93000a] hover:bg-[#ba1a1a] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Ban className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Cancelling...' : 'Confirm Cancellation'}</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
