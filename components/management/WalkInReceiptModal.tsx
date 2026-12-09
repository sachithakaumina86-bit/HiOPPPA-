'use client';

import React from 'react';
import { CheckCircle2, FileDown, Printer, X } from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { COMPANY_INFO } from '@/lib/catalog';
import { WalkInSaleRecord } from '@/lib/types';

function formatPaymentMethodLabel(method: WalkInSaleRecord['paymentMethod']): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'card':
      return 'Card Payment';
    default:
      return 'Other';
  }
}

function formatPaymentStatusLabel(status: WalkInSaleRecord['paymentStatus']): string {
  switch (status) {
    case 'paid':
      return 'PAID';
    case 'partially_paid':
      return 'PARTIALLY PAID';
    default:
      return 'UNPAID';
  }
}

export function WalkInReceiptModal({
  sale,
  onClose,
}: {
  sale: WalkInSaleRecord;
  onClose: () => void;
}) {
  const { websiteSettings, contactSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const handlePrintOrPdf = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const formattedDateTime = sale.createdAt
    ? new Date(sale.createdAt).toLocaleString('en-LK', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : sale.saleDate;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="fixed inset-0 bg-black/55 no-print" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Bar (hidden on print) */}
        <div className="px-5 py-3.5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#1b5e20]">
            <CheckCircle2 className="w-4 h-4 text-[#388e3c]" />
            <span>Direct Office Sale Receipt — {sale.saleId}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintOrPdf}
              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={handlePrintOrPdf}
              className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              title="Choose 'Save as PDF' as the destination in the print dialog"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Save as PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 rounded-lg text-[#4a554a] hover:bg-white border border-transparent hover:border-[#e6ebe6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Canvas */}
        <div className="overflow-y-auto p-6 sm:p-8" id="walkin-receipt-printable">
          <div className="space-y-6 text-[#171c18]">
            {/* Brand & Legal Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#e6ebe6]">
              <div className="space-y-1.5">
                <div className="flex items-center gap-3">
                  <StoreImage
                    src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
                    alt={websiteSettings.websiteName || 'HI OPPA'}
                    className="h-9 w-auto object-contain"
                  />
                  <div>
                    <div className="text-base font-extrabold tracking-tight text-[#1b5e20]">
                      {websiteSettings.websiteName || 'HI OPPA'}
                    </div>
                    <div className="text-[11px] font-bold text-[#4a554a]">
                      {COMPANY_INFO.legalEntity}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[#4a554a]">
                  Reg. No: {COMPANY_INFO.registrationNo} &bull;{' '}
                  {contactSettings.officeAddress || 'Matara Headquarters, Sri Lanka'}
                </p>
                <p className="text-[11px] text-[#4a554a]">
                  Tel: {contactSettings.whatsappDisplay || contactSettings.primaryPhone || '+94'} &bull;{' '}
                  {contactSettings.email || 'hioppa.lk@gmail.com'}
                </p>
              </div>

              <div className="sm:text-right space-y-1">
                <div className="inline-block px-2.5 py-1 rounded-md bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase tracking-wider">
                  Walk-in Direct Office Receipt
                </div>
                <div className="text-sm font-mono font-extrabold text-[#171c18]">{sale.saleId}</div>
                <div className="text-[11px] text-[#4a554a] tabular-nums">{formattedDateTime}</div>
                <div className="text-[11px] font-bold text-[#388e3c]">
                  Cashier / Owner: {sale.recordedByEmail}
                </div>
              </div>
            </div>

            {/* Customer & Payment Status Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 text-xs">
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Customer Details
                </div>
                <div className="font-extrabold text-[#171c18] flex items-center gap-2">
                  <span>{sale.customerName}</span>
                  <span className="px-1.5 py-0.5 rounded bg-white border border-[#e6ebe6] text-[9px] font-bold uppercase text-[#4a554a]">
                    {sale.customerType === 'guest' ? 'Guest' : 'Registered'}
                  </span>
                </div>
                <div className="text-[#4a554a] font-mono">{sale.customerPhone}</div>
                {sale.customerEmail && <div className="text-[#4a554a]">{sale.customerEmail}</div>}
              </div>

              <div className="space-y-1 sm:text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Settlement Details
                </div>
                <div>
                  <span className="text-[#4a554a]">Method: </span>
                  <span className="font-bold">{formatPaymentMethodLabel(sale.paymentMethod)}</span>
                </div>
                <div>
                  <span className="text-[#4a554a]">Status: </span>
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                      sale.paymentStatus === 'paid'
                        ? 'bg-[#1b5e20] text-white'
                        : sale.paymentStatus === 'partially_paid'
                        ? 'bg-[#e8f5e9] border border-[#81c784] text-[#1b5e20]'
                        : 'bg-[#ffdad6]/70 text-[#93000a]'
                    }`}
                  >
                    {formatPaymentStatusLabel(sale.paymentStatus)}
                  </span>
                </div>
                {sale.paymentReference && (
                  <div className="text-[11px] text-[#4a554a] font-mono">
                    Ref: {sale.paymentReference}
                  </div>
                )}
              </div>
            </div>

            {/* Line Items */}
            <div className="border border-[#e6ebe6] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-extrabold">Item &amp; SKU</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Unit Price</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">Qty</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {sale.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#171c18]">{item.productName}</div>
                        <div className="text-[10px] text-[#717a6d] font-mono">
                          {item.sku} &bull; {item.variantLabel}
                          {item.pricingTierLabel && item.pricingType !== 'retail'
                            ? ` · ${item.pricingTierLabel}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {currency} {item.unitPriceLkr.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold tabular-nums">
                        {currency} {item.lineTotalLkr.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Balance Summary */}
            <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
              <div className="text-[11px] text-[#4a554a] space-y-1 max-w-xs">
                {sale.notes && (
                  <p>
                    <span className="font-bold text-[#171c18]">Sale Notes:</span> {sale.notes}
                  </p>
                )}
                {sale.paymentNotes && (
                  <p>
                    <span className="font-bold text-[#171c18]">Payment Notes:</span>{' '}
                    {sale.paymentNotes}
                  </p>
                )}
                <p className="text-[10px] text-[#717a6d] pt-1">
                  100% Authentic Korean Imports — Direct Office Purchase ({sale.itemCount} unit
                  {sale.itemCount === 1 ? '' : 's'}).
                </p>
              </div>

              <div className="w-full sm:w-72 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Total Amount</span>
                  <span className="font-bold tabular-nums">
                    {currency} {sale.subtotalLkr.toLocaleString()}
                  </span>
                </div>
                {sale.discountLkr > 0 && (
                  <div className="flex justify-between text-[#1b5e20]">
                    <span>Authorized Discount</span>
                    <span className="font-bold tabular-nums">
                      &minus;{currency} {sale.discountLkr.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-[#e6ebe6] text-sm font-extrabold text-[#171c18]">
                  <span>Final Payable</span>
                  <span className="tabular-nums">
                    {currency} {sale.finalPayableLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-[#1b5e20] font-bold">
                  <span>Amount Paid</span>
                  <span className="tabular-nums">
                    {currency} {sale.amountPaidLkr.toLocaleString()}
                  </span>
                </div>
                {typeof sale.changeDueLkr === 'number' && sale.changeDueLkr > 0 && (
                  <div className="flex justify-between text-[#4a554a]">
                    <span>
                      Cash Tendered ({currency} {(sale.cashTenderedLkr || 0).toLocaleString()})
                    </span>
                    <span className="font-bold tabular-nums">
                      Change: {currency} {sale.changeDueLkr.toLocaleString()}
                    </span>
                  </div>
                )}
                <div
                  className={`flex justify-between pt-2 border-t border-[#e6ebe6] font-extrabold ${
                    sale.outstandingBalanceLkr > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
                  }`}
                >
                  <span>Outstanding Balance</span>
                  <span className="tabular-nums">
                    {currency} {sale.outstandingBalanceLkr.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {sale.paymentHistory && sale.paymentHistory.length > 1 && (
              <div className="pt-3 border-t border-[#e6ebe6] space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Payment Installment Log
                </div>
                <div className="space-y-1 text-[11px]">
                  {sale.paymentHistory.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between bg-[#f5f7f5] px-3 py-1.5 rounded-lg"
                    >
                      <span>
                        {new Date(p.recordedAt).toLocaleDateString()} &bull;{' '}
                        {formatPaymentMethodLabel(p.paymentMethod)}
                        {p.referenceNumber ? ` (${p.referenceNumber})` : ''}
                      </span>
                      <span className="font-bold text-[#1b5e20] tabular-nums">
                        {currency} {p.amountLkr.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-center pt-4 border-t border-dashed border-[#c0c9bb] text-[10px] text-[#717a6d]">
              Thank you for shopping at HI OPPA &bull; {COMPANY_INFO.legalEntity}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
