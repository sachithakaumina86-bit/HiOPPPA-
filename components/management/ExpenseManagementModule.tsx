'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  Eye,
  FileText,
  FolderTree,
  Layers,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { ExpenseAnalyticsReportsTab } from '@/components/management/ExpenseAnalyticsReportsTab';
import { ExpenseFinancialLedgerTab } from '@/components/management/ExpenseFinancialLedgerTab';
import {
  ExpenseDetailModal,
  ExpensePrintReportModal,
  ReceiptViewerModal,
} from '@/components/management/ExpensePrintAndReceiptModals';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DateFilterPreset,
  DateRangeValue,
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
} from '@/lib/analytics-utils';
import {
  deleteCompanyExpense,
  deleteRecurringExpenseConfig,
  ensureDefaultExpenseCategories,
  generateDueRecurringExpenses,
  recordExpenseFollowUpPayment,
  saveCompanyExpense,
  saveExpenseCategory,
  saveRecurringExpenseConfig,
  toggleExpenseCategoryActive,
  toggleRecurringExpenseActive,
  uploadExpenseReceipt,
} from '@/lib/expense-service';
import {
  computeExpensePaymentState,
  computeExpenseTotals,
  DEFAULT_EXPENSE_CATEGORIES,
  generateExpenseNumber,
  inferExpenseCostScope,
  normalizeExpenseRecord,
  NormalizedExpenseRecord,
} from '@/lib/expense-validation';
import { exportToSafeCsv, ManagementActor } from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  AuditLogRecord,
  ExpenseAttachmentRecord,
  ExpenseCategoryRecord,
  ExpenseCostScope,
  ExpensePaymentMethod,
  ExpensePaymentRecord,
  ExpensePaymentStatus,
  ExpenseRecord,
  InventoryItem,
  OrderRecord,
  PaymentRecord,
  PurchaseOrder,
  RecurringExpenseConfig,
  RecurringFrequency,
  ReturnRecord,
  SalesTransaction,
  WalkInSaleRecord,
} from '@/lib/types';

type ExpenseSubTab =
  | 'overview'
  | 'history'
  | 'payments'
  | 'categories'
  | 'reports'
  | 'recurring'
  | 'profit-ledger';

type OverviewPresetKey =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all'
  | 'custom';

function resolveExtendedDateBounds(
  preset: OverviewPresetKey,
  customStart: string,
  customEnd: string
): { startIso: string | null; endIso: string | null } {
  const now = new Date();
  const todayIso = formatIsoDate(now);
  if (preset === 'this_week') {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = dt.getDay();
    const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
    dt.setDate(diff);
    return { startIso: formatIsoDate(dt), endIso: todayIso };
  }
  if (preset === 'this_year') {
    return { startIso: `${now.getFullYear()}-01-01`, endIso: todayIso };
  }
  const mapped: DateFilterPreset =
    preset === 'today' ||
    preset === 'yesterday' ||
    preset === 'this_month' ||
    preset === 'last_month' ||
    preset === 'custom'
      ? preset
      : 'all';
  return resolveDateBounds({ preset: mapped, startDate: customStart, endDate: customEnd }, now);
}

function createIdempotencyKey(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ExpenseManagementModule({
  expenses,
  categories,
  categoriesLoaded = true,
  expensePayments,
  expenseAttachments,
  recurringConfigs,
  auditLogs,
  orders = [],
  walkInSales = [],
  payments = [],
  transactions = [],
  inventory = [],
  purchaseOrders = [],
  returnsList = [],
  initialTab,
}: {
  expenses: ExpenseRecord[];
  categories: ExpenseCategoryRecord[];
  categoriesLoaded?: boolean;
  expensePayments: ExpensePaymentRecord[];
  expenseAttachments: ExpenseAttachmentRecord[];
  recurringConfigs: RecurringExpenseConfig[];
  auditLogs: AuditLogRecord[];
  orders?: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  payments?: PaymentRecord[];
  transactions?: SalesTransaction[];
  inventory?: InventoryItem[];
  purchaseOrders?: PurchaseOrder[];
  returnsList?: ReturnRecord[];
  initialTab?: ExpenseSubTab;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const canViewExpenses = role === 'owner' || hasPermission('expenses', 'view');
  const canViewFinance = role === 'owner' || hasPermission('finance', 'view');
  const canCreate = hasPermission('expenses', 'create');
  const canCreateFinance = role === 'owner' || hasPermission('finance', 'create');
  const canEdit = hasPermission('expenses', 'edit');
  const canDelete = hasPermission('expenses', 'delete');
  const canExport = hasPermission('expenses', 'export');
  const canExportFinance = role === 'owner' || hasPermission('finance', 'export');
  const canApprove = hasPermission('expenses', 'approve');

  const actor: ManagementActor | null = useMemo(
    () =>
      user && role
        ? { uid: user.uid, email: user.email || 'staff', role }
        : null,
    [role, user]
  );

  const [tab, setTab] = useState<ExpenseSubTab>(
    initialTab === 'profit-ledger' && canViewFinance
      ? 'profit-ledger'
      : canViewExpenses
      ? initialTab || 'overview'
      : 'profit-ledger'
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Guarded one-time seed of 15 default categories only after initial snapshot settles empty
  const seededOnceRef = useRef(false);
  useEffect(() => {
    if (!actor || !canCreate || !categoriesLoaded || seededOnceRef.current) return;
    if (categories.length === 0) {
      seededOnceRef.current = true;
      void ensureDefaultExpenseCategories(categories, actor).catch(() => {});
    }
  }, [actor, canCreate, categories, categoriesLoaded]);

  const normalizedExpenses = useMemo(
    () => expenses.map((e) => normalizeExpenseRecord(e, categories)),
    [categories, expenses]
  );

  const attachmentsByExpense = useMemo(() => {
    const map = new Map<string, ExpenseAttachmentRecord[]>();
    for (const att of expenseAttachments) {
      const list = map.get(att.expenseId) || [];
      list.push(att);
      map.set(att.expenseId, list);
    }
    return map;
  }, [expenseAttachments]);

  const paymentsByExpense = useMemo(() => {
    const map = new Map<string, ExpensePaymentRecord[]>();
    for (const pay of expensePayments) {
      const list = map.get(pay.expenseId) || [];
      list.push(pay);
      map.set(pay.expenseId, list);
    }
    return map;
  }, [expensePayments]);

  const knownVendors = useMemo(() => {
    const set = new Set<string>();
    for (const e of normalizedExpenses) {
      if (e.vendor && e.vendor !== 'Direct / Unspecified Vendor') set.add(e.vendor);
    }
    return Array.from(set).sort();
  }, [normalizedExpenses]);

  // Overview date filter state
  const [overviewPreset, setOverviewPreset] = useState<OverviewPresetKey>('this_month');
  const [overviewCustomStart, setOverviewCustomStart] = useState(() =>
    formatIsoDate(new Date())
  );
  const [overviewCustomEnd, setOverviewCustomEnd] = useState(() => formatIsoDate(new Date()));

  const overviewBounds = useMemo(
    () => resolveExtendedDateBounds(overviewPreset, overviewCustomStart, overviewCustomEnd),
    [overviewCustomEnd, overviewCustomStart, overviewPreset]
  );

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const monthPrefix = todayIso.slice(0, 7);
  const yearPrefix = todayIso.slice(0, 4);

  const dashboardMetrics = useMemo(() => {
    const scoped = normalizedExpenses.filter((e) =>
      isDateInRange(e.expenseDate || e.createdAt, overviewBounds)
    );

    const totalExpenses = scoped.reduce((s, e) => s + e.finalAmountLkr, 0);
    const todayExpenses = normalizedExpenses
      .filter((e) => (e.expenseDate || '').startsWith(todayIso))
      .reduce((s, e) => s + e.finalAmountLkr, 0);
    const monthExpenses = normalizedExpenses
      .filter((e) => (e.expenseDate || '').startsWith(monthPrefix))
      .reduce((s, e) => s + e.finalAmountLkr, 0);
    const yearExpenses = normalizedExpenses
      .filter((e) => (e.expenseDate || '').startsWith(yearPrefix))
      .reduce((s, e) => s + e.finalAmountLkr, 0);

    const pendingPaymentsBalance = scoped
      .filter((e) => e.outstandingBalanceLkr > 0)
      .reduce((s, e) => s + e.outstandingBalanceLkr, 0);
    const pendingPaymentsCount = scoped.filter((e) => e.outstandingBalanceLkr > 0).length;

    const paidExpensesTotal = scoped.reduce((s, e) => s + e.amountPaidLkr, 0);
    const paidBillsCount = scoped.filter((e) => e.paymentStatus === 'paid').length;

    const unpaidBillsTotal = scoped
      .filter((e) => e.paymentStatus === 'unpaid' || e.paymentStatus === 'partially_paid')
      .reduce((s, e) => s + e.outstandingBalanceLkr, 0);
    const unpaidOnlyCount = scoped.filter((e) => e.paymentStatus === 'unpaid').length;

    const catBreakdown = new Map<string, { name: string; total: number; count: number }>();
    for (const e of scoped) {
      const cur = catBreakdown.get(e.categoryName) || {
        name: e.categoryName,
        total: 0,
        count: 0,
      };
      cur.total += e.finalAmountLkr;
      cur.count += 1;
      catBreakdown.set(e.categoryName, cur);
    }

    return {
      scoped,
      totalExpenses,
      todayExpenses,
      monthExpenses,
      yearExpenses,
      pendingPaymentsBalance,
      pendingPaymentsCount,
      paidExpensesTotal,
      paidBillsCount,
      unpaidBillsTotal,
      unpaidOnlyCount,
      topCategories: Array.from(catBreakdown.values()).sort((a, b) => b.total - a.total),
    };
  }, [monthPrefix, normalizedExpenses, overviewBounds, todayIso, yearPrefix]);

  const dueRecurringList = useMemo(
    () =>
      recurringConfigs.filter((c) => c.active && c.nextDueDate && c.nextDueDate <= todayIso),
    [recurringConfigs, todayIso]
  );

  // History filter & sort state
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategory, setHistoryCategory] = useState('all');
  const [historyStatus, setHistoryStatus] = useState<'all' | ExpensePaymentStatus>('all');
  const [historyMethod, setHistoryMethod] = useState<'all' | ExpensePaymentMethod>('all');
  const [historyDateRange, setHistoryDateRange] = useState<DateRangeValue>(() => {
    const t = formatIsoDate(new Date());
    return { preset: 'all', startDate: t, endDate: t };
  });
  const [historySort, setHistorySort] = useState<
    'newest' | 'oldest' | 'highest' | 'lowest'
  >('newest');

  const historyBounds = useMemo(() => resolveDateBounds(historyDateRange), [historyDateRange]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = normalizedExpenses.filter((e) => {
      if (!isDateInRange(e.expenseDate || e.createdAt, historyBounds)) return false;
      if (historyCategory !== 'all' && e.categoryName !== historyCategory) return false;
      if (historyStatus !== 'all' && e.paymentStatus !== historyStatus) return false;
      if (historyMethod !== 'all' && e.paymentMethod !== historyMethod) return false;
      if (q) {
        const match =
          e.expenseNumber.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          (e.vendor || '').toLowerCase().includes(q) ||
          (e.referenceNumber || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (historySort === 'oldest') {
        return (a.expenseDate || '').localeCompare(b.expenseDate || '');
      }
      if (historySort === 'highest') {
        return b.finalAmountLkr - a.finalAmountLkr;
      }
      if (historySort === 'lowest') {
        return a.finalAmountLkr - b.finalAmountLkr;
      }
      const dateCmp = (b.expenseDate || '').localeCompare(a.expenseDate || '');
      return dateCmp !== 0 ? dateCmp : (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [
    historyBounds,
    historyCategory,
    historyMethod,
    historySearch,
    historySort,
    historyStatus,
    normalizedExpenses,
  ]);

  // Add / Edit Expense Modal State
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<NormalizedExpenseRecord | null>(null);
  const [fExpenseNumber, setFExpenseNumber] = useState('');
  const [fTitle, setFTitle] = useState('');
  const [fCategoryId, setFCategoryId] = useState('');
  const [fDescription, setFDescription] = useState('');
  const [fDate, setFDate] = useState(() => formatIsoDate(new Date()));
  const [fVendor, setFVendor] = useState('');
  const [fRefNumber, setFRefNumber] = useState('');
  const [fBaseAmount, setFBaseAmount] = useState(0);
  const [fAdditionalCharges, setFAdditionalCharges] = useState(0);
  const [fTax, setFTax] = useState(0);
  const [fDiscount, setFDiscount] = useState(0);
  const [fPayMethod, setFPayMethod] = useState<ExpensePaymentMethod>('bank_transfer');
  const [fPayStatus, setFPayStatus] = useState<ExpensePaymentStatus>('paid');
  const [fAmountPaid, setFAmountPaid] = useState(0);
  const [fPayDate, setFPayDate] = useState(() => formatIsoDate(new Date()));
  const [fPayRef, setFPayRef] = useState('');
  const [fPayNotes, setFPayNotes] = useState('');
  const [fCostScope, setFCostScope] = useState<ExpenseCostScope>('operating_overhead');
  const [fQueuedFiles, setFQueuedFiles] = useState<File[]>([]);
  const [savingExp, setSavingExp] = useState(false);

  const formTotals = useMemo(
    () =>
      computeExpenseTotals({
        baseAmountLkr: fBaseAmount,
        additionalChargesLkr: fAdditionalCharges,
        taxLkr: fTax,
        discountLkr: fDiscount,
      }),
    [fAdditionalCharges, fBaseAmount, fDiscount, fTax]
  );

  const formPayPreview = useMemo(() => {
    if (editingExpense && editingExpense.amountPaidLkr > 0) {
      return computeExpensePaymentState(
        formTotals.finalAmountLkr,
        editingExpense.amountPaidLkr
      );
    }
    return computeExpensePaymentState(
      formTotals.finalAmountLkr,
      fPayStatus === 'paid'
        ? formTotals.finalAmountLkr
        : fPayStatus === 'unpaid'
        ? 0
        : fAmountPaid,
      fPayStatus
    );
  }, [editingExpense, fAmountPaid, fPayStatus, formTotals.finalAmountLkr]);

  const selectableCategories = useMemo(() => {
    const active = categories.filter((c) => c.active);
    if (active.length > 0) return active;
    return DEFAULT_EXPENSE_CATEGORIES.map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
      description: d.description,
      active: true,
      isDefault: true,
      displayOrder: d.displayOrder,
    })) as ExpenseCategoryRecord[];
  }, [categories]);

  const openNewExpenseModal = () => {
    const firstCat = selectableCategories[0];
    setEditingExpense(null);
    setFExpenseNumber(generateExpenseNumber());
    setFTitle('');
    setFCategoryId(firstCat?.id || 'cat_office_rent');
    setFDescription('');
    setFDate(todayIso);
    setFVendor('');
    setFRefNumber('');
    setFBaseAmount(0);
    setFAdditionalCharges(0);
    setFTax(0);
    setFDiscount(0);
    setFPayMethod('bank_transfer');
    setFPayStatus('paid');
    setFAmountPaid(0);
    setFPayDate(todayIso);
    setFPayRef('');
    setFPayNotes('');
    setFCostScope(inferExpenseCostScope(firstCat?.slug || '', firstCat?.id));
    setFQueuedFiles([]);
    setError(null);
    setExpModalOpen(true);
  };

  const openEditExpenseModal = (exp: NormalizedExpenseRecord) => {
    const matchedCat =
      categories.find(
        (c) =>
          (exp.categoryId && c.id === exp.categoryId) ||
          c.name === exp.categoryName ||
          c.slug === exp.category
      ) || selectableCategories[0];

    setEditingExpense(exp);
    setFExpenseNumber(exp.expenseNumber);
    setFTitle(exp.title);
    setFCategoryId(matchedCat?.id || exp.categoryId || 'cat_other_expenses');
    setFDescription(exp.description || exp.notes || '');
    setFDate(exp.expenseDate || todayIso);
    setFVendor(exp.vendor || '');
    setFRefNumber(exp.referenceNumber || '');
    setFBaseAmount(exp.baseAmountLkr);
    setFAdditionalCharges(exp.additionalChargesLkr);
    setFTax(exp.taxLkr);
    setFDiscount(exp.discountLkr);
    setFPayMethod(exp.paymentMethod);
    setFPayStatus(exp.paymentStatus);
    setFAmountPaid(exp.amountPaidLkr);
    setFPayDate(exp.paymentDate || exp.expenseDate || todayIso);
    setFPayRef(exp.paymentReference || '');
    setFPayNotes(exp.paymentNotes || '');
    setFCostScope(exp.costScope);
    setFQueuedFiles([]);
    setError(null);
    setExpModalOpen(true);
  };

  const handleSaveExpenseForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingExp) return;
    setSavingExp(true);
    setError(null);

    try {
      const catObj =
        categories.find((c) => c.id === fCategoryId) ||
        selectableCategories.find((c) => c.id === fCategoryId);

      const saved = await saveCompanyExpense(
        {
          id: editingExpense?.id,
          expenseNumber: fExpenseNumber,
          title: fTitle,
          categoryId: catObj?.id || fCategoryId,
          categorySlug: catObj?.slug || editingExpense?.category || 'other-expenses',
          categoryName: catObj?.name || editingExpense?.categoryName || 'Other Expenses',
          description: fDescription,
          expenseDate: fDate,
          vendor: fVendor,
          referenceNumber: fRefNumber,
          baseAmountLkr: fBaseAmount,
          additionalChargesLkr: fAdditionalCharges,
          taxLkr: fTax,
          discountLkr: fDiscount,
          paymentMethod: fPayMethod,
          paymentStatus: formPayPreview.paymentStatus,
          amountPaidLkr: formPayPreview.amountPaidLkr,
          paymentDate: fPayDate,
          paymentReference: fPayRef,
          paymentNotes: fPayNotes,
          costScope: fCostScope,
          notes: fDescription,
        },
        actor
      );

      let uploadedCount = 0;
      if (fQueuedFiles.length > 0) {
        for (const file of fQueuedFiles) {
          await uploadExpenseReceipt(saved.expenseId, file, actor);
          uploadedCount += 1;
        }
      }

      setNotice(
        `${editingExpense ? 'Updated' : 'Recorded'} expense ${saved.expenseNumber} "${fTitle}"${
          uploadedCount > 0 ? ` with ${uploadedCount} receipt(s).` : '.'
        }`
      );
      setExpModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save expense entry.'));
    } finally {
      setSavingExp(false);
    }
  };

  // Follow-up Payment Modal State
  const [payTarget, setPayTarget] = useState<NormalizedExpenseRecord | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<ExpensePaymentMethod>('bank_transfer');
  const [payDate, setPayDate] = useState(() => formatIsoDate(new Date()));
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payIdemKey, setPayIdemKey] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const openRecordPaymentModal = (exp: NormalizedExpenseRecord) => {
    setPayTarget(exp);
    setPayAmt(exp.outstandingBalanceLkr);
    setPayMethod(exp.paymentMethod || 'bank_transfer');
    setPayDate(todayIso);
    setPayRef('');
    setPayNotes('');
    setPayIdemKey(createIdempotencyKey());
    setError(null);
  };

  const handleRecordFollowUpPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !payTarget || savingPay) return;
    setSavingPay(true);
    setError(null);
    try {
      await recordExpenseFollowUpPayment(
        {
          expenseId: payTarget.id,
          amountLkr: payAmt,
          paymentMethod: payMethod,
          paymentDate: payDate,
          referenceNumber: payRef,
          notes: payNotes,
          idempotencyKey: payIdemKey,
        },
        actor
      );
      setNotice(
        `Recorded payment of ${currency} ${Math.round(payAmt).toLocaleString()} for ${payTarget.expenseNumber}.`
      );
      setPayTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to record payment.'));
    } finally {
      setSavingPay(false);
    }
  };

  // Category Modal State
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ExpenseCategoryRecord | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [savingCat, setSavingCat] = useState(false);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const e of normalizedExpenses) {
      const key = e.categoryName;
      const cur = map.get(key) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.finalAmountLkr;
      map.set(key, cur);
    }
    return map;
  }, [normalizedExpenses]);

  const handleSaveCategoryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingCat) return;
    setSavingCat(true);
    setError(null);
    try {
      await saveExpenseCategory(
        {
          id: editingCat?.id,
          name: catName,
          description: catDesc,
          active: catActive,
        },
        categories,
        actor
      );
      setNotice(`${editingCat ? 'Updated' : 'Created'} category "${catName}".`);
      setCatModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save expense category.'));
    } finally {
      setSavingCat(false);
    }
  };

  // Recurring Expense Modal State
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringExpenseConfig | null>(null);
  const [rName, setRName] = useState('');
  const [rCatId, setRCatId] = useState('');
  const [rVendor, setRVendor] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rAmount, setRAmount] = useState(0);
  const [rFreq, setRFreq] = useState<RecurringFrequency>('monthly');
  const [rStartDate, setRStartDate] = useState(() => formatIsoDate(new Date()));
  const [rNextDue, setRNextDue] = useState(() => formatIsoDate(new Date()));
  const [rActive, setRActive] = useState(true);
  const [rNotes, setRNotes] = useState('');
  const [savingRec, setSavingRec] = useState(false);
  const [generatingRec, setGeneratingRec] = useState(false);

  const openNewRecurringModal = () => {
    const first = selectableCategories[0];
    setEditingRec(null);
    setRName('');
    setRCatId(first?.id || 'cat_office_rent');
    setRVendor('');
    setRDesc('');
    setRAmount(0);
    setRFreq('monthly');
    setRStartDate(todayIso);
    setRNextDue(todayIso);
    setRActive(true);
    setRNotes('');
    setRecModalOpen(true);
  };

  const openEditRecurringModal = (cfg: RecurringExpenseConfig) => {
    setEditingRec(cfg);
    setRName(cfg.name);
    setRCatId(cfg.categoryId);
    setRVendor(cfg.vendor || '');
    setRDesc(cfg.description || '');
    setRAmount(cfg.amountLkr);
    setRFreq(cfg.frequency);
    setRStartDate(cfg.startDate);
    setRNextDue(cfg.nextDueDate);
    setRActive(cfg.active);
    setRNotes(cfg.notes || '');
    setRecModalOpen(true);
  };

  const handleSaveRecurringForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingRec) return;
    setSavingRec(true);
    setError(null);
    try {
      const cat = selectableCategories.find((c) => c.id === rCatId);
      await saveRecurringExpenseConfig(
        {
          id: editingRec?.id,
          name: rName,
          categoryId: cat?.id || rCatId,
          categoryName: cat?.name || editingRec?.categoryName || 'Office Rent',
          vendor: rVendor,
          description: rDesc,
          amountLkr: rAmount,
          costScope: inferExpenseCostScope(cat?.slug || '', cat?.id),
          frequency: rFreq,
          startDate: rStartDate,
          nextDueDate: rNextDue,
          active: rActive,
          notes: rNotes,
        },
        actor
      );
      setNotice(`${editingRec ? 'Updated' : 'Saved'} recurring schedule "${rName}".`);
      setRecModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save recurring expense.'));
    } finally {
      setSavingRec(false);
    }
  };

  const handleGenerateDueRecurring = async () => {
    if (!actor || generatingRec) return;
    setGeneratingRec(true);
    setError(null);
    try {
      const res = await generateDueRecurringExpenses(recurringConfigs, actor, todayIso);
      if (res.generatedCount === 0) {
        setNotice('No new recurring bills were due for generation.');
      } else {
        setNotice(
          `Generated ${res.generatedCount} unpaid recurring expense(s) awaiting payment confirmation.`
        );
      }
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to generate recurring expenses.'));
    } finally {
      setGeneratingRec(false);
    }
  };

  // Detail, Receipt Preview, Delete Confirm, Print Modals
  const [detailExpId, setDetailExpId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<ExpenseAttachmentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NormalizedExpenseRecord | null>(null);
  const [deletingExp, setDeletingExp] = useState(false);
  const [printReport, setPrintReport] = useState<{
    title: string;
    periodLabel: string;
    rows: NormalizedExpenseRecord[];
  } | null>(null);

  const detailExpense = useMemo(
    () => (detailExpId ? normalizedExpenses.find((e) => e.id === detailExpId) || null : null),
    [detailExpId, normalizedExpenses]
  );

  const confirmDeleteExpense = async () => {
    if (!actor || !deleteTarget || deletingExp) return;
    setDeletingExp(true);
    setError(null);
    try {
      await deleteCompanyExpense(deleteTarget.id, actor);
      setNotice(`Deleted expense ${deleteTarget.expenseNumber} "${deleteTarget.title}".`);
      if (detailExpId === deleteTarget.id) setDetailExpId(null);
      setDeleteTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete expense.'));
    } finally {
      setDeletingExp(false);
    }
  };

  const [paymentSearch, setPaymentSearch] = useState('');
  const unpaidAndPartialQueue = useMemo(
    () =>
      normalizedExpenses
        .filter((e) => e.outstandingBalanceLkr > 0)
        .sort((a, b) => (a.expenseDate || '').localeCompare(b.expenseDate || '')),
    [normalizedExpenses]
  );

  const filteredPaymentLogs = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return expensePayments.filter((p) => {
      if (!q) return true;
      return (
        (p.expenseNumber || '').toLowerCase().includes(q) ||
        p.expenseTitle.toLowerCase().includes(q) ||
        (p.referenceNumber || '').toLowerCase().includes(q)
      );
    });
  }, [expensePayments, paymentSearch]);

  const historyCategoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of categories) set.add(c.name);
    for (const e of normalizedExpenses) set.add(e.categoryName);
    return Array.from(set).sort();
  }, [categories, normalizedExpenses]);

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
            {error ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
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

      {/* Top Action & Sub-navigation Header */}
      <div className="bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
                {canViewFinance
                  ? 'Company Expense, Profit & Financial Management'
                  : 'Company Expense Management System'}
              </h2>
              <p className="text-xs text-[#4a554a]">
                {canViewFinance
                  ? 'Unified ledger for company expenses, partial settlements, receipts, recurring bills, P&L profit margins, sales, and customer/supplier payments.'
                  : 'Live ledger for company bills, partial settlements, receipt documents, categories, and recurring schedules.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    exportToSafeCsv(
                      `hioppa-company-expenses-${todayIso}.csv`,
                      [
                        'Expense ID',
                        'Title',
                        'Category',
                        'Date',
                        'Vendor',
                        'Bill Ref',
                        'Base (LKR)',
                        'Charges (LKR)',
                        'Tax (LKR)',
                        'Discount (LKR)',
                        'Final Total (LKR)',
                        'Paid (LKR)',
                        'Outstanding (LKR)',
                        'Method',
                        'Status',
                      ],
                      filteredHistory.map((e) => [
                        e.expenseNumber,
                        e.title,
                        e.categoryName,
                        e.expenseDate,
                        e.vendor,
                        e.referenceNumber || '',
                        e.baseAmountLkr,
                        e.additionalChargesLkr,
                        e.taxLkr,
                        e.discountLkr,
                        e.finalAmountLkr,
                        e.amountPaidLkr,
                        e.outstandingBalanceLkr,
                        e.paymentMethod,
                        e.paymentStatus,
                      ])
                    )
                  }
                  className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPrintReport({
                      title: 'COMPANY EXPENSE REGISTER',
                      periodLabel:
                        historyBounds.startIso || historyBounds.endIso
                          ? `${historyBounds.startIso || 'Start'} to ${historyBounds.endIso || 'Today'}`
                          : 'All Recorded Dates',
                      rows: filteredHistory,
                    })
                  }
                  className="h-9 px-3 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
              </>
            )}
            {canCreate && actor && (
              <button
                type="button"
                onClick={openNewExpenseModal}
                className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add Expense</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[#e6ebe6]">
          {[
            ...(canViewExpenses
              ? ([
                  ['overview', 'Overview Dashboard', Layers],
                  ['history', `Expense History (${normalizedExpenses.length})`, Receipt],
                  [
                    'payments',
                    `Payment Tracking${unpaidAndPartialQueue.length > 0 ? ` (${unpaidAndPartialQueue.length} Due)` : ''}`,
                    CreditCard,
                  ],
                  ['categories', `Categories (${categories.length})`, FolderTree],
                  ['reports', 'Analytics & Reports', BarChart3],
                  [
                    'recurring',
                    `Recurring (${recurringConfigs.length})${dueRecurringList.length > 0 ? ` • ${dueRecurringList.length} Due` : ''}`,
                    Repeat,
                  ],
                ] as const)
              : []),
            ...(canViewFinance
              ? ([['profit-ledger', 'Profit, Sales & Payments', DollarSign]] as const)
              : []),
          ].map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                tab === key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9] hover:text-[#1b5e20]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Due Recurring Reminder Banner */}
      {dueRecurringList.length > 0 && (
        <div className="p-4 rounded-2xl border border-[#81c784] bg-[#e8f5e9]/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Repeat className="w-5 h-5 text-[#1b5e20] shrink-0" />
            <div className="text-xs">
              <div className="font-extrabold text-[#1b5e20]">
                {dueRecurringList.length} Recurring Expense Schedule(s) Due Today or Overdue
              </div>
              <div className="text-[#4a554a]">
                Scheduled bills generate strictly as <strong>Unpaid</strong> so you verify and pay them manually:{' '}
                {dueRecurringList.map((r) => `${r.name} (${r.nextDueDate})`).join(', ')}
              </div>
            </div>
          </div>
          {(canApprove || canCreate) && actor && (
            <button
              type="button"
              disabled={generatingRec}
              onClick={() => void handleGenerateDueRecurring()}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${generatingRec ? 'animate-spin' : ''}`} />
              <span>{generatingRec ? 'Generating...' : 'Generate Unpaid Bills'}</span>
            </button>
          )}
        </div>
      )}

      {/* TAB 1: OVERVIEW DASHBOARD */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Date Range Filter Bar */}
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] mr-2">
                <Calendar className="w-3.5 h-3.5" />
                <span>Summary Window:</span>
              </span>
              {(
                [
                  ['today', 'Today'],
                  ['yesterday', 'Yesterday'],
                  ['this_week', 'This Week'],
                  ['this_month', 'This Month'],
                  ['last_month', 'Last Month'],
                  ['this_year', 'This Year'],
                  ['all', 'All Time'],
                  ['custom', 'Custom Date Range'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOverviewPreset(k)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    overviewPreset === k
                      ? 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {overviewPreset === 'custom' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={overviewCustomStart}
                  onChange={(e) => setOverviewCustomStart(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-xs"
                />
                <span className="text-[#717a6d]">&rarr;</span>
                <input
                  type="date"
                  value={overviewCustomEnd}
                  onChange={(e) => setOverviewCustomEnd(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-xs"
                />
              </div>
            )}
          </div>

          {/* 7 Required KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
            <div className="bg-white rounded-xl border border-[#a5d6a7] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#1b5e20] block">
                Total Expenses
              </span>
              <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
                {currency} {dashboardMetrics.totalExpenses.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#4a554a]">
                {dashboardMetrics.scoped.length} record(s) in range
              </p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#4a554a] block">
                Today&apos;s Expenses
              </span>
              <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
                {currency} {dashboardMetrics.todayExpenses.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">{todayIso}</p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#4a554a] block">
                This Month&apos;s
              </span>
              <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
                {currency} {dashboardMetrics.monthExpenses.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">{monthPrefix}</p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#4a554a] block">
                This Year&apos;s
              </span>
              <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
                {currency} {dashboardMetrics.yearExpenses.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#717a6d]">FY {yearPrefix}</p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#93000a] block">
                Pending Payments
              </span>
              <div className="text-lg font-extrabold text-[#ba1a1a] tabular-nums">
                {currency} {dashboardMetrics.pendingPaymentsBalance.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#4a554a]">
                {dashboardMetrics.pendingPaymentsCount} open bill(s)
              </p>
            </div>

            <div className="bg-white rounded-xl border border-[#81c784] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#1b5e20] block">
                Paid Expenses
              </span>
              <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
                {currency} {dashboardMetrics.paidExpensesTotal.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#4a554a]">
                {dashboardMetrics.paidBillsCount} fully settled
              </p>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[#93000a] block">
                Unpaid Expenses
              </span>
              <div className="text-lg font-extrabold text-[#ba1a1a] tabular-nums">
                {currency} {dashboardMetrics.unpaidBillsTotal.toLocaleString()}
              </div>
              <p className="text-[10px] text-[#4a554a]">
                {dashboardMetrics.unpaidOnlyCount} fully unpaid
              </p>
            </div>
          </div>

          {/* Overview Charts & Recent Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#e6ebe6] pb-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                  Top Categories in Period
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('reports')}
                  className="text-[11px] font-bold text-[#388e3c] hover:underline"
                >
                  Full Analytics &rarr;
                </button>
              </div>
              {dashboardMetrics.topCategories.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#4a554a]">
                  No expenses logged in this selected window.
                </div>
              ) : (
                <div className="space-y-3">
                  {dashboardMetrics.topCategories.slice(0, 7).map((cat) => {
                    const max = Math.max(1, dashboardMetrics.topCategories[0].total);
                    return (
                      <div key={cat.name} className="space-y-1 text-xs">
                        <div className="flex justify-between font-semibold">
                          <span className="truncate pr-2">{cat.name}</span>
                          <span className="tabular-nums font-bold text-[#1b5e20] shrink-0">
                            {currency} {cat.total.toLocaleString()}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#f5f7f5] overflow-hidden">
                          <div
                            style={{ width: `${Math.max(4, Math.round((cat.total / max) * 100))}%` }}
                            className="h-full bg-[#1b5e20] rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#e6ebe6] pb-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                  Recent Expenses &amp; Pending Settlements
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('history')}
                  className="text-[11px] font-bold text-[#388e3c] hover:underline"
                >
                  View All History &rarr;
                </button>
              </div>

              {dashboardMetrics.scoped.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#4a554a]">
                  Click &ldquo;Add Expense&rdquo; above to record your first company expense in this period.
                </div>
              ) : (
                <div className="space-y-2">
                  {dashboardMetrics.scoped.slice(0, 6).map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-extrabold text-[#1b5e20]">
                            {ex.expenseNumber}
                          </span>
                          <span className="text-[10px] text-[#717a6d]">{ex.expenseDate}</span>
                          <span className="text-[10px] font-bold text-[#4a554a] truncate">
                            &bull; {ex.categoryName}
                          </span>
                        </div>
                        <div className="font-bold text-[#171c18] truncate">{ex.title}</div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right tabular-nums">
                          <div className="font-extrabold text-[#171c18]">
                            {currency} {ex.finalAmountLkr.toLocaleString()}
                          </div>
                          {ex.outstandingBalanceLkr > 0 && (
                            <div className="text-[10px] font-bold text-[#ba1a1a]">
                              Due: {currency} {ex.outstandingBalanceLkr.toLocaleString()}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setDetailExpId(ex.id)}
                          className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[11px] font-bold text-[#1b5e20]"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXPENSE HISTORY & MANAGEMENT */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search Expense ID, Title, Vendor, or Bill Ref..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <select
                value={historyCategory}
                onChange={(e) => setHistoryCategory(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              >
                <option value="all">All Categories</option>
                {historyCategoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={historyStatus}
                onChange={(e) =>
                  setHistoryStatus(e.target.value as 'all' | ExpensePaymentStatus)
                }
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              >
                <option value="all">All Payment Statuses</option>
                <option value="paid">Paid</option>
                <option value="partially_paid">Partially Paid</option>
                <option value="unpaid">Unpaid</option>
              </select>
              <select
                value={historyMethod}
                onChange={(e) =>
                  setHistoryMethod(e.target.value as 'all' | ExpensePaymentMethod)
                }
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              >
                <option value="all">All Payment Methods</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#e6ebe6] text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1b5e20]" />
                {(
                  [
                    ['all', 'All Time'],
                    ['today', 'Today'],
                    ['last_7_days', 'Last 7d'],
                    ['this_month', 'This Month'],
                    ['last_month', 'Last Month'],
                    ['custom', 'Custom'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setHistoryDateRange((p) => ({ ...p, preset: k }))}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                      historyDateRange.preset === k
                        ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]'
                        : 'text-[#4a554a] hover:bg-[#f5f7f5]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {historyDateRange.preset === 'custom' && (
                  <div className="flex items-center gap-1.5 ml-1">
                    <input
                      type="date"
                      value={historyDateRange.startDate}
                      onChange={(e) =>
                        setHistoryDateRange((p) => ({ ...p, startDate: e.target.value }))
                      }
                      className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
                    />
                    <span>&rarr;</span>
                    <input
                      type="date"
                      value={historyDateRange.endDate}
                      onChange={(e) =>
                        setHistoryDateRange((p) => ({ ...p, endDate: e.target.value }))
                      }
                      className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#4a554a]" />
                <select
                  value={historySort}
                  onChange={(e) =>
                    setHistorySort(
                      e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest'
                    )
                  }
                  className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px] font-bold"
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                  <option value="highest">Sort: Highest Amount</option>
                  <option value="lowest">Sort: Lowest Amount</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
            {filteredHistory.length === 0 ? (
              <div className="py-14 text-center text-xs text-[#4a554a]">
                No company expenses match your active filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-3.5 font-extrabold">Expense ID</th>
                      <th className="py-3 px-3.5 font-extrabold">Title &amp; Receipts</th>
                      <th className="py-3 px-3.5 font-extrabold">Category</th>
                      <th className="py-3 px-3.5 font-extrabold">Expense Date</th>
                      <th className="py-3 px-3.5 font-extrabold">Vendor</th>
                      <th className="py-3 px-3.5 font-extrabold text-right">Total</th>
                      <th className="py-3 px-3.5 font-extrabold text-right">Paid</th>
                      <th className="py-3 px-3.5 font-extrabold text-right">Balance</th>
                      <th className="py-3 px-3.5 font-extrabold">Method</th>
                      <th className="py-3 px-3.5 font-extrabold">Status</th>
                      <th className="py-3 px-3.5 font-extrabold">Created</th>
                      <th className="py-3 px-3.5 font-extrabold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {filteredHistory.map((ex) => {
                      const attList = attachmentsByExpense.get(ex.id) || [];
                      const attCount = Math.max(ex.attachmentCount, attList.length);
                      return (
                        <tr key={ex.id} className="hover:bg-[#f5f7f5]/60">
                          <td className="py-3 px-3.5 font-mono font-bold text-[#1b5e20] whitespace-nowrap">
                            {ex.expenseNumber}
                          </td>
                          <td className="py-3 px-3.5 min-w-[180px]">
                            <div className="font-bold text-[#171c18]">{ex.title}</div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#717a6d]">
                              {ex.referenceNumber && <span>Bill: {ex.referenceNumber}</span>}
                              {attCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[#1b5e20] font-bold">
                                  <FileText className="w-3 h-3" /> {attCount} receipt(s)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3.5 text-[11px] font-semibold text-[#1b5e20]">
                            {ex.categoryName}
                          </td>
                          <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                            {ex.expenseDate}
                          </td>
                          <td className="py-3 px-3.5 text-[#4a554a]">{ex.vendor}</td>
                          <td className="py-3 px-3.5 text-right font-extrabold tabular-nums whitespace-nowrap">
                            {currency} {ex.finalAmountLkr.toLocaleString()}
                          </td>
                          <td className="py-3 px-3.5 text-right font-bold text-[#1b5e20] tabular-nums whitespace-nowrap">
                            {currency} {ex.amountPaidLkr.toLocaleString()}
                          </td>
                          <td
                            className={`py-3 px-3.5 text-right font-extrabold tabular-nums whitespace-nowrap ${
                              ex.outstandingBalanceLkr > 0 ? 'text-[#ba1a1a]' : 'text-[#4a554a]'
                            }`}
                          >
                            {currency} {ex.outstandingBalanceLkr.toLocaleString()}
                          </td>
                          <td className="py-3 px-3.5 uppercase text-[10px] font-bold text-[#4a554a] whitespace-nowrap">
                            {ex.paymentMethod.replace('_', ' ')}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                ex.paymentStatus === 'paid'
                                  ? 'bg-[#1b5e20] text-white'
                                  : ex.paymentStatus === 'partially_paid'
                                  ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]'
                                  : 'bg-[#ffdad6]/80 text-[#93000a]'
                              }`}
                            >
                              {ex.paymentStatus.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-[10px] text-[#717a6d] whitespace-nowrap">
                            {ex.createdAt ? new Date(ex.createdAt).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3 px-3.5 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => setDetailExpId(ex.id)}
                              className="p-1.5 rounded-lg text-[#1b5e20] hover:bg-[#e8f5e9] inline-flex"
                              title="View details & receipts"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && actor && ex.outstandingBalanceLkr > 0 && (
                              <button
                                type="button"
                                onClick={() => openRecordPaymentModal(ex)}
                                className="p-1.5 rounded-lg text-[#1b5e20] hover:bg-[#e8f5e9] inline-flex"
                                title="Record payment"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canEdit && actor && (
                              <button
                                type="button"
                                onClick={() => openEditExpenseModal(ex)}
                                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#e8f5e9] inline-flex"
                                title="Edit expense"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && actor && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(ex)}
                                className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex"
                                title="Delete expense"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: EXPENSE PAYMENT TRACKING */}
      {tab === 'payments' && (
        <div className="space-y-6">
          {/* Open / Partially Paid Bills Queue */}
          <div className="bg-white rounded-2xl border border-[#a5d6a7] shadow-xs overflow-hidden">
            <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-2 bg-[#f5f7f5]">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Unpaid &amp; Partially Paid Expense Balances ({unpaidAndPartialQueue.length})
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  Record follow-up partial or full settlements; balances and statuses recalculate automatically.
                </p>
              </div>
              <span className="text-xs font-extrabold text-[#ba1a1a] tabular-nums">
                Total Outstanding: {currency}{' '}
                {unpaidAndPartialQueue
                  .reduce((s, e) => s + e.outstandingBalanceLkr, 0)
                  .toLocaleString()}
              </span>
            </div>

            {unpaidAndPartialQueue.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#4a554a]">
                All recorded expenses are currently paid in full.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Expense ID</th>
                      <th className="py-3 px-4 font-extrabold">Title &amp; Vendor</th>
                      <th className="py-3 px-4 font-extrabold">Date</th>
                      <th className="py-3 px-4 font-extrabold text-right">Total</th>
                      <th className="py-3 px-4 font-extrabold text-right">Paid</th>
                      <th className="py-3 px-4 font-extrabold text-right">Outstanding</th>
                      <th className="py-3 px-4 font-extrabold">Status</th>
                      <th className="py-3 px-4 font-extrabold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {unpaidAndPartialQueue.map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">
                          {ex.expenseNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold">{ex.title}</div>
                          <div className="text-[10px] text-[#717a6d]">{ex.vendor}</div>
                        </td>
                        <td className="py-3 px-4 font-mono">{ex.expenseDate}</td>
                        <td className="py-3 px-4 text-right font-bold tabular-nums">
                          {currency} {ex.finalAmountLkr.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right text-[#1b5e20] font-bold tabular-nums">
                          {currency} {ex.amountPaidLkr.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right text-[#ba1a1a] font-extrabold tabular-nums">
                          {currency} {ex.outstandingBalanceLkr.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-[#ffdad6]/80 text-[#93000a] text-[10px] font-bold uppercase">
                            {ex.paymentStatus.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canEdit && actor ? (
                            <button
                              type="button"
                              onClick={() => openRecordPaymentModal(ex)}
                              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Record Payment</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#717a6d]">View only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Payment Ledger */}
          <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
            <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                Expense Payment History Ledger ({filteredPaymentLogs.length})
              </h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Filter by Expense or Ref..."
                  className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-56"
                />
              </div>
            </div>
            {filteredPaymentLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#4a554a]">
                No expense payment installments logged yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Payment Date</th>
                      <th className="py-3 px-4 font-extrabold">Expense</th>
                      <th className="py-3 px-4 font-extrabold">Method</th>
                      <th className="py-3 px-4 font-extrabold">Reference</th>
                      <th className="py-3 px-4 font-extrabold">Notes</th>
                      <th className="py-3 px-4 font-extrabold text-right">Amount Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {filteredPaymentLogs.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono">{p.paymentDate}</td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#171c18]">{p.expenseTitle}</div>
                          <div className="font-mono text-[10px] text-[#1b5e20]">
                            {p.expenseNumber || p.expenseId}
                          </div>
                        </td>
                        <td className="py-3 px-4 uppercase text-[10px] font-bold">
                          {p.paymentMethod.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#4a554a]">
                          {p.referenceNumber || '—'}
                        </td>
                        <td className="py-3 px-4 text-[#4a554a]">{p.notes || '—'}</td>
                        <td className="py-3 px-4 text-right font-extrabold text-[#1b5e20] tabular-nums">
                          {currency} {p.amountLkr.toLocaleString()}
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

      {/* TAB 4: EXPENSE CATEGORIES MANAGEMENT */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Expense Categories ({categories.length})
              </h3>
              <p className="text-xs text-[#4a554a]">
                Organize HI OPPA company expenses, inspect totals per category, or add custom classifications.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {actor && canCreate && categories.length < DEFAULT_EXPENSE_CATEGORIES.length && (
                <button
                  type="button"
                  onClick={() =>
                    void ensureDefaultExpenseCategories(categories, actor)
                      .then((added) =>
                        setNotice(
                          added > 0
                            ? `Added ${added} missing default category/categories.`
                            : 'All 15 default categories already exist.'
                        )
                      )
                      .catch((err) => setError(toSafeUserMessage(err)))
                  }
                  className="h-9 px-3.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold"
                >
                  Restore Missing Defaults
                </button>
              )}
              {actor && canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatName('');
                    setCatDesc('');
                    setCatActive(true);
                    setCatModalOpen(true);
                  }}
                  className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Custom Category</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {categories.map((cat) => {
              const stats = categoryTotals.get(cat.name) || { count: 0, total: 0 };
              return (
                <div
                  key={cat.id}
                  className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${
                    cat.active ? 'border-[#e6ebe6]' : 'border-[#e6ebe6] opacity-70 bg-[#f5f7f5]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-extrabold text-[#171c18]">{cat.name}</h4>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                              cat.active
                                ? 'bg-[#e8f5e9] text-[#1b5e20]'
                                : 'bg-[#ffdad6]/70 text-[#93000a]'
                            }`}
                          >
                            {cat.active ? 'Active' : 'Inactive'}
                          </span>
                          {cat.isDefault && (
                            <span className="px-2 py-0.5 rounded bg-[#f5f7f5] text-[#4a554a] text-[9px] font-bold uppercase">
                              Default
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="text-sm font-extrabold text-[#1b5e20]">
                          {currency} {stats.total.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-[#717a6d]">
                          {stats.count} expense(s)
                        </div>
                      </div>
                    </div>
                    {cat.description && (
                      <p className="text-xs text-[#4a554a]">{cat.description}</p>
                    )}
                  </div>

                  {actor && canEdit && (
                    <div className="pt-2 border-t border-[#e6ebe6] flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(cat);
                          setCatName(cat.name);
                          setCatDesc(cat.description || '');
                          setCatActive(cat.active);
                          setCatModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#e6ebe6] hover:bg-[#e8f5e9] text-[#1b5e20] font-bold inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void toggleExpenseCategoryActive(cat, !cat.active, actor)
                            .then(() =>
                              setNotice(
                                `${cat.active ? 'Deactivated' : 'Activated'} category "${cat.name}".`
                              )
                            )
                            .catch((err) => setError(toSafeUserMessage(err)))
                        }
                        className={`px-2.5 py-1 rounded-lg font-bold ${
                          cat.active
                            ? 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]'
                            : 'bg-[#1b5e20] text-white'
                        }`}
                      >
                        {cat.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: ANALYTICS & REPORTS */}
      {tab === 'reports' && (
        <ExpenseAnalyticsReportsTab
          expenses={normalizedExpenses}
          currency={currency}
          canExport={canExport}
          onOpenPrintModal={setPrintReport}
        />
      )}

      {/* TAB 6: RECURRING EXPENSE MANAGEMENT */}
      {tab === 'recurring' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Recurring Expense Schedules ({recurringConfigs.length})
              </h3>
              <p className="text-xs text-[#4a554a]">
                Configure weekly, monthly, or yearly expenses. Due schedules generate strictly as{' '}
                <strong>Unpaid</strong> entries for manual payment verification.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(canApprove || canCreate) && actor && (
                <button
                  type="button"
                  disabled={generatingRec || dueRecurringList.length === 0}
                  onClick={() => void handleGenerateDueRecurring()}
                  className="h-9 px-3.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] disabled:opacity-50 text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generatingRec ? 'animate-spin' : ''}`} />
                  <span>Generate Due ({dueRecurringList.length})</span>
                </button>
              )}
              {canCreate && actor && (
                <button
                  type="button"
                  onClick={openNewRecurringModal}
                  className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Recurring Schedule</span>
                </button>
              )}
            </div>
          </div>

          {recurringConfigs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#e6ebe6] py-14 text-center text-xs text-[#4a554a]">
              No recurring expenses configured yet. Add schedules for Office Rent, Internet, Salaries, or SaaS subscriptions.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Name</th>
                      <th className="py-3 px-4 font-extrabold">Category</th>
                      <th className="py-3 px-4 font-extrabold">Vendor</th>
                      <th className="py-3 px-4 font-extrabold">Frequency</th>
                      <th className="py-3 px-4 font-extrabold">Next Due Date</th>
                      <th className="py-3 px-4 font-extrabold text-right">Amount</th>
                      <th className="py-3 px-4 font-extrabold">Status</th>
                      <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {recurringConfigs.map((cfg) => {
                      const isDue = cfg.active && cfg.nextDueDate <= todayIso;
                      return (
                        <tr key={cfg.id} className={isDue ? 'bg-[#e8f5e9]/35' : ''}>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#171c18]">{cfg.name}</div>
                            {cfg.lastGeneratedDate && (
                              <div className="text-[10px] text-[#717a6d]">
                                Last generated: {cfg.lastGeneratedDate}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#1b5e20] font-semibold">
                            {cfg.categoryName}
                          </td>
                          <td className="py-3 px-4 text-[#4a554a]">{cfg.vendor || '—'}</td>
                          <td className="py-3 px-4 uppercase text-[10px] font-bold">
                            {cfg.frequency}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <span className={isDue ? 'font-extrabold text-[#ba1a1a]' : ''}>
                              {cfg.nextDueDate}
                            </span>
                            {isDue && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#ffdad6] text-[#93000a] text-[9px] font-extrabold uppercase">
                                Due
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                            {currency} {cfg.amountLkr.toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                cfg.active
                                  ? 'bg-[#e8f5e9] text-[#1b5e20]'
                                  : 'bg-[#f5f7f5] text-[#717a6d]'
                              }`}
                            >
                              {cfg.active ? 'Active' : 'Paused'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                            {actor && canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditRecurringModal(cfg)}
                                  className="p-1.5 rounded-lg text-[#1b5e20] hover:bg-[#e8f5e9]"
                                  title="Edit schedule"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void toggleRecurringExpenseActive(cfg, !cfg.active, actor).catch((err) =>
                                      setError(toSafeUserMessage(err, 'Unable to update recurring schedule status.'))
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-[#e6ebe6] text-[10px] font-bold hover:bg-[#e8f5e9]"
                                >
                                  {cfg.active ? 'Pause' : 'Activate'}
                                </button>
                              </>
                            )}
                            {actor && canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteRecurringExpenseConfig(cfg.id, actor).catch((err) =>
                                    setError(toSafeUserMessage(err, 'Unable to delete recurring schedule.'))
                                  )
                                }
                                className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                                title="Delete schedule"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: UNIFIED PROFIT, SALES LEDGER & CUSTOMER/SUPPLIER PAYMENTS */}
      {tab === 'profit-ledger' && canViewFinance && (
        <ExpenseFinancialLedgerTab
          orders={orders}
          walkInSales={walkInSales}
          normalizedExpenses={normalizedExpenses}
          payments={payments}
          transactions={transactions}
          inventory={inventory}
          purchaseOrders={purchaseOrders}
          returnsList={returnsList}
          currency={currency}
          actor={actor}
          canCreateFinance={canCreateFinance}
          canExportFinance={canExportFinance}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => setError(msg)}
        />
      )}

      {/* ADD / EDIT EXPENSE MODAL */}
      {expModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setExpModalOpen(false)} />
          <form
            onSubmit={handleSaveExpenseForm}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between bg-[#f5f7f5]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {editingExpense ? 'Edit Company Expense' : 'Record New Company Expense'}
                </h3>
                <p className="text-[11px] font-mono text-[#1b5e20] font-bold">
                  Expense ID: {fExpenseNumber}
                </p>
              </div>
              <button type="button" onClick={() => setExpModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Basic Info */}
              <div className="space-y-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  1. Basic Information
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="font-bold block mb-1">Expense Title *</label>
                    <input
                      required
                      value={fTitle}
                      onChange={(e) => setFTitle(e.target.value)}
                      placeholder="e.g. Matara Office Monthly Lease or DHL Korea Air Freight"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Expense Category *</label>
                    <select
                      value={fCategoryId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setFCategoryId(nextId);
                        const cat = selectableCategories.find((c) => c.id === nextId);
                        setFCostScope(inferExpenseCostScope(cat?.slug || '', nextId));
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    >
                      {selectableCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Expense Date *</label>
                    <input
                      type="date"
                      required
                      value={fDate}
                      onChange={(e) => setFDate(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Vendor / Supplier Name (Optional)</label>
                    <input
                      list="hioppa-expense-vendors"
                      value={fVendor}
                      onChange={(e) => setFVendor(e.target.value)}
                      placeholder="e.g. Sri Lanka Telecom, DHL, Landlord"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                    <datalist id="hioppa-expense-vendors">
                      {knownVendors.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Reference / Bill Number (Optional)</label>
                    <input
                      value={fRefNumber}
                      onChange={(e) => setFRefNumber(e.target.value)}
                      placeholder="INV-2026-..."
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold block mb-1">Accounting Classification</label>
                    <select
                      value={fCostScope}
                      onChange={(e) => setFCostScope(e.target.value as ExpenseCostScope)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    >
                      <option value="operating_overhead">
                        Operating Overhead Expense (Rent, Salaries, Utilities, Marketing, Office)
                      </option>
                      <option value="landed_import">
                        Import / Shipping Cost (Coordinate with Purchase Order Landed Cost to prevent double-counting)
                      </option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold block mb-1">Description / Notes (Optional)</label>
                    <textarea
                      rows={2}
                      value={fDescription}
                      onChange={(e) => setFDescription(e.target.value)}
                      placeholder="Details about goods/services billed..."
                      className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                  </div>
                </div>
              </div>

              {/* Amount Breakdown */}
              <div className="space-y-3 pt-3 border-t border-[#e6ebe6]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                    2. Expense Amount (LKR)
                  </span>
                  <span className="text-xs font-extrabold text-[#1b5e20] tabular-nums">
                    Final Expense: {currency} {formTotals.finalAmountLkr.toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Base Amount *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={fBaseAmount || ''}
                      onChange={(e) => setFBaseAmount(Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Additional Charges</label>
                    <input
                      type="number"
                      min={0}
                      value={fAdditionalCharges || ''}
                      onChange={(e) => setFAdditionalCharges(Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Tax Amount</label>
                    <input
                      type="number"
                      min={0}
                      value={fTax || ''}
                      onChange={(e) => setFTax(Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Discount</label>
                    <input
                      type="number"
                      min={0}
                      value={fDiscount || ''}
                      onChange={(e) => setFDiscount(Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Payment Information */}
              <div className="space-y-3 pt-3 border-t border-[#e6ebe6]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                    3. Payment Information
                  </span>
                  <span className="text-xs font-bold text-[#ba1a1a] tabular-nums">
                    Outstanding Balance: {currency} {formPayPreview.outstandingBalanceLkr.toLocaleString()}
                  </span>
                </div>

                {editingExpense && editingExpense.amountPaidLkr > 0 ? (
                  <div className="p-3 rounded-xl bg-[#e8f5e9]/70 border border-[#a5d6a7] text-[11px] text-[#1b5e20]">
                    Already Paid: <strong>{currency} {editingExpense.amountPaidLkr.toLocaleString()}</strong>{' '}
                    ({editingExpense.paymentStatus.replace('_', ' ')}). Use{' '}
                    <strong>Record Payment</strong> on the expense row to log additional partial or balance settlements.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold block mb-1">Payment Method</label>
                      <select
                        value={fPayMethod}
                        onChange={(e) =>
                          setFPayMethod(e.target.value as ExpensePaymentMethod)
                        }
                        className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      >
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="cheque">Cheque</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Payment Status</label>
                      <select
                        value={fPayStatus}
                        onChange={(e) => {
                          const st = e.target.value as ExpensePaymentStatus;
                          setFPayStatus(st);
                          if (st === 'paid') setFAmountPaid(formTotals.finalAmountLkr);
                          else if (st === 'unpaid') setFAmountPaid(0);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      >
                        <option value="paid">Paid</option>
                        <option value="partially_paid">Partially Paid</option>
                        <option value="unpaid">Unpaid</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Amount Paid (LKR)</label>
                      <input
                        type="number"
                        min={0}
                        max={formTotals.finalAmountLkr}
                        disabled={fPayStatus !== 'partially_paid'}
                        value={
                          fPayStatus === 'paid'
                            ? formTotals.finalAmountLkr
                            : fPayStatus === 'unpaid'
                            ? 0
                            : fAmountPaid
                        }
                        onChange={(e) => setFAmountPaid(Number(e.target.value) || 0)}
                        className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-70 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Payment Date</label>
                      <input
                        type="date"
                        value={fPayDate}
                        disabled={formPayPreview.amountPaidLkr === 0}
                        onChange={(e) => setFPayDate(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Payment Reference No</label>
                      <input
                        value={fPayRef}
                        disabled={formPayPreview.amountPaidLkr === 0}
                        onChange={(e) => setFPayRef(e.target.value)}
                        placeholder="Slip / Cheque / TXN ID"
                        className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Payment Notes</label>
                      <input
                        value={fPayNotes}
                        onChange={(e) => setFPayNotes(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Receipt Upload Queue */}
              <div className="space-y-2 pt-3 border-t border-[#e6ebe6]">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] block">
                  4. Attach Receipts / Bills (PDF, JPG, JPEG, PNG)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="h-9 px-3.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Select Receipt File(s)</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => {
                        if (!e.target.files) return;
                        setFQueuedFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                      }}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[11px] text-[#4a554a]">
                    Max 10 MB per file. Stored securely for authorized access.
                  </span>
                </div>
                {fQueuedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {fQueuedFiles.map((file, idx) => (
                      <span
                        key={`${file.name}-${idx}`}
                        className="px-2.5 py-1 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3 h-3 text-[#1b5e20]" />
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[#ba1a1a]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#e6ebe6] bg-[#f5f7f5] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingExp}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase"
              >
                {savingExp ? 'Saving...' : editingExpense ? 'Save Changes' : 'Record Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECORD FOLLOW-UP PAYMENT MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setPayTarget(null)} />
          <form
            onSubmit={handleRecordFollowUpPayment}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Record Expense Payment
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  {payTarget.expenseNumber} &bull; {payTarget.title}
                </p>
              </div>
              <button type="button" onClick={() => setPayTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums">
              <div>
                <div className="text-[10px] text-[#4a554a] font-bold">Total</div>
                <div className="font-extrabold">
                  {currency} {payTarget.finalAmountLkr.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#1b5e20] font-bold">Paid</div>
                <div className="font-extrabold text-[#1b5e20]">
                  {currency} {payTarget.amountPaidLkr.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#93000a] font-bold">Balance Due</div>
                <div className="font-extrabold text-[#ba1a1a]">
                  {currency} {payTarget.outstandingBalanceLkr.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Payment Amount (LKR) *</label>
                <input
                  type="number"
                  min={1}
                  max={payTarget.outstandingBalanceLkr}
                  required
                  value={payAmt || ''}
                  onChange={(e) => setPayAmt(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as ExpensePaymentMethod)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Reference Number</label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Slip / Cheque / Wire ID"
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
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white font-bold uppercase"
              >
                {savingPay ? 'Recording...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CATEGORY CREATE / EDIT MODAL */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setCatModalOpen(false)} />
          <form
            onSubmit={handleSaveCategoryForm}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingCat ? 'Edit Expense Category' : 'Add Custom Expense Category'}
              </h3>
              <button type="button" onClick={() => setCatModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="font-bold block mb-1">Category Name *</label>
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Cold Storage Maintenance"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={catActive}
                  onChange={(e) => setCatActive(e.target.checked)}
                />
                <span>Active (selectable when recording new expenses)</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCat}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white font-bold uppercase"
              >
                {savingCat ? 'Saving...' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECURRING EXPENSE MODAL */}
      {recModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setRecModalOpen(false)} />
          <form
            onSubmit={handleSaveRecurringForm}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {editingRec ? 'Edit Recurring Expense' : 'Configure Recurring Expense'}
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  Scheduled entries always generate as Unpaid pending authorized confirmation.
                </p>
              </div>
              <button type="button" onClick={() => setRecModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="font-bold block mb-1">Recurring Expense Name *</label>
                <input
                  required
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                  placeholder="e.g. Matara Office Lease"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Category *</label>
                <select
                  value={rCatId}
                  onChange={(e) => setRCatId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  {selectableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Vendor (Optional)</label>
                <input
                  value={rVendor}
                  onChange={(e) => setRVendor(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Amount (LKR) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={rAmount || ''}
                  onChange={(e) => setRAmount(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Frequency</label>
                <select
                  value={rFreq}
                  onChange={(e) => setRFreq(e.target.value as RecurringFrequency)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Start Date *</label>
                <input
                  type="date"
                  required
                  value={rStartDate}
                  onChange={(e) => setRStartDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Next Due Date *</label>
                <input
                  type="date"
                  required
                  value={rNextDue}
                  onChange={(e) => setRNextDue(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Notes</label>
                <input
                  value={rNotes}
                  onChange={(e) => setRNotes(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={rActive}
                  onChange={(e) => setRActive(e.target.checked)}
                />
                <span>Active Schedule</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRec}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white font-bold uppercase"
              >
                {savingRec ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60" onClick={() => setDeleteTarget(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2.5 text-[#ba1a1a]">
              <Clock className="w-5 h-5" />
              <h3 className="text-base font-extrabold">Confirm Expense Deletion</h3>
            </div>
            <p className="text-[#4a554a]">
              Permanently delete <strong>{deleteTarget.expenseNumber}</strong> (&ldquo;
              {deleteTarget.title}&rdquo;) for{' '}
              <strong>
                {currency} {deleteTarget.finalAmountLkr.toLocaleString()}
              </strong>
              ? Associated payment logs and uploaded receipt attachments will also be removed.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingExp}
                onClick={() => void confirmDeleteExpense()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] text-white font-bold uppercase"
              >
                {deletingExp ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPENSE DETAILS + RECEIPTS MODAL */}
      {detailExpense && (
        <ExpenseDetailModal
          expense={detailExpense}
          payments={paymentsByExpense.get(detailExpense.id) || []}
          attachments={attachmentsByExpense.get(detailExpense.id) || []}
          auditLogs={auditLogs.filter((l) => l.entityId === detailExpense.id)}
          currency={currency}
          actor={actor}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={() => setDetailExpId(null)}
          onEdit={() => {
            const target = detailExpense;
            setDetailExpId(null);
            openEditExpenseModal(target);
          }}
          onRecordPayment={() => {
            const target = detailExpense;
            setDetailExpId(null);
            openRecordPaymentModal(target);
          }}
          onPreviewAttachment={(att) => setPreviewAttachment(att)}
        />
      )}

      {/* RECEIPT VIEWER MODAL */}
      {previewAttachment && (
        <ReceiptViewerModal
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
        />
      )}

      {/* PRINTABLE PDF STATEMENT MODAL */}
      {printReport && (
        <ExpensePrintReportModal
          title={printReport.title}
          periodLabel={printReport.periodLabel}
          currency={currency}
          totalAmount={printReport.rows.reduce((s, e) => s + e.finalAmountLkr, 0)}
          paidAmount={printReport.rows.reduce((s, e) => s + e.amountPaidLkr, 0)}
          outstandingAmount={printReport.rows.reduce(
            (s, e) => s + e.outstandingBalanceLkr,
            0
          )}
          expenses={printReport.rows}
          onClose={() => setPrintReport(null)}
        />
      )}
    </div>
  );
}
