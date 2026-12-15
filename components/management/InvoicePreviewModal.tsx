'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileDown,
  FileText,
  History,
  Loader2,
  Lock,
  Printer,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { InvoiceStatusBadge } from '@/components/management/InvoicePaymentModals';
import { StoreImage } from '@/components/StoreImage';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import {
  downloadInvoicePdf,
  generateInvoicePdfBlob,
  InvoicePdfContext,
  InvoicePdfDocumentInput,
} from '@/lib/invoice-pdf';
import {
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  isInvoiceOverdue,
} from '@/lib/invoice-validation';
import { BusinessSettings } from '@/lib/types';

export type InvoicePreviewData = InvoicePdfDocumentInput;

function formatMoney(currency: string, amount: number): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function InvoicePreviewModal({
  invoice,
  businessSettings,
  onClose,
  onRecordPayment,
  onOpenPaymentHistory,
}: {
  invoice: InvoicePreviewData;
  businessSettings?: BusinessSettings | null;
  onClose: () => void;
  onRecordPayment?: () => void;
  onOpenPaymentHistory?: () => void;
}) {
  const { websiteSettings, contactSettings } = useCms();
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfViewerOpen, setPdfViewerOpen] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const displayCurrency = invoice.currency || websiteSettings.currencyCode || 'LKR';
  const companyName = businessSettings?.companyName?.trim() || COMPANY_INFO.legalEntity;
  const registrationNumber =
    businessSettings?.registrationNumber?.trim() || COMPANY_INFO.registrationNo;
  const taxId = businessSettings?.taxId?.trim() || '';
  const officeAddress =
    businessSettings?.headquartersAddress?.trim() ||
    contactSettings.officeAddress?.trim() ||
    COMPANY_INFO.headquarters;
  const phone =
    contactSettings.companyHotline?.trim() ||
    contactSettings.whatsappDisplay?.trim() ||
    contactSettings.primaryPhone?.trim() ||
    COMPANY_INFO.whatsappDisplay;
  const email =
    contactSettings.email?.trim() ||
    contactSettings.supportEmail?.trim() ||
    COMPANY_INFO.email;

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

  const paidAmount = getInvoiceAmountPaid(invoice);
  const outstandingAmount = getInvoiceOutstandingBalance(invoice);
  const overdue = isInvoiceOverdue(invoice);
  const isDraft = invoice.status === 'draft';
  const isCancelled = invoice.status === 'cancelled';

  const grossItemsTotal = invoice.items.reduce(
    (sum, item) => sum + Number(item.unitPriceLkr || 0) * Number(item.quantity || 0),
    0
  );
  const taxableSubtotal = Math.max(
    0,
    Number(invoice.subtotalLkr || 0) - Number(invoice.invoiceDiscountAmountLkr || 0)
  );

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleDownloadPdf = async () => {
    setPdfDownloading(true);
    setPdfError(null);
    try {
      await downloadInvoicePdf(invoice, pdfContext);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate PDF document.');
    } finally {
      setPdfDownloading(false);
    }
  };

  const handleTogglePdfViewer = async () => {
    if (pdfViewerOpen) {
      setPdfViewerOpen(false);
      return;
    }
    setPdfDownloading(true);
    setPdfError(null);
    try {
      const blob = await generateInvoicePdfBlob(invoice, pdfContext);
      const nextUrl = URL.createObjectURL(blob);
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPdfViewerOpen(true);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to open PDF viewer.');
    } finally {
      setPdfDownloading(false);
    }
  };

  const primaryBank = contactSettings.primaryBank;
  const cust = invoice.customerSnapshot;
  const custAddr = [cust.addressLine, cust.city, cust.district].filter(Boolean).join(', ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <div className="fixed inset-0 bg-black/60 no-print" onClick={onClose} />

      <div className="relative z-10 w-full max-w-5xl bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl overflow-hidden my-auto max-h-[95vh] flex flex-col">
        {/* Top Action Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#1b5e20]">
            {isDraft ? (
              <FileText className="w-4 h-4 text-[#717a6d]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#388e3c]" />
            )}
            <span>
              {isDraft ? 'Draft Invoice Preview' : 'Official Commercial Invoice'} —{' '}
              <span className="font-mono">{invoice.invoiceNumber}</span>
            </span>
            <InvoiceStatusBadge invoice={invoice} />
            {!isDraft && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#e6ebe6] text-[10px] font-extrabold uppercase text-[#4a554a]">
                <Lock className="w-3 h-3 text-[#1b5e20]" />
                Locked
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isDraft && !isCancelled && outstandingAmount > 0 && onRecordPayment && (
              <button
                type="button"
                onClick={onRecordPayment}
                className="h-8 px-3 rounded-lg bg-[#e8f5e9] border border-[#81c784] hover:bg-[#c8e6c9] text-[#1b5e20] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Record Payment</span>
              </button>
            )}

            {!isDraft && onOpenPaymentHistory && (
              <button
                type="button"
                onClick={onOpenPaymentHistory}
                className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-[#171c18] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <History className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>Payments</span>
              </button>
            )}

            <button
              type="button"
              disabled={pdfDownloading}
              onClick={() => void handleTogglePdfViewer()}
              className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-[#171c18] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>{pdfViewerOpen ? 'Document Preview' : 'View PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              disabled={pdfDownloading}
              onClick={() => void handleDownloadPdf()}
              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              {pdfDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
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

        {/* Either Live Rendered Vector PDF Viewer or Corporate A4 Document Surface */}
        {pdfViewerOpen && pdfBlobUrl ? (
          <div className="flex-1 min-h-[72vh] bg-[#e6ebe6] flex flex-col">
            <div className="px-4 py-2 bg-white border-b border-[#e6ebe6] flex items-center justify-between text-xs no-print">
              <span className="text-[#4a554a] font-semibold">
                True A4 Portrait Vector PDF Preview ({invoice.invoiceNumber}.pdf)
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
              title={`Invoice ${invoice.invoiceNumber} PDF`}
              className="w-full flex-1 min-h-[68vh] border-0"
            />
          </div>
        ) : (
          <div className="overflow-auto flex-1 bg-[#ebebeb] p-3 sm:p-6">
            <div
              id="invoice-preview-printable"
              className="w-[210mm] min-h-[297mm] max-w-none mx-auto bg-white shadow-md border border-[#d6ded6] text-[#171c18] p-[14mm] flex flex-col justify-between"
            >
              <div className="space-y-6">
                {/* Top Accent Rule */}
                <div className="h-[3px] w-full bg-[#1b5e20] -mt-4" />

                {/* Corporate Header Band */}
                <div className="flex items-start justify-between gap-6 pb-5 border-b border-[#d2dcd2]">
                  <div className="space-y-1.5 max-w-[106mm]">
                    <div className="flex items-center gap-3">
                      <StoreImage
                        src={websiteSettings.logoUrl || ASSETS.hiOppaLogo}
                        alt={websiteSettings.websiteName || COMPANY_INFO.brandName}
                        className="h-12 w-auto object-contain"
                      />
                      <div>
                        <div className="text-lg font-extrabold tracking-tight text-[#1b5e20]">
                          {websiteSettings.websiteName || COMPANY_INFO.brandName}
                        </div>
                        <div className="text-xs font-bold text-[#171c18]">{companyName}</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#4a554a]">
                      Reg. No: {registrationNumber}
                      {taxId ? `  |  Tax / VAT ID: ${taxId}` : ''}
                    </p>
                    <p className="text-[11px] text-[#4a554a]">{officeAddress}</p>
                    <p className="text-[11px] text-[#4a554a]">
                      Tel: {phone} &nbsp;|&nbsp; Email: {email}
                    </p>
                  </div>

                  <div className="w-[72mm] text-right space-y-2">
                    <div
                      className={`text-2xl font-extrabold tracking-tight ${
                        isCancelled
                          ? 'text-[#93000a]'
                          : isDraft
                            ? 'text-[#4a554a]'
                            : 'text-[#1b5e20]'
                      }`}
                    >
                      {isDraft
                        ? 'DRAFT INVOICE'
                        : isCancelled
                          ? 'CANCELLED INVOICE'
                          : 'INVOICE'}
                    </div>
                    <div className="flex justify-end">
                      <InvoiceStatusBadge invoice={invoice} />
                    </div>
                    <div className="rounded-lg bg-[#f2f7f2] border border-[#d2dcd2] p-3 text-left text-[11px] space-y-1 tabular-nums">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a554a]">Invoice No:</span>
                        <span className="font-mono font-extrabold text-[#171c18]">
                          {invoice.invoiceNumber}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a554a]">Issue Date:</span>
                        <span className="font-bold text-[#171c18]">{invoice.issueDate}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a554a]">Due Date:</span>
                        <span
                          className={`font-bold ${
                            overdue ? 'text-[#93000a]' : 'text-[#171c18]'
                          }`}
                        >
                          {invoice.dueDate}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a554a]">Terms:</span>
                        <span className="font-bold text-[#171c18] truncate">
                          {invoice.paymentTerms}
                        </span>
                      </div>
                      {invoice.referenceCode && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#4a554a]">Reference:</span>
                          <span className="font-mono font-bold text-[#171c18]">
                            {invoice.referenceCode}
                          </span>
                        </div>
                      )}
                      {invoice.linkedOrderId && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#4a554a]">Order Ref:</span>
                          <span className="font-mono font-bold text-[#171c18]">
                            {invoice.linkedOrderId}
                          </span>
                        </div>
                      )}
                      {invoice.linkedWalkInSaleId && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#4a554a]">POS Ref:</span>
                          <span className="font-mono font-bold text-[#171c18]">
                            {invoice.linkedWalkInSaleId}
                          </span>
                        </div>
                      )}
                      {invoice.customerSource && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#4a554a]">Customer Source:</span>
                          <span className="font-bold text-[#171c18]">
                            {invoice.customerSource}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bill To & Billing Summary Band */}
                <div className="grid grid-cols-12 gap-4 text-xs">
                  <div className="col-span-7 rounded-lg bg-[#fafbfa] border border-[#d2dcd2] p-3.5 space-y-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                      BILL TO
                    </div>
                    <div className="text-sm font-extrabold text-[#171c18]">{cust.name}</div>
                    {cust.companyName && (
                      <div className="font-bold text-[#4a554a]">{cust.companyName}</div>
                    )}
                    <div className="font-mono text-[#4a554a]">Tel: {cust.phone}</div>
                    {cust.email && <div className="text-[#4a554a]">Email: {cust.email}</div>}
                    {custAddr && <div className="text-[#4a554a]">{custAddr}</div>}
                    {cust.taxId && (
                      <div className="text-[11px] font-mono text-[#717a6d]">
                        Client Tax ID: {cust.taxId}
                      </div>
                    )}
                  </div>

                  <div className="col-span-5 rounded-lg bg-[#f2f7f2] border border-[#d2dcd2] p-3.5 space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                      BILLING SUMMARY
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#4a554a]">Currency:</span>
                      <span className="font-bold">{displayCurrency}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold text-[#4a554a]">Invoice Total:</span>
                      <span className="font-extrabold text-[#1b5e20] tabular-nums">
                        {formatMoney(displayCurrency, invoice.grandTotalLkr)}
                      </span>
                    </div>
                    {!isDraft ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-[#4a554a]">Amount Paid:</span>
                          <span className="font-bold text-[#171c18] tabular-nums">
                            {formatMoney(displayCurrency, paidAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-[#d2dcd2]">
                          <span className="font-extrabold text-[#171c18]">Balance Due:</span>
                          <span
                            className={`font-extrabold tabular-nums ${
                              outstandingAmount > 0 && !isCancelled
                                ? 'text-[#93000a]'
                                : 'text-[#1b5e20]'
                            }`}
                          >
                            {formatMoney(displayCurrency, outstandingAmount)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-[#4a554a]">Status:</span>
                        <span className="font-semibold text-[#4a554a]">Editable Draft Preview</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="border border-[#d2dcd2] rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#ecf3ec] border-b border-[#a5c8a8] text-[#1b5e20] uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-2.5 font-extrabold text-center w-10">No.</th>
                        <th className="py-2.5 px-3 font-extrabold">Product / Service Description</th>
                        <th className="py-2.5 px-2.5 font-extrabold text-center w-14">Qty</th>
                        <th className="py-2.5 px-3 font-extrabold text-right w-28">Unit Price</th>
                        <th className="py-2.5 px-3 font-extrabold text-right w-24">Discount</th>
                        <th className="py-2.5 px-3 font-extrabold text-right w-28">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e6ebe6]">
                      {invoice.items.map((item, idx) => (
                        <tr key={item.id || idx} className={idx % 2 === 1 ? 'bg-[#fbfcfb]' : ''}>
                          <td className="py-2.5 px-2.5 text-center text-[#717a6d] font-mono tabular-nums align-top">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-bold text-[#171c18]">{item.title}</div>
                            {(item.sku || item.variantLabel || (item.pricingTierLabel && item.pricingType !== 'retail')) && (
                              <div className="text-[10px] text-[#717a6d] mt-0.5">
                                {[
                                  item.sku ? `SKU: ${item.sku}` : null,
                                  item.variantLabel || null,
                                  item.pricingTierLabel && item.pricingType !== 'retail'
                                    ? item.pricingTierLabel
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join('  |  ')}
                              </div>
                            )}
                            {item.description && (
                              <p className="text-[11px] text-[#4a554a] mt-1 whitespace-pre-line">
                                {item.description}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-bold tabular-nums align-top">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums align-top">
                            {formatMoney(displayCurrency, item.unitPriceLkr)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#4a554a] align-top">
                            {item.lineDiscountLkr > 0
                              ? `-${formatMoney(displayCurrency, item.lineDiscountLkr)}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold tabular-nums align-top">
                            {formatMoney(displayCurrency, item.lineTotalLkr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Bottom Grid: Payment Instructions / Notes + Totals Card */}
                <div className="grid grid-cols-12 gap-5 pt-1 items-start">
                  <div className="col-span-7 space-y-3 text-xs text-[#4a554a]">
                    {isCancelled && (
                      <div className="rounded-lg border border-[#93000a] bg-[#fff0ee] p-3.5 text-[#93000a]">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider mb-1">
                          INVOICE CANCELLED
                        </div>
                        <p>
                          Reason: {invoice.cancellationReason || 'Cancelled by authorized management.'}
                          {invoice.cancelledByEmail ? ` (${invoice.cancelledByEmail})` : ''}
                        </p>
                      </div>
                    )}

                    {primaryBank && primaryBank.accountNumber && (
                      <div className="rounded-lg bg-[#fafbfa] border border-[#d2dcd2] p-3.5 space-y-0.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20] mb-1">
                          PAYMENT INSTRUCTIONS / BANK DETAILS
                        </div>
                        <div className="font-bold text-[#171c18]">
                          {primaryBank.bankName}
                          {primaryBank.branch ? ` (${primaryBank.branch})` : ''}
                        </div>
                        <div>Account Name: {primaryBank.accountName}</div>
                        <div className="font-mono font-bold text-[#171c18]">
                          Account No: {primaryBank.accountNumber}
                        </div>
                        {contactSettings.bankInstructions && (
                          <p className="text-[11px] pt-1">{contactSettings.bankInstructions}</p>
                        )}
                      </div>
                    )}

                    {invoice.notes && (
                      <div className="rounded-lg bg-[#fafbfa] border border-[#d2dcd2] p-3.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20] mb-1">
                          NOTES
                        </div>
                        <p className="whitespace-pre-line leading-relaxed text-[#171c18]">
                          {invoice.notes}
                        </p>
                      </div>
                    )}

                    {invoice.termsAndConditions && (
                      <div className="rounded-lg bg-[#fafbfa] border border-[#d2dcd2] p-3.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20] mb-1">
                          TERMS &amp; CONDITIONS
                        </div>
                        <p className="whitespace-pre-line leading-relaxed text-[#4a554a] text-[11px]">
                          {invoice.termsAndConditions}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="col-span-5 rounded-lg bg-[#fafbfa] border border-[#d2dcd2] p-4 space-y-2 text-xs">
                    {invoice.lineDiscountTotalLkr > 0 && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-[#4a554a]">Gross Items ({invoice.itemCount})</span>
                          <span className="tabular-nums font-semibold">
                            {formatMoney(displayCurrency, grossItemsTotal)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#1b5e20]">
                          <span>Item Discounts</span>
                          <span className="tabular-nums font-bold">
                            &minus;{formatMoney(displayCurrency, invoice.lineDiscountTotalLkr)}
                          </span>
                        </div>
                      </>
                    )}

                    <div className="flex justify-between font-bold text-[#171c18]">
                      <span>Subtotal</span>
                      <span className="tabular-nums">
                        {formatMoney(displayCurrency, invoice.subtotalLkr)}
                      </span>
                    </div>

                    {invoice.invoiceDiscountAmountLkr > 0 && (
                      <div className="flex justify-between text-[#1b5e20]">
                        <span>
                          Overall Discount
                          {invoice.invoiceDiscountType === 'percentage'
                            ? ` (${invoice.invoiceDiscountValue}%)`
                            : ''}
                        </span>
                        <span className="tabular-nums font-bold">
                          &minus;{formatMoney(displayCurrency, invoice.invoiceDiscountAmountLkr)}
                        </span>
                      </div>
                    )}

                    {invoice.additionalChargeLkr > 0 && (
                      <div className="flex justify-between">
                        <span className="text-[#4a554a]">Additional Charges</span>
                        <span className="tabular-nums font-bold">
                          {formatMoney(displayCurrency, invoice.additionalChargeLkr)}
                        </span>
                      </div>
                    )}

                    {(invoice.taxRatePercent > 0 || invoice.taxAmountLkr > 0) && (
                      <div className="flex justify-between">
                        <span className="text-[#4a554a]">
                          Tax ({invoice.taxRatePercent}% on{' '}
                          {formatMoney(displayCurrency, taxableSubtotal)})
                        </span>
                        <span className="tabular-nums font-bold">
                          {formatMoney(displayCurrency, invoice.taxAmountLkr)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center px-2.5 py-2 rounded bg-[#f2f7f2] border border-[#1b5e20] text-sm font-extrabold text-[#1b5e20]">
                      <span>Grand Total</span>
                      <span className="tabular-nums">
                        {formatMoney(displayCurrency, invoice.grandTotalLkr)}
                      </span>
                    </div>

                    {!isDraft && (
                      <>
                        <div className="flex justify-between pt-1">
                          <span className="text-[#4a554a]">Paid Amount</span>
                          <span className="font-bold text-[#1b5e20] tabular-nums">
                            {formatMoney(displayCurrency, paidAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between font-extrabold">
                          <span className="text-[#171c18]">Outstanding Balance</span>
                          <span
                            className={`tabular-nums ${
                              outstandingAmount > 0 && !isCancelled
                                ? 'text-[#93000a]'
                                : 'text-[#1b5e20]'
                            }`}
                          >
                            {formatMoney(displayCurrency, outstandingAmount)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Signatures & Official Footer */}
              <div className="pt-10 space-y-6">
                <div className="flex items-end justify-between text-xs">
                  <div>
                    <div className="w-56 border-t border-[#4a554a] pt-1.5 font-bold">
                      Authorized Signatory
                    </div>
                    <div className="text-[11px] text-[#717a6d]">
                      Prepared by: {invoice.issuedByEmail || invoice.createdByEmail || companyName}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="w-56 border-t border-[#4a554a] pt-1.5 font-bold">
                      Customer Acceptance / Received By
                    </div>
                    <div className="text-[11px] text-[#717a6d]">Signature &amp; Company Stamp</div>
                  </div>
                </div>

                <div className="text-center text-[11px] italic text-[#4a554a]">
                  Thank you for your business. For billing inquiries, contact {email} or {phone}.
                </div>

                <div className="pt-2 border-t border-[#d2dcd2] flex items-center justify-between text-[10px] text-[#717a6d]">
                  <span>
                    {companyName} &bull; Reg: {registrationNumber}
                  </span>
                  <span>{isDraft ? 'DRAFT PREVIEW' : 'OFFICIAL COMMERCIAL INVOICE'}</span>
                  <span>Page 1 of 1</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
