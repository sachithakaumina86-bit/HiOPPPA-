'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  Plus,
  Printer,
  Receipt,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { WalkInReceiptModal } from '@/components/management/WalkInReceiptModal';
import {
  PackagingIntegrationBundle,
  PackagingRequirementsCard,
} from '@/components/management/packaging/PackagingRequirementsCard';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DateFilterPreset,
  DateRangeValue,
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
} from '@/lib/analytics-utils';
import { exportToSafeCsv, ManagementActor } from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  InvoiceRecord,
  WalkInPaymentMethod,
  WalkInPaymentStatus,
  WalkInSaleRecord,
} from '@/lib/types';
import { recordWalkInFollowUpPayment } from '@/lib/walkin-sales-service';

const DATE_PRESETS: { key: DateFilterPreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7_days', label: 'Last 7 Days' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'custom', label: 'Custom' },
];

function formatMethodLabel(method: WalkInPaymentMethod): string {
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

function formatPayStatusBadge(status: WalkInPaymentStatus): string {
  if (status === 'paid') return 'bg-[#1b5e20] text-white';
  if (status === 'partially_paid') return 'bg-[#e8f5e9] border border-[#81c784] text-[#1b5e20]';
  return 'bg-[#ffdad6]/70 text-[#93000a]';
}

export function WalkInSalesHistoryModule({
  walkInSales,
  invoices = [],
  packagingBundle,
}: {
  walkInSales: WalkInSaleRecord[];
  invoices?: InvoiceRecord[];
  packagingBundle?: PackagingIntegrationBundle;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const basePath = role === 'owner' ? '/owner' : '/director';
  const canCreate = hasPermission('walkInSales', 'create');
  const canEdit = hasPermission('walkInSales', 'edit');
  const canExport = hasPermission('walkInSales', 'export');
  const canViewInvoices = role === 'owner' || hasPermission('invoices', 'view');
  const canCreateInvoices = role === 'owner' || (canViewInvoices && hasPermission('invoices', 'create'));

  const activeInvoiceByWalkInId = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    for (const inv of invoices) {
      if (inv.linkedWalkInSaleId && inv.status !== 'cancelled') {
        map.set(inv.linkedWalkInSaleId, inv);
      }
    }
    return map;
  }, [invoices]);

  const actor: ManagementActor | null =
    user && role
      ? { uid: user.uid, email: user.email || 'staff', role }
      : null;

  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | WalkInPaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | WalkInPaymentStatus>('all');
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'all', startDate: today, endDate: today };
  });

  const [detailSale, setDetailSale] = useState<WalkInSaleRecord | null>(null);
  const [receiptSale, setReceiptSale] = useState<WalkInSaleRecord | null>(null);
  const [settleSale, setSettleSale] = useState<WalkInSaleRecord | null>(null);
  const [settleAmount, setSettleAmount] = useState(0);
  const [settleMethod, setSettleMethod] = useState<WalkInPaymentMethod>('cash');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settling, setSettling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dateBounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return walkInSales.filter((sale) => {
      if (!isDateInRange(sale.saleDate || sale.createdAt, dateBounds)) return false;
      if (methodFilter !== 'all' && sale.paymentMethod !== methodFilter) return false;
      if (statusFilter !== 'all' && sale.paymentStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        sale.saleId.toLowerCase().includes(q) ||
        sale.customerName.toLowerCase().includes(q) ||
        sale.customerPhone.toLowerCase().includes(q) ||
        sale.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [dateBounds, methodFilter, searchQuery, statusFilter, walkInSales]);

  const summary = useMemo(() => {
    const active = filteredSales.filter((s) => s.saleStatus !== 'voided');
    return {
      count: active.length,
      totalBilled: active.reduce((sum, s) => sum + (s.finalPayableLkr || 0), 0),
      totalCollected: active.reduce((sum, s) => sum + (s.amountPaidLkr || 0), 0),
      totalOutstanding: active.reduce((sum, s) => sum + (s.outstandingBalanceLkr || 0), 0),
    };
  }, [filteredSales]);

  const openSettleModal = (sale: WalkInSaleRecord) => {
    setSettleSale(sale);
    setSettleAmount(sale.outstandingBalanceLkr || 0);
    setSettleMethod('cash');
    setSettleRef('');
    setSettleNotes('');
    setError(null);
  };

  const handleSettleBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canEdit || !settleSale || settling) return;
    setSettling(true);
    setError(null);
    try {
      const updated = await recordWalkInFollowUpPayment(
        {
          sale: settleSale,
          amountLkr: settleAmount,
          paymentMethod: settleMethod,
          referenceNumber: settleRef,
          notes: settleNotes,
        },
        actor
      );
      setNotice(
        `Updated ${updated.saleId}: Paid ${currency} ${updated.amountPaidLkr.toLocaleString()}, Balance ${currency} ${updated.outstandingBalanceLkr.toLocaleString()} (${updated.paymentStatus.replace('_', ' ').toUpperCase()}).`
      );
      setSettleSale(null);
      if (detailSale?.saleId === updated.saleId) {
        setDetailSale(updated);
      }
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to record balance settlement.'));
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Walk-in Sales</span>
          <div className="text-xl font-extrabold text-[#171c18] tabular-nums">{summary.count}</div>
          <p className="text-[10px] text-[#717a6d]">In selected filter window</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">
            Total Walk-in Revenue
          </span>
          <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
            {currency} {summary.totalBilled.toLocaleString()}
          </div>
          <p className="text-[10px] text-[#717a6d]">Final payable total</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#a5d6a7] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#1b5e20]">Amount Collected</span>
          <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
            {currency} {summary.totalCollected.toLocaleString()}
          </div>
          <p className="text-[10px] text-[#388e3c]">Verified direct counter receipts</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">
            Outstanding Receivables
          </span>
          <div
            className={`text-xl font-extrabold tabular-nums ${
              summary.totalOutstanding > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
            }`}
          >
            {currency} {summary.totalOutstanding.toLocaleString()}
          </div>
          <p className="text-[10px] text-[#717a6d]">From partially paid / unpaid bills</p>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Sales ID, customer, mobile, product..."
                className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-64"
              />
            </div>

            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | WalkInPaymentMethod)}
              className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Payment Methods</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card Payment</option>
              <option value="other">Other</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | WalkInPaymentStatus)}
              className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Paid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <button
                type="button"
                onClick={() =>
                  exportToSafeCsv(
                    `hioppa-walkin-sales-${formatIsoDate(new Date())}.csv`,
                    [
                      'Sales ID',
                      'Date',
                      'Customer Type',
                      'Customer Name',
                      'Mobile',
                      'Items',
                      'Subtotal (LKR)',
                      'Discount (LKR)',
                      'Final Payable (LKR)',
                      'Amount Paid (LKR)',
                      'Outstanding (LKR)',
                      'Payment Method',
                      'Payment Status',
                      'Sale Status',
                    ],
                    filteredSales.map((s) => [
                      s.saleId,
                      s.saleDate,
                      s.customerType,
                      s.customerName,
                      s.customerPhone,
                      s.items.map((it) => `${it.productName} x${it.quantity}`).join('; '),
                      s.subtotalLkr,
                      s.discountLkr,
                      s.finalPayableLkr,
                      s.amountPaidLkr,
                      s.outstandingBalanceLkr,
                      formatMethodLabel(s.paymentMethod),
                      s.paymentStatus,
                      s.saleStatus,
                    ])
                  )
                }
                className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>Export CSV</span>
              </button>
            )}
            {canCreate && (
              <Link
                href={`${basePath}/walk-in-sales`}
                className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>New Walk-in Sale</span>
              </Link>
            )}
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#e6ebe6]">
          <Calendar className="w-3.5 h-3.5 text-[#1b5e20]" />
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Period:</span>
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setDateRange((prev) => ({ ...prev, preset: p.key }))}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                dateRange.preset === p.key
                  ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]'
                  : 'text-[#4a554a] hover:bg-[#f5f7f5]'
              }`}
            >
              {p.label}
            </button>
          ))}
          {dateRange.preset === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={dateRange.startDate}
                onChange={(e) => setDateRange((prev) => ({ ...prev, startDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
              <span className="text-[#717a6d]">&rarr;</span>
              <input
                type="date"
                value={dateRange.endDate}
                onChange={(e) => setDateRange((prev) => ({ ...prev, endDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Walk-in Sales Table */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {filteredSales.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Receipt className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No walk-in sales match this filter</p>
            <p className="text-xs text-[#4a554a]">
              Record direct office customer purchases from the Walk-in POS counter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Sales ID</th>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Mobile Number</th>
                  <th className="py-3 px-4 font-extrabold">Products Purchased</th>
                  <th className="py-3 px-4 font-extrabold">Total / Balance</th>
                  <th className="py-3 px-4 font-extrabold">Payment Method</th>
                  <th className="py-3 px-4 font-extrabold">Payment Status</th>
                  <th className="py-3 px-4 font-extrabold">Sale Date</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {filteredSales.map((sale) => (
                  <tr key={sale.saleId} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4 font-mono font-bold text-[#1b5e20] whitespace-nowrap">
                      {sale.saleId}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#171c18]">{sale.customerName}</div>
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[9px] font-bold uppercase text-[#4a554a]">
                        {sale.customerType === 'guest' ? 'Guest Customer' : 'Registered'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#4a554a] whitespace-nowrap">
                      {sale.customerPhone}
                    </td>
                    <td className="py-3 px-4 max-w-[220px]">
                      <div className="font-semibold text-[#171c18] truncate">
                        {sale.items[0]?.productName || 'Walk-in Items'}
                        {sale.items.length > 1 ? ` (+${sale.items.length - 1} more)` : ''}
                      </div>
                      <div className="text-[10px] text-[#717a6d]">{sale.itemCount} unit(s)</div>
                    </td>
                    <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                      <div className="font-extrabold text-[#171c18]">
                        {currency} {sale.finalPayableLkr.toLocaleString()}
                      </div>
                      {sale.outstandingBalanceLkr > 0 ? (
                        <div className="text-[10px] font-bold text-[#ba1a1a]">
                          Bal: {currency} {sale.outstandingBalanceLkr.toLocaleString()}
                        </div>
                      ) : (
                        <div className="text-[10px] text-[#388e3c]">Settled</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      {formatMethodLabel(sale.paymentMethod)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${formatPayStatusBadge(
                          sale.paymentStatus
                        )}`}
                      >
                        {sale.paymentStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#4a554a] font-mono whitespace-nowrap">
                      {sale.saleDate || (sale.createdAt || '').slice(0, 10)}
                    </td>
                    <td className="py-3 px-4 uppercase text-[10px] font-bold text-[#1b5e20]">
                      {sale.saleStatus}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {(() => {
                        const linkedInv = activeInvoiceByWalkInId.get(sale.id || sale.saleId);
                        if (linkedInv && canViewInvoices) {
                          return (
                            <Link
                              href={`${basePath}/invoices?tab=registry&invoiceId=${encodeURIComponent(linkedInv.id)}`}
                              className="px-2 py-1 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] text-[10px] font-mono font-bold inline-flex items-center gap-1"
                              title={`View linked invoice ${linkedInv.invoiceNumber}`}
                            >
                              <FileText className="w-3 h-3" />
                              <span>{linkedInv.invoiceNumber}</span>
                            </Link>
                          );
                        }
                        if (!linkedInv && canCreateInvoices && sale.saleStatus !== 'voided') {
                          return (
                            <Link
                              href={`${basePath}/invoices?walkInSaleId=${encodeURIComponent(sale.id || sale.saleId)}`}
                              className="px-2 py-1 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#1b5e20] text-[10px] font-bold inline-flex items-center gap-1"
                              title="Create invoice from this walk-in sale"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Invoice</span>
                            </Link>
                          );
                        }
                        return null;
                      })()}
                      <button
                        type="button"
                        onClick={() => setDetailSale(sale)}
                        className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#171c18] inline-flex"
                        title="View sale details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReceiptSale(sale)}
                        className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] inline-flex"
                        title="Print / Save Receipt PDF"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {canEdit && sale.outstandingBalanceLkr > 0 && sale.saleStatus !== 'voided' && (
                        <button
                          type="button"
                          onClick={() => openSettleModal(sale)}
                          className="px-2.5 py-1 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <Wallet className="w-3 h-3" />
                          <span>Settle</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sale Detail Modal */}
      {detailSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDetailSale(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Direct Office Walk-in Sale
                </div>
                <h3 className="text-base font-extrabold font-mono text-[#171c18]">
                  {detailSale.saleId}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const linkedInv = activeInvoiceByWalkInId.get(detailSale.id || detailSale.saleId);
                  if (linkedInv && canViewInvoices) {
                    return (
                      <Link
                        href={`${basePath}/invoices?tab=registry&invoiceId=${encodeURIComponent(linkedInv.id)}`}
                        className="h-8 px-3 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Invoice {linkedInv.invoiceNumber}</span>
                      </Link>
                    );
                  }
                  if (!linkedInv && canCreateInvoices && detailSale.saleStatus !== 'voided') {
                    return (
                      <Link
                        href={`${basePath}/invoices?walkInSaleId=${encodeURIComponent(detailSale.id || detailSale.saleId)}`}
                        className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Create Invoice</span>
                      </Link>
                    );
                  }
                  return null;
                })()}
                <button
                  type="button"
                  onClick={() => setReceiptSale(detailSale)}
                  className="h-8 px-3 rounded-lg bg-[#1b5e20] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Receipt / PDF</span>
                </button>
                <button type="button" onClick={() => setDetailSale(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#f5f7f5] p-4 rounded-xl border border-[#e6ebe6]">
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase text-[#388e3c]">Customer</div>
                <div className="font-bold text-[#171c18]">{detailSale.customerName}</div>
                <div className="font-mono text-[#4a554a]">{detailSale.customerPhone}</div>
                {detailSale.customerEmail && (
                  <div className="text-[#4a554a]">{detailSale.customerEmail}</div>
                )}
              </div>
              <div className="space-y-1 sm:text-right">
                <div className="text-[10px] font-extrabold uppercase text-[#388e3c]">
                  Billing &amp; Status
                </div>
                <div>
                  Method: <strong>{formatMethodLabel(detailSale.paymentMethod)}</strong>
                </div>
                <div>
                  Paid:{' '}
                  <strong className="text-[#1b5e20]">
                    {currency} {detailSale.amountPaidLkr.toLocaleString()}
                  </strong>{' '}
                  / {currency} {detailSale.finalPayableLkr.toLocaleString()}
                </div>
                <div>
                  Balance:{' '}
                  <strong
                    className={
                      detailSale.outstandingBalanceLkr > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
                    }
                  >
                    {currency} {detailSale.outstandingBalanceLkr.toLocaleString()}
                  </strong>
                </div>
              </div>
            </div>

            <div className="border border-[#e6ebe6] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-extrabold">Product</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Unit Price</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">Qty</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {detailSale.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold">{it.productName}</div>
                        <div className="text-[10px] font-mono text-[#717a6d]">{it.sku}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {currency} {it.unitPriceLkr.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold">{it.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-extrabold tabular-nums">
                        {currency} {it.lineTotalLkr.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {detailSale.paymentHistory && detailSale.paymentHistory.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Payment Ledger History
                </div>
                <div className="space-y-1.5 text-xs">
                  {detailSale.paymentHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold">
                          {formatMethodLabel(entry.paymentMethod)}
                          {entry.referenceNumber ? ` · ${entry.referenceNumber}` : ''}
                        </div>
                        <div className="text-[10px] text-[#717a6d]">
                          {new Date(entry.recordedAt).toLocaleString()} &bull; {entry.recordedByEmail}
                          {entry.notes ? ` · ${entry.notes}` : ''}
                        </div>
                      </div>
                      <span className="font-extrabold text-[#1b5e20] tabular-nums">
                        {currency} {entry.amountLkr.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {packagingBundle && packagingBundle.canView && (
              <PackagingRequirementsCard
                mode="confirmable"
                sourceType="walkin_pos_sale"
                sourceId={detailSale.id || detailSale.saleId}
                sourceReference={detailSale.saleId}
                sourceStatus={detailSale.saleStatus}
                sourceItems={(detailSale.items || []).map((it) => ({
                  productId: it.productId,
                  productSku: it.sku,
                  productName: it.productName,
                  variantLabel: it.variantLabel,
                  quantity: it.quantity,
                }))}
                bundle={packagingBundle}
                currencySymbol={currency}
                compact
                onConsumed={(rec, already) => {
                  setNotice(
                    already
                      ? `Packaging already confirmed for ${rec.sourceReference} (${rec.consumptionNumber}).`
                      : `Confirmed packaging consumption ${rec.consumptionNumber} for POS sale ${rec.sourceReference}.`
                  );
                }}
              />
            )}

            {canEdit && detailSale.outstandingBalanceLkr > 0 && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => openSettleModal(detailSale)}
                  className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Record Follow-up Payment</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settle Outstanding Balance Modal */}
      {settleSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSettleSale(null)} />
          <form
            onSubmit={handleSettleBalance}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                Settle Balance — {settleSale.saleId}
              </h3>
              <button type="button" onClick={() => setSettleSale(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs space-y-1">
              <div className="flex justify-between">
                <span>Customer:</span>
                <strong>{settleSale.customerName}</strong>
              </div>
              <div className="flex justify-between">
                <span>Outstanding Balance:</span>
                <strong className="text-[#ba1a1a] tabular-nums">
                  {currency} {settleSale.outstandingBalanceLkr.toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Payment Amount ({currency}) *</label>
                <input
                  type="number"
                  min={1}
                  max={settleSale.outstandingBalanceLkr}
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(Math.max(1, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Payment Method</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as WalkInPaymentMethod)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card Payment</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="font-bold block mb-1">Reference Number (Optional)</label>
                <input
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                  placeholder="Slip / Card Auth #"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Notes (Optional)</label>
                <input
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  placeholder="Balance settlement notes"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettleSale(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={settling}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase"
              >
                {settling ? 'Recording...' : 'Confirm Settlement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptSale && (
        <WalkInReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />
      )}
    </div>
  );
}
