'use client';

import React from 'react';
import { CheckCircle2, FileDown, FileText, Lock, Printer, X } from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { COMPANY_INFO } from '@/lib/catalog';
import { BusinessSettings, InvoiceRecord } from '@/lib/types';

export interface InvoicePreviewData {
  invoiceNumber: string;
  isDraftNumber: boolean;
  status: 'draft' | 'issued';
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency: string;
  referenceCode?: string;
  linkedOrderId?: string;
  linkedWalkInSaleId?: string;
  customerSnapshot: InvoiceRecord['customerSnapshot'];
  items: InvoiceRecord['items'];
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
  createdByEmail?: string;
  issuedByEmail?: string;
  issuedAt?: string;
}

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
}: {
  invoice: InvoicePreviewData;
  businessSettings?: BusinessSettings | null;
  onClose: () => void;
}) {
  const { websiteSettings, contactSettings } = useCms();
  const displayCurrency = invoice.currency || websiteSettings.currencyCode || 'LKR';

  const companyName = businessSettings?.companyName || COMPANY_INFO.legalEntity;
  const registrationNumber = businessSettings?.registrationNumber || COMPANY_INFO.registrationNo;
  const taxId = businessSettings?.taxId;
  const officeAddress =
    businessSettings?.headquartersAddress ||
    contactSettings.officeAddress ||
    'Matara Headquarters, Sri Lanka';

  const handlePrintOrPdf = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const grossItemsTotal = invoice.items.reduce(
    (sum, item) => sum + Number(item.unitPriceLkr || 0) * Number(item.quantity || 0),
    0
  );
  const taxableSubtotal = Math.max(
    0,
    Number(invoice.subtotalLkr || 0) - Number(invoice.invoiceDiscountAmountLkr || 0)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="fixed inset-0 bg-black/55 no-print" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Action Bar (hidden during print) */}
        <div className="px-5 py-3.5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#1b5e20]">
            {invoice.status === 'issued' ? (
              <CheckCircle2 className="w-4 h-4 text-[#388e3c]" />
            ) : (
              <FileText className="w-4 h-4 text-[#717a6d]" />
            )}
            <span>
              {invoice.status === 'issued' ? 'Issued Commercial Invoice' : 'Draft Invoice Preview'} —{' '}
              <span className="font-mono">{invoice.invoiceNumber}</span>
            </span>
            {invoice.status === 'issued' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-extrabold uppercase text-[#1b5e20]">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintOrPdf}
              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Invoice</span>
            </button>
            <button
              type="button"
              onClick={handlePrintOrPdf}
              className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              title="Choose 'Save as PDF' as the printer destination"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Save as PDF</span>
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

        {/* Printable Document Surface */}
        <div className="overflow-y-auto p-6 sm:p-10" id="invoice-preview-printable">
          <div className="space-y-7 text-[#171c18]">
            {/* Brand & Legal Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pb-6 border-b border-[#e6ebe6]">
              <div className="space-y-1.5">
                <div className="flex items-center gap-3">
                  <StoreImage
                    src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
                    alt={websiteSettings.websiteName || 'HI OPPA'}
                    className="h-10 w-auto object-contain"
                  />
                  <div>
                    <div className="text-lg font-extrabold tracking-tight text-[#1b5e20]">
                      {websiteSettings.websiteName || 'HI OPPA'}
                    </div>
                    <div className="text-xs font-bold text-[#4a554a]">{companyName}</div>
                  </div>
                </div>
                <p className="text-[11px] text-[#4a554a]">
                  Reg. No: {registrationNumber}
                  {taxId ? ` • Tax / VAT ID: ${taxId}` : ''}
                </p>
                <p className="text-[11px] text-[#4a554a]">{officeAddress}</p>
                <p className="text-[11px] text-[#4a554a]">
                  Tel: {contactSettings.whatsappDisplay || contactSettings.primaryPhone || '+94'} &bull;{' '}
                  {contactSettings.email || 'hioppa.lk@gmail.com'}
                </p>
              </div>

              <div className="sm:text-right space-y-1.5">
                <div
                  className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                    invoice.status === 'issued'
                      ? 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] border border-[#c0c9bb] text-[#4a554a]'
                  }`}
                >
                  {invoice.status === 'issued' ? 'COMMERCIAL INVOICE' : 'DRAFT INVOICE PREVIEW'}
                </div>
                <div className="text-lg font-mono font-extrabold text-[#171c18]">
                  {invoice.invoiceNumber}
                </div>
                <div className="text-xs text-[#4a554a] space-y-0.5 tabular-nums">
                  <div>
                    <span className="font-semibold text-[#171c18]">Issue Date:</span>{' '}
                    {invoice.issueDate}
                  </div>
                  <div>
                    <span className="font-semibold text-[#171c18]">Due Date:</span>{' '}
                    {invoice.dueDate}
                  </div>
                  <div>
                    <span className="font-semibold text-[#171c18]">Payment Terms:</span>{' '}
                    {invoice.paymentTerms}
                  </div>
                </div>
              </div>
            </div>

            {/* Bill To & References */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 text-xs">
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Bill To
                </div>
                <div className="font-extrabold text-sm text-[#171c18] flex flex-wrap items-center gap-2">
                  <span>{invoice.customerSnapshot.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-white border border-[#e6ebe6] text-[9px] font-bold uppercase text-[#4a554a]">
                    {invoice.customerSnapshot.customerType === 'registered'
                      ? 'Registered Customer'
                      : 'Manual Client'}
                  </span>
                </div>
                {invoice.customerSnapshot.companyName && (
                  <div className="font-semibold text-[#171c18]">
                    {invoice.customerSnapshot.companyName}
                  </div>
                )}
                <div className="font-mono text-[#4a554a]">{invoice.customerSnapshot.phone}</div>
                {invoice.customerSnapshot.email && (
                  <div className="text-[#4a554a]">{invoice.customerSnapshot.email}</div>
                )}
                {(invoice.customerSnapshot.addressLine ||
                  invoice.customerSnapshot.city ||
                  invoice.customerSnapshot.district) && (
                  <div className="text-[#4a554a]">
                    {[
                      invoice.customerSnapshot.addressLine,
                      invoice.customerSnapshot.city,
                      invoice.customerSnapshot.district,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
                {invoice.customerSnapshot.taxId && (
                  <div className="text-[11px] font-mono text-[#4a554a]">
                    Client Tax ID: {invoice.customerSnapshot.taxId}
                  </div>
                )}
              </div>

              <div className="space-y-1 sm:text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Invoice Metadata
                </div>
                <div>
                  <span className="text-[#4a554a]">Currency: </span>
                  <span className="font-bold">{displayCurrency}</span>
                </div>
                {invoice.referenceCode && (
                  <div>
                    <span className="text-[#4a554a]">Reference / PO: </span>
                    <span className="font-mono font-bold">{invoice.referenceCode}</span>
                  </div>
                )}
                {invoice.linkedOrderId && (
                  <div>
                    <span className="text-[#4a554a]">Linked Website Order: </span>
                    <span className="font-mono font-bold">{invoice.linkedOrderId}</span>
                  </div>
                )}
                {invoice.linkedWalkInSaleId && (
                  <div>
                    <span className="text-[#4a554a]">Linked Walk-in Sale: </span>
                    <span className="font-mono font-bold">{invoice.linkedWalkInSaleId}</span>
                  </div>
                )}
                {(invoice.issuedByEmail || invoice.createdByEmail) && (
                  <div className="text-[11px] text-[#4a554a]">
                    {invoice.status === 'issued' ? 'Issued by: ' : 'Prepared by: '}
                    <span className="font-semibold text-[#171c18]">
                      {invoice.issuedByEmail || invoice.createdByEmail}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="border border-[#e6ebe6] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-extrabold w-10">#</th>
                    <th className="py-2.5 px-3 font-extrabold">Item &amp; Description</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Unit Price</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">Qty</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Line Disc.</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {invoice.items.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td className="py-2.5 px-3 text-[#717a6d] font-mono tabular-nums align-top">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-bold text-[#171c18]">{item.title}</div>
                        <div className="text-[10px] text-[#717a6d] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="uppercase font-bold text-[#388e3c]">
                            {item.itemType === 'erp_product' ? 'ERP SKU' : 'Custom Item'}
                          </span>
                          {item.sku && <span className="font-mono">&bull; {item.sku}</span>}
                          {item.variantLabel && <span>&bull; {item.variantLabel}</span>}
                          {item.pricingTierLabel && item.pricingType !== 'retail' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] font-bold">
                              {item.pricingTierLabel}
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-[11px] text-[#4a554a] mt-1 whitespace-pre-line">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums align-top">
                        {formatMoney(displayCurrency, item.unitPriceLkr)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums align-top">
                        {item.quantity}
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

            {/* Notes & Financial Breakdown */}
            <div className="flex flex-col sm:flex-row justify-between gap-6 pt-1">
              <div className="flex-1 space-y-3 text-xs text-[#4a554a]">
                {invoice.notes && (
                  <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c] mb-1">
                      Invoice Notes
                    </div>
                    <p className="whitespace-pre-line leading-relaxed text-[#171c18]">
                      {invoice.notes}
                    </p>
                  </div>
                )}

                {invoice.termsAndConditions && (
                  <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c] mb-1">
                      Terms &amp; Conditions
                    </div>
                    <p className="whitespace-pre-line leading-relaxed text-[#4a554a]">
                      {invoice.termsAndConditions}
                    </p>
                  </div>
                )}
              </div>

              <div className="w-full sm:w-80 shrink-0 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 space-y-2 text-xs self-start">
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Gross Line Items ({invoice.itemCount})</span>
                  <span className="font-semibold tabular-nums">
                    {formatMoney(displayCurrency, grossItemsTotal)}
                  </span>
                </div>

                {invoice.lineDiscountTotalLkr > 0 && (
                  <div className="flex justify-between text-[#1b5e20]">
                    <span>Line Discounts Total</span>
                    <span className="font-bold tabular-nums">
                      &minus;{formatMoney(displayCurrency, invoice.lineDiscountTotalLkr)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between pt-1 border-t border-[#e6ebe6]">
                  <span className="font-bold text-[#171c18]">Net Line Subtotal</span>
                  <span className="font-bold tabular-nums">
                    {formatMoney(displayCurrency, invoice.subtotalLkr)}
                  </span>
                </div>

                {invoice.invoiceDiscountAmountLkr > 0 && (
                  <div className="flex justify-between text-[#1b5e20]">
                    <span>
                      Invoice Discount
                      {invoice.invoiceDiscountType === 'percentage'
                        ? ` (${invoice.invoiceDiscountValue}%)`
                        : ''}
                    </span>
                    <span className="font-bold tabular-nums">
                      &minus;{formatMoney(displayCurrency, invoice.invoiceDiscountAmountLkr)}
                    </span>
                  </div>
                )}

                {invoice.taxRatePercent > 0 || invoice.taxAmountLkr > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#4a554a]">
                      Tax ({invoice.taxRatePercent}% on {formatMoney(displayCurrency, taxableSubtotal)})
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatMoney(displayCurrency, invoice.taxAmountLkr)}
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between text-[#717a6d]">
                    <span>Tax (0%)</span>
                    <span className="tabular-nums">{formatMoney(displayCurrency, 0)}</span>
                  </div>
                )}

                {invoice.additionalChargeLkr > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#4a554a]">Additional Charges</span>
                    <span className="font-bold tabular-nums">
                      {formatMoney(displayCurrency, invoice.additionalChargeLkr)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between pt-2.5 border-t border-[#c0c9bb] text-sm font-extrabold text-[#1b5e20]">
                  <span>Grand Total</span>
                  <span className="tabular-nums">
                    {formatMoney(displayCurrency, invoice.grandTotalLkr)}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-center pt-4 border-t border-dashed border-[#c0c9bb] text-[10px] text-[#717a6d]">
              {invoice.status === 'draft'
                ? 'DRAFT PREVIEW — Not yet assigned an official sequential HI OPPA invoice number.'
                : `Official Commercial Invoice • ${companyName} • Reg: ${registrationNumber}`}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
