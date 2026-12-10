'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CreditCard,
  Download,
  FolderTree,
  Printer,
} from 'lucide-react';
import {
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
  DateFilterPreset,
  DateRangeValue,
} from '@/lib/analytics-utils';
import { NormalizedExpenseRecord } from '@/lib/expense-validation';
import { exportToSafeCsv } from '@/lib/management-service';

type AnalyticsReportTab = 'monthly' | 'category' | 'payments' | 'vendor' | 'datewise';

function getWeekStart(isoDate: string): string {
  const clean = (isoDate || '').slice(0, 10);
  const dt = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return clean || 'Unknown';
  const day = dt.getDay();
  const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
  dt.setDate(diff);
  return formatIsoDate(dt);
}

export function ExpenseAnalyticsReportsTab({
  expenses,
  currency,
  canExport = true,
  onOpenPrintModal,
}: {
  expenses: NormalizedExpenseRecord[];
  currency: string;
  canExport?: boolean;
  onOpenPrintModal: (opts: {
    title: string;
    periodLabel: string;
    rows: NormalizedExpenseRecord[];
  }) => void;
}) {
  const [subTab, setSubTab] = useState<AnalyticsReportTab>('monthly');
  const [dateGranularity, setDateGranularity] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [range, setRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'this_month', startDate: `${today.slice(0, 7)}-01`, endDate: today };
  });
  const [yearMode, setYearMode] = useState(false);

  const bounds = useMemo(() => {
    if (yearMode) {
      const yr = new Date().getFullYear();
      return { startIso: `${yr}-01-01`, endIso: `${yr}-12-31` };
    }
    return resolveDateBounds(range);
  }, [range, yearMode]);

  const scoped = useMemo(
    () => expenses.filter((e) => isDateInRange(e.expenseDate || e.createdAt, bounds)),
    [bounds, expenses]
  );

  const analytics = useMemo(() => {
    const total = scoped.reduce((s, e) => s + e.finalAmountLkr, 0);
    const totalPaid = scoped.reduce((s, e) => s + e.amountPaidLkr, 0);
    const totalOutstanding = scoped.reduce((s, e) => s + e.outstandingBalanceLkr, 0);

    // Monthly comparison across ALL recorded expenses (for multi-month trend context) or scoped
    const monthMap = new Map<
      string,
      { month: string; total: number; paid: number; unpaid: number; count: number }
    >();
    for (const e of expenses) {
      const m = (e.expenseDate || e.createdAt || '').slice(0, 7);
      if (!m) continue;
      if (bounds.startIso && m < bounds.startIso.slice(0, 7)) continue;
      if (bounds.endIso && m > bounds.endIso.slice(0, 7)) continue;
      const cur = monthMap.get(m) || { month: m, total: 0, paid: 0, unpaid: 0, count: 0 };
      cur.total += e.finalAmountLkr;
      cur.paid += e.amountPaidLkr;
      cur.unpaid += e.outstandingBalanceLkr;
      cur.count += 1;
      monthMap.set(m, cur);
    }
    const monthlyRows = Array.from(monthMap.values()).sort((a, b) => b.month.localeCompare(a.month));

    // Category breakdown
    const catMap = new Map<
      string,
      { category: string; total: number; paid: number; outstanding: number; count: number }
    >();
    for (const e of scoped) {
      const key = e.categoryName;
      const cur = catMap.get(key) || {
        category: key,
        total: 0,
        paid: 0,
        outstanding: 0,
        count: 0,
      };
      cur.total += e.finalAmountLkr;
      cur.paid += e.amountPaidLkr;
      cur.outstanding += e.outstandingBalanceLkr;
      cur.count += 1;
      catMap.set(key, cur);
    }
    const categoryRows = Array.from(catMap.values())
      .map((row) => ({
        ...row,
        pct: total > 0 ? Number(((row.total / total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Payment status breakdown
    const statusStats = {
      paid: { count: 0, total: 0, paid: 0, balance: 0 },
      partially_paid: { count: 0, total: 0, paid: 0, balance: 0 },
      unpaid: { count: 0, total: 0, paid: 0, balance: 0 },
    };
    const methodMap = new Map<string, { method: string; total: number; paid: number; count: number }>();

    for (const e of scoped) {
      const bucket = statusStats[e.paymentStatus];
      bucket.count += 1;
      bucket.total += e.finalAmountLkr;
      bucket.paid += e.amountPaidLkr;
      bucket.balance += e.outstandingBalanceLkr;

      const m = methodMap.get(e.paymentMethod) || {
        method: e.paymentMethod,
        total: 0,
        paid: 0,
        count: 0,
      };
      m.count += 1;
      m.total += e.finalAmountLkr;
      m.paid += e.amountPaidLkr;
      methodMap.set(e.paymentMethod, m);
    }

    // Vendor breakdown
    const vendorMap = new Map<
      string,
      {
        vendor: string;
        count: number;
        total: number;
        paid: number;
        outstanding: number;
        latestDate: string;
      }
    >();
    for (const e of scoped) {
      const vName = (e.vendor || 'Direct / Unspecified Vendor').trim();
      const cur = vendorMap.get(vName) || {
        vendor: vName,
        count: 0,
        total: 0,
        paid: 0,
        outstanding: 0,
        latestDate: '',
      };
      cur.count += 1;
      cur.total += e.finalAmountLkr;
      cur.paid += e.amountPaidLkr;
      cur.outstanding += e.outstandingBalanceLkr;
      if ((e.expenseDate || '') > cur.latestDate) cur.latestDate = e.expenseDate;
      vendorMap.set(vName, cur);
    }
    const vendorRows = Array.from(vendorMap.values()).sort((a, b) => b.total - a.total);

    // Date-wise aggregation (Daily / Weekly / Monthly / Yearly)
    const dateMap = new Map<
      string,
      { period: string; count: number; total: number; paid: number; outstanding: number }
    >();
    for (const e of scoped) {
      const rawDay = (e.expenseDate || e.createdAt || '').slice(0, 10);
      if (!rawDay) continue;
      const periodKey =
        dateGranularity === 'daily'
          ? rawDay
          : dateGranularity === 'weekly'
          ? `Wk ${getWeekStart(rawDay)}`
          : dateGranularity === 'monthly'
          ? rawDay.slice(0, 7)
          : rawDay.slice(0, 4);
      const cur = dateMap.get(periodKey) || {
        period: periodKey,
        count: 0,
        total: 0,
        paid: 0,
        outstanding: 0,
      };
      cur.count += 1;
      cur.total += e.finalAmountLkr;
      cur.paid += e.amountPaidLkr;
      cur.outstanding += e.outstandingBalanceLkr;
      dateMap.set(periodKey, cur);
    }
    const dateWiseRows = Array.from(dateMap.values()).sort((a, b) =>
      b.period.localeCompare(a.period)
    );

    return {
      total,
      totalPaid,
      totalOutstanding,
      monthlyRows,
      categoryRows,
      statusStats,
      methodRows: Array.from(methodMap.values()).sort((a, b) => b.total - a.total),
      vendorRows,
      dateWiseRows,
    };
  }, [bounds.endIso, bounds.startIso, dateGranularity, expenses, scoped]);

  const periodLabel = yearMode
    ? `This Year (${new Date().getFullYear()})`
    : bounds.startIso || bounds.endIso
    ? `${bounds.startIso || 'Start'} to ${bounds.endIso || 'Today'}`
    : 'All Time';

  const handleExportCsv = () => {
    const today = formatIsoDate(new Date());
    if (subTab === 'monthly') {
      exportToSafeCsv(
        `hioppa-monthly-expenses-${today}.csv`,
        ['Month', 'Transactions', 'Total Expenses (LKR)', 'Paid (LKR)', 'Unpaid Balance (LKR)'],
        analytics.monthlyRows.map((m) => [m.month, m.count, m.total, m.paid, m.unpaid])
      );
    } else if (subTab === 'category') {
      exportToSafeCsv(
        `hioppa-category-expenses-${today}.csv`,
        ['Category', 'Count', 'Total (LKR)', 'Share %', 'Paid (LKR)', 'Outstanding (LKR)'],
        analytics.categoryRows.map((c) => [
          c.category,
          c.count,
          c.total,
          `${c.pct}%`,
          c.paid,
          c.outstanding,
        ])
      );
    } else if (subTab === 'payments') {
      exportToSafeCsv(
        `hioppa-expense-payment-report-${today}.csv`,
        ['Expense ID', 'Title', 'Date', 'Total (LKR)', 'Paid (LKR)', 'Balance (LKR)', 'Method', 'Status'],
        scoped.map((e) => [
          e.expenseNumber,
          e.title,
          e.expenseDate,
          e.finalAmountLkr,
          e.amountPaidLkr,
          e.outstandingBalanceLkr,
          e.paymentMethod,
          e.paymentStatus,
        ])
      );
    } else if (subTab === 'vendor') {
      exportToSafeCsv(
        `hioppa-vendor-expenses-${today}.csv`,
        ['Vendor', 'Transactions', 'Total Spend (LKR)', 'Paid (LKR)', 'Outstanding (LKR)', 'Last Transaction'],
        analytics.vendorRows.map((v) => [
          v.vendor,
          v.count,
          v.total,
          v.paid,
          v.outstanding,
          v.latestDate,
        ])
      );
    } else {
      exportToSafeCsv(
        `hioppa-${dateGranularity}-expenses-${today}.csv`,
        ['Period', 'Transactions', 'Total (LKR)', 'Paid (LKR)', 'Outstanding (LKR)'],
        analytics.dateWiseRows.map((d) => [d.period, d.count, d.total, d.paid, d.outstanding])
      );
    }
  };

  const maxMonthly = Math.max(1, ...analytics.monthlyRows.map((m) => m.total));
  const maxCategory = Math.max(1, ...analytics.categoryRows.map((c) => c.total));

  const presets: { key: DateFilterPreset; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'last_7_days', label: 'This Week / 7d' },
    { key: 'this_month', label: 'This Month' },
    { key: 'last_month', label: 'Last Month' },
    { key: 'all', label: 'All Time' },
    { key: 'custom', label: 'Custom Range' },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Expense Analytics &amp; Financial Reports
            </h3>
            <p className="text-xs text-[#4a554a]">
              Monthly trends, category ratios, vendor spend, payment settlement, and exportable statements.
            </p>
          </div>
          {canExport && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-9 px-3.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenPrintModal({
                    title: 'COMPANY EXPENSE STATEMENT',
                    periodLabel,
                    rows: scoped,
                  })
                }
                className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Export PDF / Print</span>
              </button>
            </div>
          )}
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[#e6ebe6]">
          <Calendar className="w-3.5 h-3.5 text-[#1b5e20] mr-1" />
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setYearMode(false);
                setRange((prev) => ({ ...prev, preset: p.key }));
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                !yearMode && range.preset === p.key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setYearMode(true)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
              yearMode
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            This Year
          </button>

          {!yearMode && range.preset === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={range.startDate}
                onChange={(e) => setRange((prev) => ({ ...prev, startDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
              <span className="text-[#717a6d]">&rarr;</span>
              <input
                type="date"
                value={range.endDate}
                onChange={(e) => setRange((prev) => ({ ...prev, endDate: e.target.value }))}
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
            </div>
          )}
        </div>

        {/* Sub-report Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {(
            [
              ['monthly', 'A. Monthly Expense Report', BarChart3],
              ['category', 'B. Category-wise Report', FolderTree],
              ['payments', 'C. Payment Reports', CreditCard],
              ['vendor', 'D. Vendor-wise Report', Building2],
              ['datewise', 'E. Date-wise Summary', Calendar],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                subTab === key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] border border-[#e6ebe6] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* A. Monthly Expense Report */}
      {subTab === 'monthly' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#e6ebe6] pb-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
              Monthly Trend &amp; Paid vs Unpaid Comparison
            </h4>
            <span className="text-xs font-bold text-[#1b5e20] tabular-nums">
              Period Total: {currency} {analytics.total.toLocaleString()}
            </span>
          </div>

          {analytics.monthlyRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#4a554a]">
              No monthly expense records found for this date window.
            </div>
          ) : (
            <>
              <div className="flex items-end gap-3 h-44 px-3 pt-4 pb-2 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] overflow-x-auto">
                {[...analytics.monthlyRows].reverse().map((m) => {
                  const totalH = Math.max(8, Math.round((m.total / maxMonthly) * 100));
                  const paidPct = m.total > 0 ? Math.round((m.paid / m.total) * 100) : 100;
                  return (
                    <div key={m.month} className="flex-1 min-w-[64px] flex flex-col items-center gap-1">
                      <span className="text-[10px] font-bold text-[#171c18] tabular-nums">
                        {currency} {Math.round(m.total / 1000)}k
                      </span>
                      <div className="w-full max-w-[44px] h-24 bg-white rounded-lg border border-[#e6ebe6] flex items-end overflow-hidden">
                        <div
                          style={{ height: `${totalH}%` }}
                          className="w-full bg-[#ffdad6] flex flex-col justify-end overflow-hidden rounded-t"
                          title={`${m.month}: Total ${currency} ${m.total.toLocaleString()} (Paid: ${currency} ${m.paid.toLocaleString()})`}
                        >
                          <div
                            style={{ height: `${paidPct}%` }}
                            className="w-full bg-[#1b5e20]"
                          />
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-[#4a554a]">{m.month}</span>
                    </div>
                  );
                })}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-4 font-extrabold">Month</th>
                      <th className="py-2.5 px-4 font-extrabold">Entries</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Total Expense</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Paid</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Unpaid Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {analytics.monthlyRows.map((m) => (
                      <tr key={m.month}>
                        <td className="py-2.5 px-4 font-mono font-bold text-[#1b5e20]">{m.month}</td>
                        <td className="py-2.5 px-4 tabular-nums">{m.count}</td>
                        <td className="py-2.5 px-4 text-right font-extrabold tabular-nums">
                          {currency} {m.total.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#1b5e20] font-bold tabular-nums">
                          {currency} {m.paid.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#ba1a1a] font-bold tabular-nums">
                          {currency} {m.unpaid.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* B. Category-wise Expense Report */}
      {subTab === 'category' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#e6ebe6] pb-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
              Category-wise Spend &amp; Share of Total
            </h4>
            <span className="text-xs font-bold text-[#1b5e20] tabular-nums">
              {analytics.categoryRows.length} Active Category Group(s)
            </span>
          </div>

          {analytics.categoryRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#4a554a]">
              No expenses recorded in this period.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 space-y-3 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <div className="text-[11px] font-extrabold uppercase text-[#1b5e20]">
                  Highest Expense Categories
                </div>
                {analytics.categoryRows.slice(0, 8).map((c) => (
                  <div key={c.category} className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span className="truncate">{c.category}</span>
                      <span className="tabular-nums font-bold shrink-0">
                        {c.pct}% &bull; {currency} {c.total.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white border border-[#e6ebe6] overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, Math.round((c.total / maxCategory) * 100))}%` }}
                        className="h-full bg-[#1b5e20] rounded-full"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7 overflow-x-auto border border-[#e6ebe6] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-4 font-extrabold">Category</th>
                      <th className="py-2.5 px-4 font-extrabold">Count</th>
                      <th className="py-2.5 px-4 font-extrabold">Share</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Total</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {analytics.categoryRows.map((c) => (
                      <tr key={c.category}>
                        <td className="py-2.5 px-4 font-bold text-[#171c18]">{c.category}</td>
                        <td className="py-2.5 px-4 tabular-nums">{c.count}</td>
                        <td className="py-2.5 px-4 font-bold text-[#1b5e20] tabular-nums">{c.pct}%</td>
                        <td className="py-2.5 px-4 text-right font-extrabold tabular-nums">
                          {currency} {c.total.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#ba1a1a] tabular-nums">
                          {currency} {c.outstanding.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* C. Payment Reports */}
      {subTab === 'payments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-[#a5d6a7] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[#1b5e20]">Paid Expenses</div>
              <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
                {currency} {analytics.statusStats.paid.total.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#4a554a]">
                {analytics.statusStats.paid.count} fully settled bill(s)
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#81c784] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[#1b5e20]">Partially Paid</div>
              <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
                {currency} {analytics.statusStats.partially_paid.total.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#4a554a] tabular-nums">
                {analytics.statusStats.partially_paid.count} bill(s) &bull; Paid:{' '}
                {currency} {analytics.statusStats.partially_paid.paid.toLocaleString()} &bull; Due:{' '}
                {currency} {analytics.statusStats.partially_paid.balance.toLocaleString()}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[#93000a]">Unpaid Expenses</div>
              <div className="text-xl font-extrabold text-[#ba1a1a] tabular-nums">
                {currency} {analytics.statusStats.unpaid.total.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#4a554a]">
                {analytics.statusStats.unpaid.count} unpaid bill(s) awaiting payment
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
              Spend by Payment Method ({periodLabel})
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {analytics.methodRows.map((m) => (
                <div key={m.method} className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                  <div className="text-[10px] font-extrabold uppercase text-[#1b5e20]">
                    {m.method.replace('_', ' ')}
                  </div>
                  <div className="text-sm font-extrabold tabular-nums mt-1">
                    {currency} {m.total.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[#4a554a]">{m.count} expense(s)</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* D. Vendor-wise Expense Report */}
      {subTab === 'vendor' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex justify-between items-center text-xs">
            <span className="font-extrabold uppercase tracking-wider text-[#171c18]">
              Vendor-wise Expense Ledger ({analytics.vendorRows.length} vendor(s))
            </span>
            <span className="font-bold text-[#1b5e20] tabular-nums">
              Outstanding Across Vendors: {currency} {analytics.totalOutstanding.toLocaleString()}
            </span>
          </div>
          {analytics.vendorRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#4a554a]">
              No vendor transactions found for this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Vendor / Payee</th>
                    <th className="py-3 px-4 font-extrabold">Transactions</th>
                    <th className="py-3 px-4 font-extrabold">Last Expense</th>
                    <th className="py-3 px-4 font-extrabold text-right">Total Expenses</th>
                    <th className="py-3 px-4 font-extrabold text-right">Paid</th>
                    <th className="py-3 px-4 font-extrabold text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {analytics.vendorRows.map((v) => (
                    <tr key={v.vendor}>
                      <td className="py-3 px-4 font-bold text-[#171c18]">{v.vendor}</td>
                      <td className="py-3 px-4 tabular-nums">{v.count}</td>
                      <td className="py-3 px-4 font-mono text-[#4a554a]">{v.latestDate || '—'}</td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                        {currency} {v.total.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#1b5e20] tabular-nums">
                        {currency} {v.paid.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-[#ba1a1a] tabular-nums">
                        {currency} {v.outstanding.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* E. Date-wise Expense Report */}
      {subTab === 'datewise' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap justify-between items-center gap-3 text-xs">
            <span className="font-extrabold uppercase tracking-wider text-[#171c18]">
              Date-wise Expense Summary
            </span>
            <div className="flex items-center gap-1 bg-[#f5f7f5] p-1 rounded-lg border border-[#e6ebe6]">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setDateGranularity(g)}
                  className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase ${
                    dateGranularity === g
                      ? 'bg-[#1b5e20] text-white'
                      : 'text-[#4a554a] hover:text-[#1b5e20]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {analytics.dateWiseRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#4a554a]">
              No expenses recorded in this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Period</th>
                    <th className="py-3 px-4 font-extrabold">Transactions</th>
                    <th className="py-3 px-4 font-extrabold text-right">Total Amount</th>
                    <th className="py-3 px-4 font-extrabold text-right">Paid Amount</th>
                    <th className="py-3 px-4 font-extrabold text-right">Unpaid Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {analytics.dateWiseRows.map((d) => (
                    <tr key={d.period}>
                      <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{d.period}</td>
                      <td className="py-3 px-4 tabular-nums">{d.count}</td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                        {currency} {d.total.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#1b5e20] tabular-nums">
                        {currency} {d.paid.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#ba1a1a] tabular-nums">
                        {currency} {d.outstanding.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
