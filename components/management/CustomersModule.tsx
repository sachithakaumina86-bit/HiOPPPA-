'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import {
  InvoicePaymentHistoryModal,
  InvoiceStatusBadge,
  RecordInvoicePaymentModal,
} from '@/components/management/InvoicePaymentModals';
import { InvoicePreviewModal } from '@/components/management/InvoicePreviewModal';
import { WalkInReceiptModal } from '@/components/management/WalkInReceiptModal';
import { useAdminAuth } from '@/lib/admin-auth';
import { downloadInvoicePdf, InvoicePdfContext } from '@/lib/invoice-pdf';
import {
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
} from '@/lib/invoice-validation';
import { exportToSafeCsv, ManagementActor } from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  BusinessSettings,
  CustomerClassification,
  CustomerRecord,
  InvoiceRecord,
  OrderRecord,
  PaymentRecord,
  WalkInSaleRecord,
} from '@/lib/types';
import {
  findCustomerByMobile,
  normalizeMobileKey,
  saveWalkInCustomer,
} from '@/lib/walkin-sales-service';

interface EnrichedCustomerRow extends CustomerRecord {
  computedOrdersCount: number;
  computedOnlineCount: number;
  computedWalkInCount: number;
  computedTotalSpent: number;
  computedOutstanding: number;
  computedLastPurchase: string;
}

export function CustomersModule({
  customers,
  orders,
  walkInSales = [],
  payments = [],
  invoices = [],
  businessSettings = null,
}: {
  customers: CustomerRecord[];
  orders: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  payments?: PaymentRecord[];
  invoices?: InvoiceRecord[];
  businessSettings?: BusinessSettings | null;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { websiteSettings, contactSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const isOwner = role === 'owner';
  const basePath = isOwner ? '/owner' : '/director';
  const canViewWalkIn = isOwner || hasPermission('walkInSales', 'view');
  const canViewFinance = isOwner || hasPermission('finance', 'view');
  const canViewInvoices = isOwner || hasPermission('invoices', 'view');
  const canCreateInvoices = isOwner || (canViewInvoices && hasPermission('invoices', 'create'));
  const canRecordInvoicePayment =
    isOwner ||
    hasPermission('invoices', 'create') ||
    hasPermission('invoices', 'edit') ||
    hasPermission('invoices', 'approve');
  const canApproveInvoice = isOwner || hasPermission('invoices', 'approve');

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [district, setDistrict] = useState('Matara');
  const [city, setCity] = useState('Matara');
  const [tier, setTier] = useState<CustomerRecord['loyaltyTier']>('standard');
  const [classification, setClassification] = useState<CustomerClassification>('retail');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Customer Purchase & Invoice History drawer/modal
  const [historyCustomer, setHistoryCustomer] = useState<EnrichedCustomerRow | null>(null);
  const [historyTab, setHistoryTab] = useState<
    'transactions' | 'products' | 'payments' | 'invoices'
  >('transactions');
  const [receiptSale, setReceiptSale] = useState<WalkInSaleRecord | null>(null);
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);
  const [paymentHistoryInvoiceId, setPaymentHistoryInvoiceId] = useState<string | null>(null);
  const [recordPaymentInvoiceId, setRecordPaymentInvoiceId] = useState<string | null>(null);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null);

  const canCreate = hasPermission('customers', 'create');
  const canEdit = hasPermission('customers', 'edit');
  const canExport = hasPermission('customers', 'export');

  const pdfContext: InvoicePdfContext = useMemo(
    () => ({ businessSettings, websiteSettings, contactSettings }),
    [businessSettings, contactSettings, websiteSettings]
  );

  const activePreviewInvoice = useMemo(
    () => (previewInvoiceId ? invoices.find((i) => i.id === previewInvoiceId) || null : null),
    [invoices, previewInvoiceId]
  );
  const activePaymentHistoryInvoice = useMemo(
    () =>
      paymentHistoryInvoiceId
        ? invoices.find((i) => i.id === paymentHistoryInvoiceId) || null
        : null,
    [invoices, paymentHistoryInvoiceId]
  );
  const activeRecordPaymentInvoice = useMemo(
    () =>
      recordPaymentInvoiceId
        ? invoices.find((i) => i.id === recordPaymentInvoiceId) || null
        : null,
    [invoices, recordPaymentInvoiceId]
  );

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  const liveDuplicateCustomer = useMemo(() => {
    if (!modalOpen || phone.replace(/\D/g, '').length < 7) return null;
    return findCustomerByMobile(customers, phone, editingId);
  }, [customers, editingId, modalOpen, phone]);

  // Deduplicated CRM records enriched with live Online Orders + (Owner-only) Walk-in Office Sales
  const mergedCustomers = useMemo(() => {
    const map = new Map<string, CustomerRecord>();
    const archivedKeys = new Set<string>();

    const getCanonicalKey = (custId?: string, rawPhone?: string) => {
      const mobileKey = normalizeMobileKey(rawPhone || '');
      if (mobileKey) return mobileKey;
      return custId || '';
    };

    for (const c of customers) {
      const key = getCanonicalKey(c.id, c.phone);
      if (!key) continue;
      if (c.archived === true) {
        archivedKeys.add(key);
        if (c.id) archivedKeys.add(c.id);
        continue;
      }
      map.set(key, c);
    }

    for (const o of orders) {
      if (o.orderStatus === 'cancelled') continue;
      const key = getCanonicalKey(o.customerId, o.customerPhone);
      if (!key || archivedKeys.has(key) || (o.customerId && archivedKeys.has(o.customerId))) continue;
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: o.customerName,
          email: o.customerEmail || '',
          phone: o.customerPhone || '',
          normalizedMobile: normalizeMobileKey(o.customerPhone || ''),
          district: o.district || 'Matara',
          city: o.city || 'Matara',
          addressLine: o.addressLine || '',
          totalOrders: 0,
          totalSpentLkr: 0,
          customerSource: 'website',
          loyaltyTier: 'standard',
          lastOrderAt: o.createdAt,
        });
      }
    }

    const activeOrders = orders.filter((o) => o.orderStatus !== 'cancelled');
    const activeWalkIns = canViewWalkIn
      ? walkInSales.filter((w) => w.saleStatus !== 'voided')
      : [];

    const enriched: EnrichedCustomerRow[] = Array.from(map.entries()).map(([key, c]) => {
      const custMobile = c.normalizedMobile || normalizeMobileKey(c.phone);

      const matchedOnline = activeOrders.filter((o) => {
        const om = normalizeMobileKey(o.customerPhone || '');
        return o.customerId === c.id || (custMobile && om && om === custMobile);
      });

      const matchedWalkIn = activeWalkIns.filter((w) => {
        if (w.customerType === 'guest') return false;
        const wm = normalizeMobileKey(w.customerPhone || '');
        return (
          w.customerId === c.id ||
          w.customerId === key ||
          (custMobile && wm && wm === custMobile)
        );
      });

      const onlineCount = matchedOnline.length;
      const walkInCount = matchedWalkIn.length;
      const onlineSpent = matchedOnline.reduce((s, o) => s + (o.total || 0), 0);
      const walkInSpent = matchedWalkIn.reduce((s, w) => s + (w.finalPayableLkr || 0), 0);
      const walkInOutstanding = matchedWalkIn.reduce(
        (s, w) => s + (w.outstandingBalanceLkr || 0),
        0
      );

      const computedOrdersCount = Math.max(c.totalOrders || 0, onlineCount + walkInCount);
      const computedTotalSpent = Math.max(c.totalSpentLkr || 0, onlineSpent + walkInSpent);
      const computedOutstanding =
        matchedWalkIn.length > 0 ? walkInOutstanding : c.outstandingBalanceLkr || 0;

      const allDates = [
        c.lastOrderAt || '',
        ...matchedOnline.map((o) => o.createdAt || ''),
        ...matchedWalkIn.map((w) => w.createdAt || w.saleDate || ''),
      ].filter(Boolean);
      allDates.sort((a, b) => b.localeCompare(a));

      return {
        ...c,
        computedOrdersCount,
        computedOnlineCount: onlineCount,
        computedWalkInCount: walkInCount,
        computedTotalSpent,
        computedOutstanding,
        computedLastPurchase: allDates[0] || c.updatedAt || '',
      };
    });

    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return enriched
      .filter((c) => {
        if (!q) return true;
        const phoneDigits = (c.phone || '').replace(/\D/g, '');
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.district || '').toLowerCase().includes(q) ||
          (qDigits.length >= 3 && phoneDigits.includes(qDigits))
        );
      })
      .sort((a, b) => b.computedLastPurchase.localeCompare(a.computedLastPurchase));
  }, [canViewWalkIn, customers, orders, searchQuery, walkInSales]);

  const historyData = useMemo(() => {
    if (!historyCustomer) return null;
    const custMobile =
      historyCustomer.normalizedMobile || normalizeMobileKey(historyCustomer.phone);

    const custOrders = orders
      .filter((o) => {
        const om = normalizeMobileKey(o.customerPhone || '');
        return o.customerId === historyCustomer.id || (custMobile && om && om === custMobile);
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const custWalkIns = canViewWalkIn
      ? walkInSales
          .filter((w) => {
            if (w.customerType === 'guest') return false;
            const wm = normalizeMobileKey(w.customerPhone || '');
            return (
              w.customerId === historyCustomer.id || (custMobile && wm && wm === custMobile)
            );
          })
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      : [];

    const relatedRefIds = new Set<string>([
      ...custOrders.map((o) => o.orderId),
      ...custWalkIns.map((w) => w.saleId),
    ]);

    const custPayments =
      canViewWalkIn || canViewFinance
        ? payments
            .filter(
              (p) =>
                p.customerId === historyCustomer.id ||
                (p.orderId && relatedRefIds.has(p.orderId))
            )
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        : [];

    const custInvoices = canViewInvoices
      ? invoices
          .filter((inv) => {
            const im = normalizeMobileKey(inv.customerSnapshot?.phone || '');
            return inv.customerId === historyCustomer.id || (custMobile && im && im === custMobile);
          })
          .sort((a, b) =>
            (b.createdAt || b.issueDate || '').localeCompare(a.createdAt || a.issueDate || '')
          )
      : [];

    const prodAgg = new Map<
      string,
      { productId: string; name: string; sku: string; qty: number; totalLkr: number }
    >();

    for (const o of custOrders) {
      if (o.orderStatus === 'cancelled') continue;
      for (const it of o.items || []) {
        const existing = prodAgg.get(it.productId) || {
          productId: it.productId,
          name: it.productName,
          sku: it.productId,
          qty: 0,
          totalLkr: 0,
        };
        existing.qty += it.quantity || 1;
        existing.totalLkr += it.lineTotal || 0;
        prodAgg.set(it.productId, existing);
      }
    }

    for (const w of custWalkIns) {
      if (w.saleStatus === 'voided') continue;
      for (const it of w.items || []) {
        const existing = prodAgg.get(it.productId) || {
          productId: it.productId,
          name: it.productName,
          sku: it.sku || it.productId,
          qty: 0,
          totalLkr: 0,
        };
        existing.qty += it.quantity || 1;
        existing.totalLkr += it.lineTotalLkr || 0;
        prodAgg.set(it.productId, existing);
      }
    }

    const timeline = [
      ...custWalkIns.map((w) => ({
        kind: 'walk_in' as const,
        id: w.saleId,
        date: w.createdAt || w.saleDate,
        channelLabel: 'Walk-in Office POS',
        itemsSummary: (w.items || [])
          .map((i) => `${i.productName} ×${i.quantity}`)
          .join(', '),
        paymentLabel: `${w.paymentMethod.replace('_', ' ')} · ${w.paymentStatus.replace('_', ' ')}`,
        totalLkr: w.finalPayableLkr,
        paidLkr: w.amountPaidLkr,
        balanceLkr: w.outstandingBalanceLkr,
        status: w.saleStatus,
        walkInSale: w,
      })),
      ...custOrders.map((o) => ({
        kind: 'online' as const,
        id: o.orderId,
        date: o.createdAt || '',
        channelLabel:
          o.source === 'whatsapp'
            ? 'WhatsApp Order'
            : o.source === 'manual'
            ? 'Manual Order'
            : 'Website Order',
        itemsSummary: (o.items || [])
          .map((i) => `${i.productName} ×${i.quantity}`)
          .join(', '),
        paymentLabel: `${o.paymentMethod.replace('_', ' ')} · ${o.paymentStatus.replace(/_/g, ' ')}`,
        totalLkr: o.total,
        paidLkr: o.orderStatus === 'delivered' ? o.total : 0,
        balanceLkr: 0,
        status: o.orderStatus,
        walkInSale: null as WalkInSaleRecord | null,
      })),
    ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return {
      custOrders,
      custWalkIns,
      custPayments,
      custInvoices,
      purchasedProducts: Array.from(prodAgg.values()).sort((a, b) => b.totalLkr - a.totalLkr),
      timeline,
    };
  }, [canViewFinance, canViewInvoices, canViewWalkIn, historyCustomer, invoices, orders, payments, walkInSales]);

  const handleDownloadCustomerInvoicePdf = async (inv: InvoiceRecord) => {
    setDownloadingInvoiceId(inv.id);
    setError(null);
    try {
      await downloadInvoicePdf(inv, pdfContext);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to generate invoice PDF.'));
    } finally {
      setDownloadingInvoiceId(null);
    }
  };

  const openModal = (cust?: EnrichedCustomerRow) => {
    setEditingId(cust?.id);
    setName(cust?.name || '');
    setPhone(cust?.phone || '');
    setEmail(cust?.email || '');
    setAddressLine(cust?.addressLine || '');
    setDistrict(cust?.district || 'Matara');
    setCity(cust?.city || 'Matara');
    setTier(cust?.loyaltyTier || 'standard');
    setClassification(cust?.customerClassification || 'retail');
    setNotes(cust?.notes || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    if (liveDuplicateCustomer) {
      setError(
        `A customer with mobile "${liveDuplicateCustomer.phone}" already exists (${liveDuplicateCustomer.name}). Edit that record instead.`
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await saveWalkInCustomer(
        {
          id: editingId,
          name,
          phone,
          email,
          addressLine,
          district: district.trim() || 'Matara',
          city: city.trim() || 'Matara',
          loyaltyTier: tier,
          customerClassification: classification,
          notes,
          customerSource: editingId ? undefined : 'walk_in',
        },
        customers,
        actor
      );
      setNotice(`Saved customer profile for "${name}".`);
      setModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save customer record.'));
    } finally {
      setSaving(false);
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

      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by customer name, mobile, email..."
              className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-72"
            />
          </div>
          <span className="text-[11px] font-bold text-[#4a554a]">
            {mergedCustomers.length} unique customer(s)
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {canViewWalkIn && (
            <Link
              href={`${basePath}/walk-in-sales`}
              className="h-9 px-3.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Walk-in POS</span>
            </Link>
          )}
          {canExport && (
            <button
              type="button"
              onClick={() =>
                exportToSafeCsv(
                  `hioppa-customers-${new Date().toISOString().slice(0, 10)}.csv`,
                  canViewWalkIn
                    ? [
                        'Name',
                        'Mobile',
                        'Email',
                        'City',
                        'District',
                        'Classification',
                        'Orders',
                        'Spent (LKR)',
                        'Outstanding (LKR)',
                        'Tier',
                      ]
                    : [
                        'Name',
                        'Mobile',
                        'Email',
                        'City',
                        'District',
                        'Classification',
                        'Orders',
                        'Spent (LKR)',
                        'Tier',
                      ],
                  mergedCustomers.map((c) =>
                    canViewWalkIn
                      ? [
                          c.name,
                          c.phone,
                          c.email || '',
                          c.city || '',
                          c.district || '',
                          (c.customerClassification || 'retail').toUpperCase(),
                          c.computedOrdersCount,
                          c.computedTotalSpent,
                          c.computedOutstanding,
                          c.loyaltyTier,
                        ]
                      : [
                          c.name,
                          c.phone,
                          c.email || '',
                          c.city || '',
                          c.district || '',
                          (c.customerClassification || 'retail').toUpperCase(),
                          c.computedOrdersCount,
                          c.computedTotalSpent,
                          c.loyaltyTier,
                        ]
                  )
                )
              }
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Export CSV</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => openModal()}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Customer</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {mergedCustomers.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Users className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No customer records found</p>
            <p className="text-xs text-[#4a554a]">
              Add a customer manually or record an order to populate the directory.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Mobile Number</th>
                  <th className="py-3 px-4 font-extrabold">Location</th>
                  <th className="py-3 px-4 font-extrabold">Purchases</th>
                  <th className="py-3 px-4 font-extrabold">Total Spent</th>
                  {canViewWalkIn && <th className="py-3 px-4 font-extrabold">Balance Due</th>}
                  <th className="py-3 px-4 font-extrabold">Loyalty</th>
                  <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {mergedCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryCustomer(c);
                          setHistoryTab('transactions');
                        }}
                        className="text-left group"
                      >
                        <div className="font-bold text-[#171c18] group-hover:text-[#1b5e20] group-hover:underline flex items-center gap-1.5 flex-wrap">
                          <span>{c.name}</span>
                          {c.customerClassification === 'wholesale' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#1b5e20] text-white text-[9px] font-extrabold uppercase tracking-wider">
                              Wholesale
                            </span>
                          )}
                        </div>
                        {c.email && (
                          <div className="text-[11px] text-[#717a6d]">{c.email}</div>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold">{c.phone}</td>
                    <td className="py-3 px-4 text-[#4a554a]">
                      {c.city || 'Matara'}, {c.district || 'Matara'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-[#171c18] tabular-nums">
                        {c.computedOrdersCount}
                      </span>
                      {canViewWalkIn && c.computedWalkInCount > 0 && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold">
                          {c.computedWalkInCount} POS
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {c.computedTotalSpent.toLocaleString()}
                    </td>
                    {canViewWalkIn && (
                      <td className="py-3 px-4 tabular-nums">
                        {c.computedOutstanding > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-[#ffdad6]/70 text-[#93000a] font-extrabold text-[11px]">
                            {currency} {c.computedOutstanding.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#717a6d] font-semibold">Settled</span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                        {c.loyaltyTier}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryCustomer(c);
                          setHistoryTab('transactions');
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/60 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <History className="w-3 h-3" />
                        <span>History</span>
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="px-2.5 py-1 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20]"
                        >
                          Edit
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

      {/* Add / Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setModalOpen(false)} />
          <form
            onSubmit={handleSave}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingId ? 'Edit Customer Profile' : 'Register New Customer'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {liveDuplicateCustomer && (
              <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-[#93000a] text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  Duplicate mobile detected: <strong>{liveDuplicateCustomer.name}</strong> ({liveDuplicateCustomer.phone}). Mobile numbers must remain unique.
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Customer Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Mobile Number *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0771234567"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email Address (Optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Address (Optional)</label>
                <input
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="Street address or landmark"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">City (Optional)</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Matara"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">District (Optional)</label>
                <input
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Matara"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Customer Classification</label>
                <select
                  value={classification}
                  onChange={(e) => setClassification(e.target.value as CustomerClassification)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="retail">Retail Customer</option>
                  <option value="wholesale">Wholesale Account</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Loyalty Tier</label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as CustomerRecord['loyaltyTier'])}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="standard">Standard</option>
                  <option value="silver">Silver Member</option>
                  <option value="vip">VIP Priority</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Customer Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferences, bulk buyer notes, or delivery instructions..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || Boolean(liveDuplicateCustomer)}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider"
              >
                {saving ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Purchase History Modal */}
      {historyCustomer && historyData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setHistoryCustomer(null)}
          />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-[#171c18]">
                    {historyCustomer.name}
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                    {historyCustomer.loyaltyTier}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                      historyCustomer.customerClassification === 'wholesale'
                        ? 'bg-[#1b5e20] text-white'
                        : 'bg-white border border-[#e6ebe6] text-[#4a554a]'
                    }`}
                  >
                    {historyCustomer.customerClassification === 'wholesale' ? 'Wholesale Account' : 'Retail Customer'}
                  </span>
                  {historyCustomer.customerSource && (
                    <span className="px-2 py-0.5 rounded bg-white border border-[#e6ebe6] text-[#4a554a] text-[10px] font-bold uppercase">
                      {historyCustomer.customerSource.replace('_', ' ')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4a554a]">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#171c18]">
                    <Phone className="w-3.5 h-3.5 text-[#388e3c]" />
                    {historyCustomer.phone}
                  </span>
                  {historyCustomer.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-[#388e3c]" />
                      {historyCustomer.email}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#388e3c]" />
                    {historyCustomer.addressLine
                      ? `${historyCustomer.addressLine}, `
                      : ''}
                    {historyCustomer.city || 'Matara'}, {historyCustomer.district || 'Matara'}
                  </span>
                </div>
                {historyCustomer.notes && (
                  <p className="text-[11px] text-[#4a554a] bg-white px-2.5 py-1.5 rounded-lg border border-[#e6ebe6]">
                    <strong>Notes:</strong> {historyCustomer.notes}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="p-2 rounded-lg hover:bg-white border border-transparent hover:border-[#e6ebe6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary KPIs */}
            <div className="p-5 border-b border-[#e6ebe6] grid grid-cols-2 md:grid-cols-4 gap-3 bg-white">
              <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <span className="text-[10px] font-bold uppercase text-[#4a554a] block">
                  Total Purchases
                </span>
                <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
                  {historyCustomer.computedOrdersCount}
                </div>
                <span className="text-[10px] text-[#717a6d]">
                  {canViewWalkIn
                    ? `${historyCustomer.computedOnlineCount} Online · ${historyCustomer.computedWalkInCount} Walk-in`
                    : `${historyCustomer.computedOnlineCount} Online orders`}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <span className="text-[10px] font-bold uppercase text-[#4a554a] block">
                  Total Amount Spent
                </span>
                <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
                  {currency} {historyCustomer.computedTotalSpent.toLocaleString()}
                </div>
                <span className="text-[10px] text-[#717a6d]">Verified order value</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <span className="text-[10px] font-bold uppercase text-[#4a554a] block">
                  Last Purchase Date
                </span>
                <div className="text-sm font-extrabold text-[#171c18] mt-1 tabular-nums">
                  {historyCustomer.computedLastPurchase
                    ? historyCustomer.computedLastPurchase.slice(0, 10)
                    : 'No purchases yet'}
                </div>
                <span className="text-[10px] text-[#717a6d]">Latest activity</span>
              </div>
              <div
                className={`p-3 rounded-xl border ${
                  canViewWalkIn && historyCustomer.computedOutstanding > 0
                    ? 'bg-[#ffdad6]/40 border-[#ba1a1a]/30'
                    : 'bg-[#e8f5e9]/60 border-[#a5d6a7]'
                }`}
              >
                <span className="text-[10px] font-bold uppercase text-[#4a554a] block">
                  {canViewWalkIn ? 'Outstanding Balance' : 'Account Standing'}
                </span>
                <div
                  className={`text-lg font-extrabold tabular-nums ${
                    canViewWalkIn && historyCustomer.computedOutstanding > 0
                      ? 'text-[#93000a]'
                      : 'text-[#1b5e20]'
                  }`}
                >
                  {canViewWalkIn
                    ? `${currency} ${historyCustomer.computedOutstanding.toLocaleString()}`
                    : historyCustomer.loyaltyTier.toUpperCase()}
                </div>
                {canViewWalkIn && historyCustomer.computedOutstanding > 0 ? (
                  <Link
                    href={`${basePath}/walk-in-history`}
                    className="text-[10px] font-extrabold text-[#1b5e20] hover:underline"
                  >
                    Settle in Walk-in History &rarr;
                  </Link>
                ) : (
                  <span className="text-[10px] text-[#388e3c]">
                    {canViewWalkIn ? 'All balances settled' : 'CRM verified'}
                  </span>
                )}
              </div>
            </div>

            {/* History Tabs */}
            <div className="px-5 pt-3 border-b border-[#e6ebe6] flex flex-wrap items-center gap-2 bg-white">
              <button
                type="button"
                onClick={() => setHistoryTab('transactions')}
                className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 ${
                  historyTab === 'transactions'
                    ? 'border-[#1b5e20] text-[#1b5e20]'
                    : 'border-transparent text-[#4a554a]'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Transactions ({historyData.timeline.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('products')}
                className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 ${
                  historyTab === 'products'
                    ? 'border-[#1b5e20] text-[#1b5e20]'
                    : 'border-transparent text-[#4a554a]'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Purchased Products ({historyData.purchasedProducts.length})</span>
              </button>
              {(canViewWalkIn || canViewFinance) && (
                <button
                  type="button"
                  onClick={() => setHistoryTab('payments')}
                  className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 ${
                    historyTab === 'payments'
                      ? 'border-[#1b5e20] text-[#1b5e20]'
                      : 'border-transparent text-[#4a554a]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Payment History ({historyData.custPayments.length})</span>
                </button>
              )}
              {canViewInvoices && (
                <button
                  type="button"
                  onClick={() => setHistoryTab('invoices')}
                  className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 ${
                    historyTab === 'invoices'
                      ? 'border-[#1b5e20] text-[#1b5e20]'
                      : 'border-transparent text-[#4a554a]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Invoices ({historyData.custInvoices.length})</span>
                </button>
              )}
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto flex-1">
              {historyTab === 'transactions' && (
                historyData.timeline.length === 0 ? (
                  <p className="text-xs text-[#4a554a] py-8 text-center">
                    No previous transactions recorded for this customer yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {historyData.timeline.map((tx) => (
                      <div
                        key={tx.id}
                        className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-[#1b5e20]">
                              {tx.id}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                tx.kind === 'walk_in'
                                  ? 'bg-[#1b5e20] text-white'
                                  : 'bg-white border border-[#e6ebe6] text-[#171c18]'
                              }`}
                            >
                              {tx.channelLabel}
                            </span>
                            <span className="text-[11px] text-[#717a6d]">
                              {tx.date.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-[#171c18] font-medium truncate">
                            {tx.itemsSummary || 'Order items recorded'}
                          </p>
                          <p className="text-[11px] text-[#4a554a] uppercase font-semibold">
                            {tx.paymentLabel} &middot; Status: {tx.status.replace(/_/g, ' ')}
                          </p>
                        </div>

                        <div className="flex sm:flex-col items-end justify-between gap-1 shrink-0">
                          <div className="font-extrabold text-sm text-[#171c18] tabular-nums">
                            {currency} {tx.totalLkr.toLocaleString()}
                          </div>
                          {tx.balanceLkr > 0 && (
                            <span className="text-[10px] font-extrabold text-[#93000a]">
                              Due: {currency} {tx.balanceLkr.toLocaleString()}
                            </span>
                          )}
                          {tx.walkInSale && (
                            <button
                              type="button"
                              onClick={() => setReceiptSale(tx.walkInSale)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#a5d6a7] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#e8f5e9]"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Receipt</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {historyTab === 'products' && (
                historyData.purchasedProducts.length === 0 ? (
                  <p className="text-xs text-[#4a554a] py-8 text-center">
                    No purchased items recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3 font-extrabold">Product</th>
                          <th className="py-2.5 px-3 font-extrabold">Total Units</th>
                          <th className="py-2.5 px-3 font-extrabold text-right">Total Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e6ebe6]">
                        {historyData.purchasedProducts.map((p) => (
                          <tr key={p.productId}>
                            <td className="py-2.5 px-3 font-bold text-[#171c18]">{p.name}</td>
                            <td className="py-2.5 px-3 font-bold tabular-nums">{p.qty}</td>
                            <td className="py-2.5 px-3 text-right font-extrabold text-[#1b5e20] tabular-nums">
                              {currency} {p.totalLkr.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {(canViewWalkIn || canViewFinance) && historyTab === 'payments' && (
                historyData.custPayments.length === 0 ? (
                  <p className="text-xs text-[#4a554a] py-8 text-center">
                    No payment ledger entries recorded for this customer yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3 font-extrabold">Date</th>
                          <th className="py-2.5 px-3 font-extrabold">Reference</th>
                          <th className="py-2.5 px-3 font-extrabold">Sale / Order</th>
                          <th className="py-2.5 px-3 font-extrabold">Method</th>
                          <th className="py-2.5 px-3 font-extrabold">Status</th>
                          <th className="py-2.5 px-3 font-extrabold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e6ebe6]">
                        {historyData.custPayments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3 text-[#4a554a]">
                              {(p.createdAt || '').slice(0, 10)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#1b5e20]">
                              {p.referenceNumber}
                            </td>
                            <td className="py-2.5 px-3 font-mono">{p.orderId}</td>
                            <td className="py-2.5 px-3 uppercase text-[10px] font-bold">
                              {p.method.replace('_', ' ')}
                            </td>
                            <td className="py-2.5 px-3 uppercase text-[10px] font-bold">
                              {p.status}
                            </td>
                            <td className="py-2.5 px-3 text-right font-extrabold text-[#1b5e20] tabular-nums">
                              {currency} {p.amountLkr.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
              {canViewInvoices && historyTab === 'invoices' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f5f7f5] border border-[#e6ebe6] rounded-xl p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#717a6d] block">
                          Active Invoices
                        </span>
                        <span className="font-extrabold text-[#171c18] tabular-nums">
                          {historyData.custInvoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled').length}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#717a6d] block">
                          Total Billed
                        </span>
                        <span className="font-extrabold text-[#171c18] tabular-nums">
                          {currency}{' '}
                          {historyData.custInvoices
                            .filter((i) => i.status !== 'draft' && i.status !== 'cancelled')
                            .reduce((s, i) => s + Number(i.grandTotalLkr || 0), 0)
                            .toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#717a6d] block">
                          Collected
                        </span>
                        <span className="font-extrabold text-[#1b5e20] tabular-nums">
                          {currency}{' '}
                          {historyData.custInvoices
                            .filter((i) => i.status !== 'draft' && i.status !== 'cancelled')
                            .reduce((s, i) => s + getInvoiceAmountPaid(i), 0)
                            .toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#717a6d] block">
                          Invoice Balance Due
                        </span>
                        <span className="font-extrabold text-[#93000a] tabular-nums">
                          {currency}{' '}
                          {historyData.custInvoices
                            .filter((i) => i.status !== 'draft' && i.status !== 'cancelled')
                            .reduce((s, i) => s + getInvoiceOutstandingBalance(i), 0)
                            .toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                    {canCreateInvoices && (
                      <Link
                        href={`${basePath}/invoices?customerId=${encodeURIComponent(historyCustomer.id)}`}
                        className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Create Invoice</span>
                      </Link>
                    )}
                  </div>

                  {historyData.custInvoices.length === 0 ? (
                    <div className="py-10 text-center space-y-2 text-xs">
                      <FileText className="w-7 h-7 text-[#81c784] mx-auto" />
                      <p className="font-bold text-[#171c18]">
                        No invoices found for this customer
                      </p>
                      <p className="text-[#4a554a]">
                        Create an official invoice in the Invoices module to see customer billing history here.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                          <tr>
                            <th className="py-2.5 px-3 font-extrabold">Invoice #</th>
                            <th className="py-2.5 px-3 font-extrabold">Issue / Due</th>
                            <th className="py-2.5 px-3 font-extrabold">Status</th>
                            <th className="py-2.5 px-3 font-extrabold text-right">Total</th>
                            <th className="py-2.5 px-3 font-extrabold text-right">Paid</th>
                            <th className="py-2.5 px-3 font-extrabold text-right">Balance</th>
                            <th className="py-2.5 px-3 font-extrabold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e6ebe6]">
                          {historyData.custInvoices.map((inv) => {
                            const invPaid = getInvoiceAmountPaid(inv);
                            const invBalance = getInvoiceOutstandingBalance(inv);
                            const invCurrency = inv.currency || currency;
                            return (
                              <tr key={inv.id} className="hover:bg-[#f5f7f5]/60">
                                <td className="py-2.5 px-3 font-mono font-extrabold text-[#1b5e20]">
                                  {inv.invoiceNumber}
                                </td>
                                <td className="py-2.5 px-3 text-[#4a554a] tabular-nums">
                                  <div>{inv.issueDate}</div>
                                  <div className="text-[10px] text-[#717a6d]">
                                    Due: {inv.dueDate}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <InvoiceStatusBadge invoice={inv} />
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-[#171c18] tabular-nums">
                                  {invCurrency} {inv.grandTotalLkr.toLocaleString('en-LK', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-[#1b5e20] tabular-nums">
                                  {invCurrency} {invPaid.toLocaleString('en-LK', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-extrabold tabular-nums ${
                                    invBalance > 0 && inv.status !== 'cancelled'
                                      ? 'text-[#93000a]'
                                      : 'text-[#1b5e20]'
                                  }`}
                                >
                                  {invCurrency} {invBalance.toLocaleString('en-LK', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewInvoiceId(inv.id)}
                                    className="px-2 py-1 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[#171c18] text-[11px] font-bold inline-flex items-center gap-1"
                                  >
                                    <Eye className="w-3 h-3 text-[#1b5e20]" />
                                    <span>Preview</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={downloadingInvoiceId === inv.id}
                                    onClick={() => void handleDownloadCustomerInvoicePdf(inv)}
                                    className="px-2 py-1 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                                  >
                                    {downloadingInvoiceId === inv.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <FileDown className="w-3 h-3" />
                                    )}
                                    <span>PDF</span>
                                  </button>
                                  {inv.status !== 'draft' && (
                                    <button
                                      type="button"
                                      onClick={() => setPaymentHistoryInvoiceId(inv.id)}
                                      className="px-2 py-1 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <CreditCard className="w-3 h-3" />
                                      <span>Payments</span>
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
              )}
            </div>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal for Walk-in Sales inside Customer History */}
      {receiptSale && (
        <WalkInReceiptModal
          sale={receiptSale}
          onClose={() => setReceiptSale(null)}
        />
      )}

      {/* Invoice Preview & Payment Modals inside Customer History */}
      {activePreviewInvoice && (
        <InvoicePreviewModal
          invoice={activePreviewInvoice}
          businessSettings={businessSettings}
          onClose={() => setPreviewInvoiceId(null)}
          onRecordPayment={
            canRecordInvoicePayment &&
            activePreviewInvoice.status !== 'draft' &&
            activePreviewInvoice.status !== 'cancelled' &&
            getInvoiceOutstandingBalance(activePreviewInvoice) > 0
              ? () => {
                  setPreviewInvoiceId(null);
                  setRecordPaymentInvoiceId(activePreviewInvoice.id);
                }
              : undefined
          }
          onOpenPaymentHistory={
            activePreviewInvoice.status !== 'draft'
              ? () => {
                  setPreviewInvoiceId(null);
                  setPaymentHistoryInvoiceId(activePreviewInvoice.id);
                }
              : undefined
          }
        />
      )}

      {activePaymentHistoryInvoice && (
        <InvoicePaymentHistoryModal
          invoice={activePaymentHistoryInvoice}
          businessSettings={businessSettings}
          canApprove={canApproveInvoice}
          canRecordPayment={canRecordInvoicePayment}
          onOpenRecordPayment={() => {
            setPaymentHistoryInvoiceId(null);
            setRecordPaymentInvoiceId(activePaymentHistoryInvoice.id);
          }}
          onChanged={(msg) => setNotice(msg)}
          onClose={() => setPaymentHistoryInvoiceId(null)}
        />
      )}

      {activeRecordPaymentInvoice && (
        <RecordInvoicePaymentModal
          invoice={activeRecordPaymentInvoice}
          onClose={() => setRecordPaymentInvoiceId(null)}
          onSuccess={(_payment, summaryMessage) => {
            setRecordPaymentInvoiceId(null);
            setNotice(summaryMessage);
          }}
        />
      )}
    </div>
  );
}
