'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CreditCard,
  DollarSign,
  Download,
  RotateCcw,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import {
  computeFinancialProfitSummary,
  DateFilterPreset,
  DateRangeValue,
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
} from '@/lib/analytics-utils';
import { NormalizedExpenseRecord } from '@/lib/expense-validation';
import {
  exportToSafeCsv,
  ManagementActor,
  savePaymentRecord,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  InventoryItem,
  OrderRecord,
  PaymentRecord,
  PurchaseOrder,
  ReturnRecord,
  SalesTransaction,
  WalkInSaleRecord,
} from '@/lib/types';

function createPaymentId(): string {
  return `pay_${Date.now().toString(36)}`;
}

function createPaymentRef(): string {
  return `REF-${Date.now().toString(36).toUpperCase()}`;
}

const DATE_PRESETS: { key: DateFilterPreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7_days', label: 'Last 7 Days' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'custom', label: 'Custom' },
];

export function ExpenseFinancialLedgerTab({
  orders,
  walkInSales,
  normalizedExpenses,
  payments,
  transactions,
  inventory,
  purchaseOrders,
  returnsList,
  currency,
  actor,
  canCreateFinance,
  canExportFinance,
  onNotice,
  onError,
}: {
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  normalizedExpenses: NormalizedExpenseRecord[];
  payments: PaymentRecord[];
  transactions: SalesTransaction[];
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrder[];
  returnsList: ReturnRecord[];
  currency: string;
  actor: ManagementActor | null;
  canCreateFinance: boolean;
  canExportFinance: boolean;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const { products } = useCms();

  const [ledgerSubTab, setLedgerSubTab] = useState<'sales' | 'payments' | 'refunds'>('sales');
  const [payDirectionFilter, setPayDirectionFilter] = useState<'all' | 'inbound' | 'outbound'>('all');
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'all', startDate: today, endDate: today };
  });

  // Payment verification modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payOrderId, setPayOrderId] = useState('');
  const [payCustomer, setPayCustomer] = useState('');
  const [payDirection, setPayDirection] = useState<'inbound' | 'outbound'>('inbound');
  const [payMethod, setPayMethod] = useState<PaymentRecord['method']>('bank_transfer');
  const [payAmount, setPayAmount] = useState(0);
  const [payRef, setPayRef] = useState('');
  const [payStatus, setPayStatus] = useState<PaymentRecord['status']>('verified');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const dateBounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const scopedOrders = useMemo(
    () => orders.filter((o) => isDateInRange(o.createdAt, dateBounds)),
    [dateBounds, orders]
  );

  const scopedWalkInSales = useMemo(
    () => walkInSales.filter((w) => isDateInRange(w.saleDate || w.createdAt, dateBounds)),
    [dateBounds, walkInSales]
  );

  const scopedExpenses = useMemo(
    () =>
      normalizedExpenses.filter((e) =>
        isDateInRange(e.expenseDate || e.createdAt, dateBounds)
      ),
    [dateBounds, normalizedExpenses]
  );

  const scopedPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          isDateInRange(p.createdAt, dateBounds) &&
          (payDirectionFilter === 'all' || p.direction === payDirectionFilter)
      ),
    [dateBounds, payDirectionFilter, payments]
  );

  const scopedReturns = useMemo(
    () =>
      returnsList.filter(
        (r) =>
          (r.status === 'approved' || r.status === 'refunded') &&
          isDateInRange(r.updatedAt || r.createdAt, dateBounds)
      ),
    [dateBounds, returnsList]
  );

  // Deduplicated Sales Ledger: merge orders + walkInSales + salesTransactions without double counting
  const deduplicatedSalesLedger = useMemo(() => {
    const txByOrder = new Map<string, SalesTransaction>();
    for (const tx of transactions) {
      if (!isDateInRange(tx.transactionDate || tx.createdAt, dateBounds)) continue;
      if (tx.orderId) txByOrder.set(tx.orderId, tx);
    }

    const rows: {
      key: string;
      date: string;
      orderId: string;
      customerName: string;
      method: string;
      amountLkr: number;
      balanceLkr?: number;
      status: string;
      source: string;
    }[] = [];

    const seenOrders = new Set<string>();
    for (const ord of scopedOrders) {
      seenOrders.add(ord.orderId);
      const tx = txByOrder.get(ord.orderId);
      rows.push({
        key: ord.orderId,
        date: (ord.createdAt || tx?.transactionDate || '').slice(0, 10),
        orderId: ord.orderId,
        customerName: ord.customerName,
        method: ord.paymentMethod,
        amountLkr: ord.total || 0,
        status:
          ord.orderStatus === 'cancelled'
            ? 'refunded'
            : tx?.paymentStatus || (ord.orderStatus === 'delivered' ? 'paid' : 'pending'),
        source: ord.source || 'website',
      });
    }

    for (const sale of scopedWalkInSales) {
      seenOrders.add(sale.saleId);
      rows.push({
        key: sale.saleId,
        date: (sale.saleDate || sale.createdAt || '').slice(0, 10),
        orderId: sale.saleId,
        customerName: sale.customerName,
        method: sale.paymentMethod,
        amountLkr: sale.finalPayableLkr || 0,
        balanceLkr: sale.outstandingBalanceLkr || 0,
        status: sale.saleStatus === 'voided' ? 'refunded' : sale.paymentStatus,
        source: 'walk_in_office',
      });
    }

    for (const tx of txByOrder.values()) {
      if (!seenOrders.has(tx.orderId)) {
        rows.push({
          key: tx.id,
          date: tx.transactionDate,
          orderId: tx.orderId,
          customerName: tx.customerName,
          method: tx.paymentMethod,
          amountLkr: tx.amountLkr,
          status: tx.paymentStatus,
          source: tx.channel || 'ledger',
        });
      }
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [dateBounds, scopedOrders, scopedWalkInSales, transactions]);

  const profitSummary = useMemo(
    () =>
      computeFinancialProfitSummary({
        orders: scopedOrders,
        walkInSales: scopedWalkInSales,
        expenses: scopedExpenses,
        inventory,
        purchaseOrders,
        products,
        returnsList: scopedReturns,
      }),
    [inventory, products, purchaseOrders, scopedExpenses, scopedOrders, scopedReturns, scopedWalkInSales]
  );

  const verifiedInbound = useMemo(
    () =>
      payments
        .filter(
          (p) =>
            p.direction === 'inbound' &&
            p.status === 'verified' &&
            isDateInRange(p.createdAt, dateBounds)
        )
        .reduce((s, p) => s + (p.amountLkr || 0), 0),
    [dateBounds, payments]
  );

  const totalSupplierPayouts = useMemo(
    () =>
      payments
        .filter((p) => p.direction === 'outbound' && isDateInRange(p.createdAt, dateBounds))
        .reduce((s, p) => s + (p.amountLkr || 0), 0),
    [dateBounds, payments]
  );

  const totalRefundedAmount = useMemo(
    () => scopedReturns.reduce((s, r) => s + (r.refundAmountLkr || 0), 0),
    [scopedReturns]
  );

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canCreateFinance || savingPay) return;
    setSavingPay(true);
    try {
      await savePaymentRecord(
        {
          id: createPaymentId(),
          orderId: payOrderId,
          customerName: payCustomer,
          direction: payDirection,
          method: payMethod,
          amountLkr: payAmount,
          status: payStatus,
          referenceNumber: payRef || createPaymentRef(),
          notes: payNotes,
        },
        actor
      );
      onNotice('Recorded customer/supplier payment verification entry.');
      setPayModalOpen(false);
      setPayOrderId('');
      setPayCustomer('');
      setPayRef('');
      setPayNotes('');
      setPayAmount(0);
    } catch (err) {
      onError(toSafeUserMessage(err, 'Unable to save payment record.'));
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Financial Period Filter & Actions */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-[#1b5e20]" />
          <span className="text-[11px] font-extrabold uppercase text-[#4a554a] mr-1">
            P&amp;L Period:
          </span>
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

        <div className="flex flex-wrap items-center gap-2">
          {canExportFinance && (
            <button
              type="button"
              onClick={() =>
                exportToSafeCsv(
                  `hioppa-sales-ledger-${formatIsoDate(new Date())}.csv`,
                  ['Date', 'Order / Sale ID', 'Customer', 'Channel', 'Method', 'Amount (LKR)', 'Due (LKR)', 'Status'],
                  deduplicatedSalesLedger.map((tx) => [
                    tx.date,
                    tx.orderId,
                    tx.customerName,
                    tx.source,
                    tx.method,
                    tx.amountLkr,
                    tx.balanceLkr || 0,
                    tx.status,
                  ])
                )
              }
              className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Export Sales Ledger</span>
            </button>
          )}
          {canCreateFinance && actor && (
            <button
              type="button"
              onClick={() => setPayModalOpen(true)}
              className="h-8 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Log Customer / Supplier Payment</span>
            </button>
          )}
        </div>
      </div>

      {/* Profit & Reconciliation KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Recognized Revenue</span>
          <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
            {currency} {profitSummary.grossSales.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Online: {currency} {profitSummary.onlineGrossSales.toLocaleString()} &middot; POS: {currency}{' '}
            {profitSummary.walkInGrossSales.toLocaleString()}
            {profitSummary.walkInOutstandingBalance > 0
              ? ` · Due: ${currency} ${profitSummary.walkInOutstandingBalance.toLocaleString()}`
              : ''}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Verified COGS</span>
          <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
            {profitSummary.cogsTotal !== null
              ? `${currency} ${profitSummary.cogsTotal.toLocaleString()}`
              : 'Cost incomplete'}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            {profitSummary.cogsAvailable
              ? `Delivered COGS (${profitSummary.deliveredCount} ord)`
              : `${profitSummary.cogsMissingSkus.length} SKU(s) need cost`}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Gross Profit</span>
          <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
            {profitSummary.grossProfit !== null
              ? `${currency} ${profitSummary.grossProfit.toLocaleString()}`
              : 'Pending COGS'}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Delivered sales &minus; refunds &minus; COGS
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Expenses</span>
          <div className="text-lg font-extrabold text-[#ba1a1a] tabular-nums">
            {currency} {profitSummary.totalExpenses.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            {scopedExpenses.length} entries &middot; Paid {currency} {profitSummary.paidExpenses.toLocaleString()}
            {profitSummary.outstandingExpenses > 0
              ? ` · Unpaid ${currency} ${profitSummary.outstandingExpenses.toLocaleString()}`
              : ''}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#a5d6a7] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#1b5e20]">Net Profit</span>
          <div
            className={`text-lg font-extrabold tabular-nums ${
              profitSummary.netProfit !== null && profitSummary.netProfit < 0
                ? 'text-[#ba1a1a]'
                : 'text-[#1b5e20]'
            }`}
          >
            {profitSummary.netProfit !== null
              ? `${currency} ${profitSummary.netProfit.toLocaleString()}`
              : 'Pending COGS'}
          </div>
          <div className="text-[10px] text-[#388e3c]">Gross Profit minus Expenses</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Bank &amp; Payouts</span>
          <div className="text-sm font-extrabold text-[#1b5e20] tabular-nums">
            +{currency} {verifiedInbound.toLocaleString()}
          </div>
          <div className="text-[11px] font-bold text-[#4a554a] tabular-nums">
            Out: {currency} {totalSupplierPayouts.toLocaleString()}
            {profitSummary.refundedTotal > 0
              ? ` · Refunds: ${currency} ${profitSummary.refundedTotal.toLocaleString()}`
              : ''}
          </div>
        </div>
      </div>

      {/* Expense Settlement & Operating Surplus/Deficit Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase text-[#4a554a]">Operating Surplus / Deficit</div>
          <div
            className={`text-base font-extrabold tabular-nums ${
              profitSummary.operatingSurplusDeficit >= 0 ? 'text-[#1b5e20]' : 'text-[#ba1a1a]'
            }`}
          >
            {profitSummary.operatingSurplusDeficit >= 0 ? '+' : ''}
            {currency} {profitSummary.operatingSurplusDeficit.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            Recognized Revenue &minus; Refunds &minus; Total Expenses (before COGS)
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase text-[#4a554a]">Paid Expenses</div>
          <div className="text-base font-extrabold text-[#1b5e20] tabular-nums">
            {currency} {profitSummary.paidExpenses.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">Cash settled in this window</div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase text-[#4a554a]">Unpaid / Pending Expenses</div>
          <div className="text-base font-extrabold text-[#ba1a1a] tabular-nums">
            {currency} {profitSummary.outstandingExpenses.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">Remaining vendor payables</div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase text-[#4a554a]">Overhead vs Import Landed</div>
          <div className="text-xs font-extrabold text-[#171c18] tabular-nums">
            Overhead: {currency} {profitSummary.operatingExpensesOnly.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#4a554a] tabular-nums">
            Import &amp; Shipping: {currency} {profitSummary.importLandedExpenses.toLocaleString()}
          </div>
        </div>
      </div>

      {!profitSummary.cogsAvailable && profitSummary.cogsMissingSkus.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#4a554a]">
          <strong className="text-[#1b5e20]">Strict Profit Accounting Notice:</strong> Net Profit &amp; COGS are withheld rather than estimated because verified unit costs have not yet been recorded in Inventory or Purchase Orders for:{' '}
          <span className="font-semibold text-[#171c18]">
            {profitSummary.cogsMissingSkus.slice(0, 6).join(', ')}
            {profitSummary.cogsMissingSkus.length > 6 ? ` (+${profitSummary.cogsMissingSkus.length - 6} more)` : ''}
          </span>
          .
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['sales', `Sales Management (${deduplicatedSalesLedger.length})`, DollarSign],
            ['payments', `Customer & Supplier Payments (${scopedPayments.length})`, CreditCard],
            ['refunds', `Refund Records (${scopedReturns.length})`, RotateCcw],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setLedgerSubTab(key)}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              ledgerSubTab === key
                ? 'bg-[#1b5e20] text-white'
                : 'bg-white border border-[#e6ebe6] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* SALES MANAGEMENT TAB */}
      {ledgerSubTab === 'sales' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {deduplicatedSalesLedger.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#4a554a]">
              No sales records found in this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Date</th>
                    <th className="py-3 px-4 font-extrabold">Order / Sale ID</th>
                    <th className="py-3 px-4 font-extrabold">Customer</th>
                    <th className="py-3 px-4 font-extrabold">Channel / Method</th>
                    <th className="py-3 px-4 font-extrabold">Amount</th>
                    <th className="py-3 px-4 font-extrabold">Settlement Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {deduplicatedSalesLedger.map((tx) => (
                    <tr key={tx.key} className="hover:bg-[#f5f7f5]/60">
                      <td className="py-3 px-4 text-[#4a554a]">{tx.date}</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{tx.orderId}</td>
                      <td className="py-3 px-4 font-semibold">{tx.customerName}</td>
                      <td className="py-3 px-4 uppercase text-[10px] text-[#4a554a]">
                        <span
                          className={`font-bold ${
                            tx.source === 'walk_in_office' ? 'text-[#1b5e20]' : ''
                          }`}
                        >
                          {tx.source.replace(/_/g, ' ')}
                        </span>{' '}
                        &bull; {tx.method.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-extrabold tabular-nums">
                        <div>
                          {currency} {tx.amountLkr.toLocaleString()}
                        </div>
                        {typeof tx.balanceLkr === 'number' && tx.balanceLkr > 0 && (
                          <div className="text-[10px] font-bold text-[#93000a]">
                            Due: {currency} {tx.balanceLkr.toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            tx.status === 'refunded' || tx.status === 'unpaid'
                              ? 'bg-[#ffdad6]/70 text-[#93000a]'
                              : tx.status === 'paid'
                              ? 'bg-[#1b5e20] text-white'
                              : 'bg-[#e8f5e9] text-[#1b5e20]'
                          }`}
                        >
                          {tx.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CUSTOMER & SUPPLIER PAYMENTS TAB */}
      {ledgerSubTab === 'payments' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {(['all', 'inbound', 'outbound'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setPayDirectionFilter(dir)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase ${
                  payDirectionFilter === dir
                    ? 'bg-[#1b5e20] text-white'
                    : 'bg-white border border-[#e6ebe6] text-[#4a554a]'
                }`}
              >
                {dir === 'all'
                  ? 'All Payments'
                  : dir === 'inbound'
                  ? 'Customer Inbound'
                  : 'Supplier & Refund Outbound'}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
            {scopedPayments.length === 0 ? (
              <div className="py-14 text-center text-xs text-[#4a554a]">
                No payment verification entries recorded in this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Reference</th>
                      <th className="py-3 px-4 font-extrabold">Order / Party</th>
                      <th className="py-3 px-4 font-extrabold">Direction &amp; Method</th>
                      <th className="py-3 px-4 font-extrabold">Amount</th>
                      <th className="py-3 px-4 font-extrabold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {scopedPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">
                          {p.referenceNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold">{p.customerName || 'HI OPPA Settlement'}</div>
                          <div className="text-[11px] text-[#717a6d]">{p.orderId}</div>
                        </td>
                        <td className="py-3 px-4 uppercase text-[10px] font-bold">
                          {p.direction} &bull; {p.method.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 font-extrabold tabular-nums">
                          {currency} {p.amountLkr.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                            {p.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* REFUNDS TAB */}
      {ledgerSubTab === 'refunds' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 bg-[#f5f7f5] border-b border-[#e6ebe6] flex items-center justify-between text-xs">
            <span className="font-bold text-[#4a554a]">
              Approved &amp; Refunded Customer Adjustments
            </span>
            <span className="font-extrabold text-[#ba1a1a] tabular-nums">
              Total Refunded / Approved: {currency} {totalRefundedAmount.toLocaleString()}
            </span>
          </div>
          {scopedReturns.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#4a554a]">
              No approved or refunded returns recorded in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Order ID</th>
                    <th className="py-3 px-4 font-extrabold">Customer</th>
                    <th className="py-3 px-4 font-extrabold">Product</th>
                    <th className="py-3 px-4 font-extrabold">Refund Amount</th>
                    <th className="py-3 px-4 font-extrabold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {scopedReturns.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{r.orderId}</td>
                      <td className="py-3 px-4">{r.customerName}</td>
                      <td className="py-3 px-4">
                        {r.productName} (&times;{r.quantity})
                      </td>
                      <td className="py-3 px-4 font-extrabold text-[#ba1a1a] tabular-nums">
                        {currency} {r.refundAmountLkr.toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* LOG PAYMENT RECONCILIATION MODAL */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPayModalOpen(false)} />
          <form
            onSubmit={handleSavePayment}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">Log Payment Reconciliation</h3>
              <button type="button" onClick={() => setPayModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Direction</label>
                <select
                  value={payDirection}
                  onChange={(e) => setPayDirection(e.target.value as 'inbound' | 'outbound')}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="inbound">Customer Inbound Deposit</option>
                  <option value="outbound">Supplier Payout / Refund</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Amount (LKR) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Order / PO Ref (optional)</label>
                <input
                  value={payOrderId}
                  onChange={(e) => setPayOrderId(e.target.value)}
                  placeholder="HO-... or PO-..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Customer / Supplier Name</label>
                <input
                  value={payCustomer}
                  onChange={(e) => setPayCustomer(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentRecord['method'])}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="bank_transfer">Bank Transfer (HNB/BOC)</option>
                  <option value="cod">Cash on Delivery</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card / Wire</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Verification Status</label>
                <select
                  value={payStatus}
                  onChange={(e) => setPayStatus(e.target.value as PaymentRecord['status'])}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Bank Slip / Wire Reference *</label>
                <input
                  required
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="HNB-SLIP-2026..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Notes</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {savingPay ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
