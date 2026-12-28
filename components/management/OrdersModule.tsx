'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Plus,
  Printer,
  Route,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DateFilterPreset,
  DateRangeValue,
  formatIsoDate,
  isDateInRange,
  resolveDateBounds,
} from '@/lib/analytics-utils';
import {
  createManualOrder,
  deleteOrderRecord,
  exportToSafeCsv,
  ManagementActor,
  updateOrderStatusAndNotes,
} from '@/lib/management-service';
import {
  formatPricingTypeLabel,
  getEffectiveProductPricingForVariant,
  isSpecialPriceCurrentlyValid,
  isSpecialQuotationCurrentlyValid,
  resolveAuthorizedProductUnitPrice,
} from '@/lib/pricing-utils';
import {
  PackagingIntegrationBundle,
  PackagingRequirementsCard,
} from '@/components/management/packaging/PackagingRequirementsCard';
import { mapOrderSourceToConsumptionSourceType } from '@/lib/packaging-phase3-validation';
import { toSafeUserMessage } from '@/lib/security';
import {
  getEffectiveVariantsForStorefront,
  getProductListingPriceSummary,
  getVariantDisplayLabel,
  hasVariationsEnabled,
  resolveProductVariant,
} from '@/lib/variations';
import { COURIER_STATUS_META, validateSafeHttpUrl } from '@/lib/courier-engine';
import {
  AuditLogRecord,
  CourierShipment,
  CustomerClassification,
  CustomerRecord,
  InvoiceRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PricingRequestMode,
  ProductPricingConfig,
  SpecialQuotationPrice,
} from '@/lib/types';

const STATUS_OPTIONS: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'ready_for_dispatch',
  'shipped',
  'delivered',
  'cancelled',
];

const PAYMENT_STATUS_OPTIONS: PaymentStatus[] = [
  'pending',
  'cash_on_delivery',
  'awaiting_transfer',
];

const DATE_PRESETS: { key: DateFilterPreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7_days', label: 'Last 7 Days' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'custom', label: 'Custom Range' },
];

export function OrdersModule({
  orders,
  customers = [],
  auditLogs = [],
  productPricingConfigs = [],
  specialQuotations = [],
  invoices = [],
  packagingBundle,
  courierShipments = [],
  canViewCourier = false,
  canCreateCourier = false,
}: {
  orders: OrderRecord[];
  customers?: CustomerRecord[];
  auditLogs?: AuditLogRecord[];
  productPricingConfigs?: ProductPricingConfig[];
  specialQuotations?: SpecialQuotationPrice[];
  invoices?: InvoiceRecord[];
  packagingBundle?: PackagingIntegrationBundle;
  courierShipments?: CourierShipment[];
  canViewCourier?: boolean;
  canCreateCourier?: boolean;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const basePath = role === 'owner' ? '/owner' : '/director';
  const canUseTieredPricing = role === 'owner' || hasPermission('pricing', 'view');
  const canViewInvoices = role === 'owner' || hasPermission('invoices', 'view');
  const canCreateInvoices = role === 'owner' || (canViewInvoices && hasPermission('invoices', 'create'));

  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>(() => {
    if (typeof window === 'undefined') return 'all';
    const param = new URLSearchParams(window.location.search).get('status');
    return param && STATUS_OPTIONS.includes(param as OrderStatus)
      ? (param as OrderStatus)
      : 'all';
  });
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => {
    const today = formatIsoDate(new Date());
    return { preset: 'all', startDate: today, endDate: today };
  });
  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('search') || '';
  });
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [editStatus, setEditStatus] = useState<OrderStatus>('pending');
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('pending');
  const [editShippingFee, setEditShippingFee] = useState<number>(0);
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newCustomerClassification, setNewCustomerClassification] =
    useState<CustomerClassification>('retail');
  const [classificationTouched, setClassificationTouched] = useState(false);
  const [newDistrict, setNewDistrict] = useState('Colombo');
  const [newCity, setNewCity] = useState('Colombo');
  const [newAddress, setNewAddress] = useState('');
  const [newPaymentMethod, setNewPaymentMethod] = useState<PaymentMethod>('cod');
  const [newSource, setNewSource] = useState<'manual' | 'whatsapp'>('whatsapp');
  const [newNotes, setNewNotes] = useState('');
  const [newDiscount, setNewDiscount] = useState(0);
  const [draftLines, setDraftLines] = useState<
    {
      productId: string;
      variantId?: string;
      variantLabel?: string;
      sku?: string;
      quantity: number;
      pricingType: PricingRequestMode;
      specialQuotationId?: string;
      customNegotiatedUnitPriceLkr?: number;
    }[]
  >([]);
  const [creating, setCreating] = useState(false);

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OrderRecord | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pricingConfigMap = useMemo(() => {
    const map = new Map<string, ProductPricingConfig>();
    for (const cfg of productPricingConfigs) {
      map.set(cfg.productId || cfg.id, cfg);
    }
    return map;
  }, [productPricingConfigs]);

  const activeInvoiceByOrderId = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    for (const inv of invoices) {
      if (inv.linkedOrderId && inv.status !== 'cancelled') {
        map.set(inv.linkedOrderId, inv);
      }
    }
    return map;
  }, [invoices]);

  const shipmentsByOrderId = useMemo(() => {
    const map = new Map<string, CourierShipment[]>();
    for (const s of courierShipments) {
      const list = map.get(s.orderId) || [];
      list.push(s);
      map.set(s.orderId, list);
      if (s.orderReference && s.orderReference !== s.orderId) {
        const refList = map.get(s.orderReference) || [];
        refList.push(s);
        map.set(s.orderReference, refList);
      }
    }
    return map;
  }, [courierShipments]);

  const isOwner = role === 'owner';
  const canCreate = hasPermission('orders', 'create');
  const canEdit = hasPermission('orders', 'edit');
  const canApprovePayment = role === 'owner' || hasPermission('orders', 'approve');
  const canExport = hasPermission('orders', 'export');

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  const confirmDeleteFakeOrder = async () => {
    if (!actor || !isOwner || !deleteTarget || deletingOrder) return;
    setDeletingOrder(true);
    setError(null);
    try {
      await deleteOrderRecord(deleteTarget, actor);
      setNotice(`Permanently deleted order ${deleteTarget.orderId} (${deleteTarget.customerName}).`);
      if (selectedOrder?.orderId === deleteTarget.orderId) {
        setSelectedOrder(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete order record.'));
    } finally {
      setDeletingOrder(false);
    }
  };

  const dateBounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.orderStatus !== statusFilter) return false;
      if (!isDateInRange(o.createdAt, dateBounds)) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.district.toLowerCase().includes(q) ||
        (o.items || []).some(
          (it) =>
            (it.productName || '').toLowerCase().includes(q) ||
            (it.variantLabel || '').toLowerCase().includes(q) ||
            (it.variantId || '').toLowerCase().includes(q) ||
            (it.sku || '').toLowerCase().includes(q)
        )
      );
    });
  }, [dateBounds, orders, searchQuery, statusFilter]);

  const selectedOrderTimeline = useMemo(() => {
    if (!selectedOrder) return [];
    return auditLogs
      .filter((a) => a.entityType === 'orders' && a.entityId === selectedOrder.orderId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [auditLogs, selectedOrder]);

  const openOrderModal = (order: OrderRecord) => {
    setSelectedOrder(order);
    setEditStatus(order.orderStatus);
    setEditPaymentStatus(order.paymentStatus);
    setEditShippingFee(Math.max(0, Math.round(order.shippingFee || 0)));
    setEditNotes(order.internalNotes || '');
    setError(null);
  };

  const commitOrderUpdate = async () => {
    if (!selectedOrder || !actor || !canEdit || savingEdit) return;
    setSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      await updateOrderStatusAndNotes(
        {
          order: selectedOrder,
          orderStatus: editStatus,
          paymentStatus: canApprovePayment ? editPaymentStatus : selectedOrder.paymentStatus,
          shippingFee: editShippingFee,
          internalNotes: editNotes,
        },
        actor
      );
      setNotice(`Updated order ${selectedOrder.orderId} (${editStatus.replace(/_/g, ' ')}).`);
      setConfirmCancelOpen(false);
      setSelectedOrder(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update order.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveOrderUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !actor || !canEdit || savingEdit) return;
    if (editStatus === 'cancelled' && selectedOrder.orderStatus !== 'cancelled') {
      setConfirmCancelOpen(true);
      return;
    }
    await commitOrderUpdate();
  };

  const matchedCustomerProfile = useMemo(() => {
    const cleanPhoneDigits = newCustomerPhone.replace(/\D/g, '').slice(-9);
    const cleanEmail = newCustomerEmail.trim().toLowerCase();
    if (!cleanPhoneDigits && !cleanEmail) return null;
    return (
      customers.find((c) => {
        const cDigits = (c.phone || '').replace(/\D/g, '').slice(-9);
        const phoneMatch = cleanPhoneDigits.length >= 7 && cDigits && cDigits === cleanPhoneDigits;
        const emailMatch = cleanEmail && c.email && c.email.toLowerCase() === cleanEmail;
        return phoneMatch || emailMatch;
      }) || null
    );
  }, [customers, newCustomerEmail, newCustomerPhone]);

  const effectiveManualClassification: CustomerClassification = classificationTouched
    ? newCustomerClassification
    : matchedCustomerProfile?.customerClassification || newCustomerClassification;

  const buildDefaultLineForProduct = (prod: (typeof products)[number]) => {
    const activeVars = hasVariationsEnabled(prod) ? getEffectiveVariantsForStorefront(prod) : [];
    const defaultVar = activeVars.find((v) => v.stockQuantity > 0) || activeVars[0];
    return {
      productId: prod.id,
      variantId: defaultVar?.id,
      variantLabel: defaultVar ? getVariantDisplayLabel(defaultVar) : undefined,
      sku: defaultVar?.sku || prod.sku,
      quantity: 1,
      pricingType: 'retail' as PricingRequestMode,
    };
  };

  const handleAddDraftLine = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    setDraftLines((prev) => [...prev, buildDefaultLineForProduct(firstProd)]);
  };

  const draftPreview = useMemo(() => {
    return draftLines.map((line) => {
      const prod = products.find((p) => p.id === line.productId);
      if (!prod) return { ok: false as const, error: 'Product not found.' };
      const pType: PricingRequestMode = canUseTieredPricing ? line.pricingType || 'retail' : 'retail';
      return resolveAuthorizedProductUnitPrice({
        product: prod,
        productPricing: pricingConfigMap.get(prod.id) || null,
        specialQuotations,
        requestedPricingType: pType,
        quantity: line.quantity,
        variantId: line.variantId,
        variantLabel: line.variantLabel,
        sku: line.sku,
        specialQuotationId: line.specialQuotationId,
        customNegotiatedUnitPriceLkr: line.customNegotiatedUnitPriceLkr,
        customerId: matchedCustomerProfile?.id,
        customerEmail: newCustomerEmail,
        customerPhone: newCustomerPhone,
        customerClassification: effectiveManualClassification,
        allowNonRetailPrices: canUseTieredPricing,
      });
    });
  }, [
    canUseTieredPricing,
    draftLines,
    effectiveManualClassification,
    matchedCustomerProfile?.id,
    newCustomerEmail,
    newCustomerPhone,
    pricingConfigMap,
    products,
    specialQuotations,
  ]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canCreate || creating || !user) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const firstInvalid = draftPreview.find((r) => !r.ok);
      if (firstInvalid && !firstInvalid.ok) {
        throw new Error(firstInvalid.error);
      }

      const resolvedItems = draftLines
        .map((line) => {
          const prod = products.find((p) => p.id === line.productId);
          const pricingType: PricingRequestMode = canUseTieredPricing
            ? line.pricingType || 'retail'
            : 'retail';
          const matchedVariant =
            prod && hasVariationsEnabled(prod)
              ? resolveProductVariant(
                  prod,
                  { variantId: line.variantId, variantLabel: line.variantLabel, sku: line.sku },
                  { activeOnly: true }
                )
              : null;
          return prod
            ? {
                product: prod,
                variantId: matchedVariant?.id || line.variantId,
                variantLabel: matchedVariant ? getVariantDisplayLabel(matchedVariant) : line.variantLabel,
                sku: matchedVariant?.sku || line.sku || prod.sku,
                quantity: line.quantity,
                pricingType,
                specialQuotationId:
                  pricingType === 'special_quotation' ? line.specialQuotationId : undefined,
                customNegotiatedUnitPriceLkr:
                  pricingType === 'special_quotation' && !line.specialQuotationId
                    ? line.customNegotiatedUnitPriceLkr
                    : undefined,
              }
            : null;
        })
        .filter(
          (
            x
          ): x is {
            product: (typeof products)[number];
            variantId: string | undefined;
            variantLabel: string | undefined;
            sku: string;
            quantity: number;
            pricingType: PricingRequestMode;
            specialQuotationId: string | undefined;
            customNegotiatedUnitPriceLkr: number | undefined;
          } => Boolean(x)
        );

      // Server-side authoritative pricing check before persisting order
      const idToken = await user.getIdToken();
      const verifyRes = await fetch('/api/pricing/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          customerId: matchedCustomerProfile?.id,
          customerEmail: newCustomerEmail,
          customerPhone: newCustomerPhone,
          customerClassification: effectiveManualClassification,
          items: resolvedItems.map((it) => ({
            productId: it.product.id,
            variantId: it.variantId,
            variantLabel: it.variantLabel,
            sku: it.sku,
            quantity: it.quantity,
            pricingType: it.pricingType,
            specialQuotationId: it.specialQuotationId,
            customNegotiatedUnitPriceLkr: it.customNegotiatedUnitPriceLkr,
          })),
        }),
      });
      const verifyJson = (await verifyRes.json()) as { validated?: boolean; error?: string };
      if (!verifyRes.ok || !verifyJson.validated) {
        throw new Error(verifyJson.error || 'Server pricing validation rejected one or more line items.');
      }

      const created = await createManualOrder(
        {
          customerName: newCustomerName,
          customerPhone: newCustomerPhone,
          customerEmail: newCustomerEmail,
          customerClassification: effectiveManualClassification,
          district: newDistrict,
          city: newCity,
          addressLine: newAddress,
          paymentMethod: newPaymentMethod,
          source: newSource,
          deliveryNotes: newNotes,
          discountLkr: newDiscount,
          items: resolvedItems,
          autoDeductStock: true,
        },
        actor
      );

      setNotice(`Order ${created.orderId} created (Rs. ${created.total.toLocaleString()}).`);
      setCreateOpen(false);
      setNewCustomerName('');
      setNewCustomerPhone('');
      setNewCustomerEmail('');
      setNewCustomerClassification('retail');
      setClassificationTouched(false);
      setNewAddress('');
      setNewNotes('');
      setNewDiscount(0);
      setDraftLines([]);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to create manual order.'));
    } finally {
      setCreating(false);
    }
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    exportToSafeCsv(
      `hioppa-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Order ID',
        'Customer Name',
        'Phone',
        'District',
        'Total (LKR)',
        'Order Status',
        'Payment Method',
        'Payment Status',
        'Source',
        'Created At',
      ],
      filteredOrders.map((o) => [
        o.orderId,
        o.customerName,
        o.customerPhone,
        o.district,
        o.total,
        o.orderStatus,
        o.paymentMethod,
        o.paymentStatus,
        o.source || 'website',
        o.createdAt || '',
      ])
    );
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

      {/* Controls Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...STATUS_OPTIONS] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  statusFilter === st
                    ? 'bg-[#1b5e20] text-white'
                    : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9] hover:text-[#1b5e20]'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, customer, phone..."
                className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] focus:outline-none focus:border-[#1b5e20] focus:bg-white w-52"
              />
            </div>

            {canExport && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold text-[#171c18] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>Export CSV</span>
              </button>
            )}

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  if (draftLines.length === 0 && products[0]) {
                    setDraftLines([buildDefaultLineForProduct(products[0])]);
                  }
                  setCreateOpen(true);
                }}
                className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>New Order</span>
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#e6ebe6]">
          <Calendar className="w-3.5 h-3.5 text-[#1b5e20]" />
          <span className="text-[11px] font-bold uppercase text-[#4a554a]">Date Window:</span>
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
            <div className="flex items-center gap-1.5 ml-1 text-xs">
              <input
                type="date"
                value={dateRange.startDate}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, startDate: e.target.value }))
                }
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
              <span className="text-[#717a6d]">&rarr;</span>
              <input
                type="date"
                value={dateRange.endDate}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, endDate: e.target.value }))
                }
                className="h-7 px-2 rounded border border-[#e6ebe6] bg-[#f5f7f5] text-[11px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="py-16 text-center px-4 space-y-2">
            <ShoppingBag className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No orders match this filter</p>
            <p className="text-xs text-[#4a554a]">
              Website orders are saved here automatically; direct WhatsApp orders appear once entered via New Order.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Order ID</th>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">District / City</th>
                  <th className="py-3 px-4 font-extrabold">Items</th>
                  <th className="py-3 px-4 font-extrabold">Total</th>
                  <th className="py-3 px-4 font-extrabold">Payment</th>
                  <th className="py-3 px-4 font-extrabold">Status</th>
                  <th className="py-3 px-4 font-extrabold text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {filteredOrders.map((ord) => (
                  <tr key={ord.orderId} className="hover:bg-[#f5f7f5]/60 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">
                      <div>{ord.orderId}</div>
                      <div className="text-[10px] font-sans text-[#717a6d] uppercase">
                        {ord.source || 'website'} &bull; {(ord.createdAt || '').slice(0, 10)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#171c18]">{ord.customerName}</div>
                      <div className="text-[11px] text-[#4a554a]">{ord.customerPhone}</div>
                    </td>
                    <td className="py-3 px-4 text-[#4a554a]">
                      {ord.city}, {ord.district}
                    </td>
                    <td className="py-3 px-4 font-semibold tabular-nums">{ord.itemCount}</td>
                    <td className="py-3 px-4 font-extrabold text-[#171c18] tabular-nums">
                      {currency} {ord.total.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="uppercase text-[10px] font-bold text-[#171c18]">
                        {ord.paymentMethod.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[10px] text-[#4a554a]">
                        {ord.paymentStatus.replace(/_/g, ' ')}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                          ord.orderStatus === 'delivered'
                            ? 'bg-[#1b5e20] text-white'
                            : ord.orderStatus === 'cancelled'
                            ? 'bg-[#ffdad6]/70 text-[#93000a]'
                            : 'bg-[#e8f5e9] text-[#1b5e20]'
                        }`}
                      >
                        {ord.orderStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(() => {
                          const linkedInv = activeInvoiceByOrderId.get(ord.id || ord.orderId);
                          if (linkedInv && canViewInvoices) {
                            return (
                              <Link
                                href={`${basePath}/invoices?tab=registry&invoiceId=${encodeURIComponent(linkedInv.id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] font-mono font-bold text-[11px] transition-colors"
                                title={`View linked invoice ${linkedInv.invoiceNumber}`}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>{linkedInv.invoiceNumber}</span>
                              </Link>
                            );
                          }
                          if (!linkedInv && canCreateInvoices && ord.orderStatus !== 'cancelled') {
                            return (
                              <Link
                                href={`${basePath}/invoices?orderId=${encodeURIComponent(ord.id || ord.orderId)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] text-[#4a554a] font-bold text-[11px] transition-colors"
                                title="Create invoice from this order"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Invoice</span>
                              </Link>
                            );
                          }
                          return null;
                        })()}
                        {(() => {
                          if (!canViewCourier) return null;
                          const linkedShips = shipmentsByOrderId.get(ord.id || ord.orderId) || [];
                          const latestShip = linkedShips[0];
                          if (latestShip) {
                            return (
                              <Link
                                href={`${basePath}/courier-tracking?shipmentId=${encodeURIComponent(latestShip.id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#90caf9] bg-[#e3f2fd] hover:bg-[#bbdefb] text-[#0d47a1] font-mono font-bold text-[11px] transition-colors"
                                title={`${latestShip.courierProviderName}${latestShip.trackingNumber ? ` · ${latestShip.trackingNumber}` : ''} (${COURIER_STATUS_META[latestShip.status].label})`}
                              >
                                <Route className="w-3.5 h-3.5" />
                                <span>{latestShip.trackingNumber || latestShip.shipmentNumber}</span>
                              </Link>
                            );
                          }
                          if (canCreateCourier && ord.orderStatus !== 'cancelled') {
                            return (
                              <Link
                                href={`${basePath}/courier-tracking?orderId=${encodeURIComponent(ord.id || ord.orderId)}&action=create`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] text-[#4a554a] font-bold text-[11px] transition-colors"
                                title="Prepare courier dispatch for this order"
                              >
                                <Route className="w-3.5 h-3.5" />
                                <span>Dispatch</span>
                              </Link>
                            );
                          }
                          return null;
                        })()}
                        <button
                          type="button"
                          onClick={() => openOrderModal(ord)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] font-bold text-[11px] transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ord)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#ffdad6] bg-[#fff5f4] hover:bg-[#ffdad6]/70 text-[#ba1a1a] font-bold text-[11px] transition-colors"
                            title="Delete fake or invalid order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspect / Update Order Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSelectedOrder(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#e6ebe6] pb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Order Summary &amp; Fulfillment
                </span>
                <h3 className="text-lg font-extrabold text-[#171c18] font-mono">
                  {selectedOrder.orderId}
                </h3>
                <p className="text-[11px] text-[#717a6d]">
                  Placed: {selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleString() : 'Recorded'} &bull; Source:{' '}
                  <span className="font-bold uppercase text-[#1b5e20]">
                    {selectedOrder.source || 'website'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const linkedInv = activeInvoiceByOrderId.get(selectedOrder.id || selectedOrder.orderId);
                  if (linkedInv && canViewInvoices) {
                    return (
                      <Link
                        href={`${basePath}/invoices?tab=registry&invoiceId=${encodeURIComponent(linkedInv.id)}`}
                        className="px-3 py-1.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-xs font-bold text-[#1b5e20] inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Invoice {linkedInv.invoiceNumber}</span>
                      </Link>
                    );
                  }
                  if (!linkedInv && canCreateInvoices && selectedOrder.orderStatus !== 'cancelled') {
                    return (
                      <Link
                        href={`${basePath}/invoices?orderId=${encodeURIComponent(selectedOrder.id || selectedOrder.orderId)}`}
                        className="px-3 py-1.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-xs font-bold text-[#1b5e20] inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Create Invoice</span>
                      </Link>
                    );
                  }
                  return null;
                })()}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedOrder)}
                    className="px-3 py-1.5 rounded-lg border border-[#ba1a1a]/30 bg-[#fff5f4] hover:bg-[#ffdad6]/70 text-xs font-bold text-[#ba1a1a] inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Order</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-[#1b5e20]" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs bg-[#f5f7f5] p-4 rounded-xl border border-[#e6ebe6]">
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Customer</div>
                <div className="font-bold text-[#171c18]">{selectedOrder.customerName}</div>
                <div className="text-[#4a554a]">{selectedOrder.customerPhone}</div>
                <div className="text-[#4a554a] truncate">{selectedOrder.customerEmail}</div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Payment</div>
                <div className="font-bold text-[#171c18] uppercase">
                  {selectedOrder.paymentMethod.replace(/_/g, ' ')}
                </div>
                <div className="text-[#4a554a] capitalize">
                  {selectedOrder.paymentStatus.replace(/_/g, ' ')}
                </div>
                {selectedOrder.couponCode && (
                  <div className="text-[#1b5e20] font-bold">Coupon: {selectedOrder.couponCode}</div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Delivery Address</div>
                <div className="font-semibold text-[#171c18]">{selectedOrder.addressLine}</div>
                <div className="text-[#4a554a]">
                  {selectedOrder.city}, {selectedOrder.district} {selectedOrder.postalCode}
                </div>
                {selectedOrder.deliveryNotes && (
                  <div className="text-[11px] text-[#388e3c]">Note: {selectedOrder.deliveryNotes}</div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                Line Items
              </div>
              <div className="border border-[#e6ebe6] rounded-xl divide-y divide-[#e6ebe6] text-xs">
                {(selectedOrder.items || []).map((it) => (
                  <div key={it.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#171c18] flex flex-wrap items-center gap-1.5">
                        <span>{it.productName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[9px] font-extrabold uppercase">
                          {formatPricingTypeLabel(it.pricingType)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4a554a]">
                        {it.variantLabel}
                        {it.sku ? ` (${it.sku})` : ''} &times; {it.quantity} @ {currency}{' '}
                        {it.unitPrice.toLocaleString()}
                        {it.pricingTierLabel ? ` • ${it.pricingTierLabel}` : ''}
                        {it.variantId ? (
                          <span className="block text-[10px] font-mono text-[#717a6d]">
                            Variant ID: {it.variantId}
                          </span>
                        ) : null}
                      </div>
                      {typeof it.discountAppliedLkr === 'number' && it.discountAppliedLkr > 0 && (
                        <div className="text-[10px] font-semibold text-[#388e3c]">
                          Saved {currency} {it.discountAppliedLkr.toLocaleString()} vs retail list price
                        </div>
                      )}
                    </div>
                    <div className="font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {it.lineTotal.toLocaleString()}
                    </div>
                  </div>
                ))}
                <div className="p-3 bg-[#f5f7f5] space-y-1 text-xs">
                  <div className="flex justify-between text-[#4a554a]">
                    <span>Subtotal</span>
                    <span>
                      {currency} {selectedOrder.subtotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4a554a]">
                    <span>Shipping (Weight-Based)</span>
                    <span className="font-semibold text-[#1b5e20]">
                      {selectedOrder.shippingFee > 0
                        ? `${currency} ${selectedOrder.shippingFee.toLocaleString()}`
                        : 'Pending weight assessment'}
                    </span>
                  </div>
                  {selectedOrder.discount > 0 && (
                    <div className="flex justify-between text-[#388e3c] font-semibold">
                      <span>Discount {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}</span>
                      <span>
                        -{currency} {selectedOrder.discount.toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-sm text-[#1b5e20] pt-1 border-t border-[#e6ebe6]">
                    <span>Grand Total</span>
                    <span>
                      {currency} {selectedOrder.total.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {canViewCourier && (() => {
              const linkedShips =
                shipmentsByOrderId.get(selectedOrder.id || selectedOrder.orderId) || [];
              return (
                <div className="p-4 rounded-xl border border-[#e6ebe6] bg-[#f5f7f5]/70 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[11px] text-[#171c18]">
                      <Route className="w-3.5 h-3.5 text-[#1b5e20]" />
                      <span>Courier &amp; Tracking</span>
                    </div>
                    {canCreateCourier && selectedOrder.orderStatus !== 'cancelled' && (
                      <Link
                        href={`${basePath}/courier-tracking?orderId=${encodeURIComponent(selectedOrder.id || selectedOrder.orderId)}&action=create`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{linkedShips.length > 0 ? 'Add Parcel Dispatch' : 'Create Dispatch'}</span>
                      </Link>
                    )}
                  </div>
                  {linkedShips.length === 0 ? (
                    <p className="text-[11px] text-[#717a6d]">
                      No courier dispatch has been prepared for this order yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {linkedShips.map((ship) => {
                        const safeUrl =
                          ship.trackingUrl && validateSafeHttpUrl(ship.trackingUrl).ok
                            ? ship.trackingUrl
                            : null;
                        return (
                          <div
                            key={ship.id}
                            className="p-2.5 rounded-lg bg-white border border-[#e6ebe6] flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-[#1b5e20]">
                                  {ship.shipmentNumber}
                                </span>
                                <span className="text-[10px] font-bold text-[#4a554a]">
                                  {ship.parcelLabel} &bull; {ship.courierProviderName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${COURIER_STATUS_META[ship.status].badgeClass}`}
                                >
                                  {COURIER_STATUS_META[ship.status].label}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-[#4a554a]">
                                Tracking: {ship.trackingNumber || 'Pending assignment'}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e6ebe6] hover:border-[#0d47a1] text-[#0d47a1] font-bold text-[11px]"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Track</span>
                                </a>
                              )}
                              <Link
                                href={`${basePath}/courier-tracking?shipmentId=${encodeURIComponent(ship.id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] font-bold text-[11px]"
                              >
                                <span>Open Shipment</span>
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {packagingBundle && packagingBundle.canView && (
              <PackagingRequirementsCard
                mode="confirmable"
                sourceType={mapOrderSourceToConsumptionSourceType(selectedOrder.source)}
                sourceId={selectedOrder.id || selectedOrder.orderId}
                sourceReference={selectedOrder.orderId}
                sourceStatus={selectedOrder.orderStatus}
                sourceItems={(selectedOrder.items || []).map((it) => ({
                  productId: it.productId,
                  productSku: it.sku,
                  productName: it.productName,
                  variantLabel: it.variantLabel,
                  quantity: it.quantity,
                }))}
                bundle={packagingBundle}
                currencySymbol={currency}
                onConsumed={(rec, already) => {
                  setNotice(
                    already
                      ? `Packaging was already confirmed for ${rec.sourceReference} (${rec.consumptionNumber}).`
                      : `Confirmed packaging consumption ${rec.consumptionNumber} for order ${rec.sourceReference}.`
                  );
                }}
              />
            )}

            {canEdit && (
              <form onSubmit={handleSaveOrderUpdate} className="space-y-4 pt-2 border-t border-[#e6ebe6]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#171c18] block mb-1">
                      Fulfillment Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st.replace(/_/g, ' ').toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#171c18] block mb-1">
                      Payment Status
                    </label>
                    <select
                      value={canApprovePayment ? editPaymentStatus : selectedOrder.paymentStatus}
                      disabled={!canApprovePayment}
                      onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {PAYMENT_STATUS_OPTIONS.map((ps) => (
                        <option key={ps} value={ps}>
                          {ps.replace(/_/g, ' ').toUpperCase()}
                        </option>
                      ))}
                    </select>
                    {!canApprovePayment && (
                      <p className="text-[10px] text-[#717a6d] mt-1">
                        Payment approval is restricted to Owner / orders.approve permission.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#171c18] block mb-1">
                    Assessed Weight-Based Delivery Fee ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={250000}
                    value={editShippingFee}
                    onChange={(e) => setEditShippingFee(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold tabular-nums"
                  />
                  <p className="text-[10px] text-[#717a6d] mt-1">
                    Leave at 0 while awaiting parcel weighing; enter weighed courier charge to recalculate Grand Total.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#171c18] block mb-1">
                    Internal Dispatch / Courier Notes
                  </label>
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Tracking ID, courier reference, or bank slip verification note..."
                    className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                  >
                    {savingEdit ? 'Saving...' : 'Save Order Update'}
                  </button>
                </div>
              </form>
            )}

            {/* Order History Timeline */}
            <div className="pt-3 border-t border-[#e6ebe6] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                <Clock className="w-3.5 h-3.5 text-[#1b5e20]" />
                <span>Order Audit History</span>
              </div>
              {selectedOrderTimeline.length === 0 ? (
                <p className="text-[11px] text-[#717a6d]">
                  Created {selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleString() : 'via Storefront'} &bull; No subsequent status modifications logged yet.
                </p>
              ) : (
                <div className="space-y-1.5 text-[11px]">
                  {selectedOrderTimeline.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="font-bold text-[#1b5e20]">{entry.actorEmail}: </span>
                        <span className="text-[#171c18]">{entry.summary}</span>
                      </div>
                      <span className="text-[10px] text-[#717a6d] shrink-0">
                        {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Manual / WhatsApp Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setCreateOpen(false)} />
          <form
            onSubmit={handleCreateOrder}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                Create Manual / WhatsApp Desk Order
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Customer Name *</label>
                <input
                  required
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone Number *</label>
                <input
                  required
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  placeholder="+94 77 ..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={newCustomerEmail}
                  onChange={(e) => setNewCustomerEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Order Source</label>
                <select
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value as 'manual' | 'whatsapp')}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="manual">Manual (Direct / Walk-In / Phone)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Customer Pricing Profile
                  {matchedCustomerProfile && !classificationTouched && (
                    <span className="ml-1.5 text-[10px] text-[#1b5e20] font-semibold">
                      (Matched CRM)
                    </span>
                  )}
                </label>
                <select
                  value={effectiveManualClassification}
                  onChange={(e) => {
                    setClassificationTouched(true);
                    setNewCustomerClassification(e.target.value as CustomerClassification);
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="retail">Retail Customer</option>
                  <option value="wholesale">Wholesale Account</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">District</label>
                <input
                  required
                  value={newDistrict}
                  onChange={(e) => setNewDistrict(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">City</label>
                <input
                  required
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Delivery Address *</label>
                <input
                  required
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Payment Method</label>
                <select
                  value={newPaymentMethod}
                  onChange={(e) => setNewPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="cod">Cash on Delivery</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Manual Discount (LKR)</label>
                <input
                  type="number"
                  min={0}
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#e6ebe6]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                  Order Items
                </span>
                <button
                  type="button"
                  onClick={handleAddDraftLine}
                  className="text-xs font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add SKU</span>
                </button>
              </div>
              {draftLines.map((line, idx) => {
                const selectedProd = products.find((p) => p.id === line.productId);
                const prodHasVars = Boolean(selectedProd && hasVariationsEnabled(selectedProd));
                const activeVars = prodHasVars && selectedProd ? getEffectiveVariantsForStorefront(selectedProd) : [];
                const baseCfg = pricingConfigMap.get(line.productId);
                const cfg = getEffectiveProductPricingForVariant(baseCfg, line.variantId).config;
                const validQuotesForProduct = specialQuotations.filter(
                  (q) =>
                    q.productId === line.productId &&
                    isSpecialQuotationCurrentlyValid(q).valid &&
                    (!q.variantId || !line.variantId || q.variantId === line.variantId)
                );
                const specialPriceValid = Boolean(
                  cfg?.specialPriceEnabled && isSpecialPriceCurrentlyValid(cfg).valid
                );
                const hasQuotationRef = Boolean(
                  cfg?.quotationEnabled && (cfg.quotationPriceLkr || 0) > 0
                );
                const isCustomNegotiated =
                  line.pricingType === 'special_quotation' &&
                  !line.specialQuotationId &&
                  line.customNegotiatedUnitPriceLkr !== undefined;
                const selectPricingValue = isCustomNegotiated ? 'custom_quote' : line.pricingType;
                const lineStatus = draftPreview[idx];

                return (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const nextProd = products.find((p) => p.id === e.target.value);
                          setDraftLines((prev) =>
                            prev.map((l, i) =>
                              i === idx && nextProd
                                ? buildDefaultLineForProduct(nextProd)
                                : i === idx
                                ? {
                                    ...l,
                                    productId: e.target.value,
                                    variantId: undefined,
                                    variantLabel: undefined,
                                    sku: undefined,
                                    pricingType: 'retail',
                                    specialQuotationId: undefined,
                                    customNegotiatedUnitPriceLkr: undefined,
                                  }
                                : l
                            )
                          );
                        }}
                        className="flex-1 min-w-[180px] h-9 px-2.5 rounded-lg bg-white border border-[#e6ebe6] text-xs"
                      >
                        {products.map((p) => {
                          const summary = getProductListingPriceSummary(p);
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} (
                              {summary.hasPriceRange
                                ? `${currency} ${summary.minPriceLkr.toLocaleString()}–${summary.maxPriceLkr.toLocaleString()}`
                                : `${currency} ${summary.minPriceLkr.toLocaleString()}`}
                              )
                            </option>
                          );
                        })}
                      </select>

                      {prodHasVars && (
                        <select
                          value={line.variantId || ''}
                          onChange={(e) => {
                            const nextVar = activeVars.find((v) => v.id === e.target.value);
                            setDraftLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      variantId: nextVar?.id,
                                      variantLabel: nextVar ? getVariantDisplayLabel(nextVar) : undefined,
                                      sku: nextVar?.sku || selectedProd?.sku,
                                    }
                                  : l
                              )
                            );
                          }}
                          className="min-w-[160px] h-9 px-2.5 rounded-lg bg-white border border-[#e6ebe6] text-xs font-semibold text-[#171c18]"
                        >
                          {activeVars.length === 0 ? (
                            <option value="">No active options</option>
                          ) : (
                            activeVars.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label} ({v.sku || selectedProd?.sku}) — {currency}{' '}
                                {(v.priceLkr || selectedProd?.priceLkr || 0).toLocaleString()} [
                                {v.stockQuantity} in stock]
                              </option>
                            ))
                          )}
                        </select>
                      )}

                      {canUseTieredPricing && (
                        <select
                          value={selectPricingValue}
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            if (rawVal === 'custom_quote') {
                              const defaultPrice =
                                lineStatus && lineStatus.ok
                                  ? lineStatus.unitPriceLkr
                                  : selectedProd?.priceLkr || 1000;
                              setDraftLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx
                                    ? {
                                        ...l,
                                        pricingType: 'special_quotation',
                                        specialQuotationId: undefined,
                                        customNegotiatedUnitPriceLkr: defaultPrice,
                                      }
                                    : l
                                )
                              );
                              return;
                            }
                            const nextType = rawVal as PricingRequestMode;
                            setDraftLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      pricingType: nextType,
                                      specialQuotationId:
                                        nextType === 'special_quotation' && !hasQuotationRef
                                          ? validQuotesForProduct[0]?.id
                                          : undefined,
                                      customNegotiatedUnitPriceLkr: undefined,
                                    }
                                  : l
                              )
                            );
                          }}
                          className="h-9 px-2.5 rounded-lg bg-white border border-[#e6ebe6] text-xs font-bold text-[#1b5e20]"
                        >
                          <option value="auto">Auto Best Rate</option>
                          <option value="retail">Retail Price</option>
                          <option value="special" disabled={!specialPriceValid}>
                            Special Price{' '}
                            {specialPriceValid && cfg
                              ? `(${currency} ${Math.round(cfg.specialPriceLkr || 0).toLocaleString()})`
                              : '(Off)'}
                          </option>
                          <option value="wholesale" disabled={!cfg?.wholesaleEnabled}>
                            Wholesale {cfg?.wholesaleEnabled ? `(Min ${cfg.wholesaleMinQty})` : '(Off)'}
                          </option>
                          <option
                            value="bulk"
                            disabled={!cfg?.bulkEnabled || (cfg?.bulkTiers || []).length === 0}
                          >
                            Bulk Tier {cfg?.bulkEnabled && cfg.bulkTiers ? `(${cfg.bulkTiers.length} tiers)` : '(Off)'}
                          </option>
                          <option
                            value="special_quotation"
                            disabled={!hasQuotationRef && validQuotesForProduct.length === 0}
                          >
                            Special Quote ({validQuotesForProduct.length + (hasQuotationRef ? 1 : 0)})
                          </option>
                          <option value="custom_quote">Custom Negotiated Rate</option>
                        </select>
                      )}

                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={line.quantity}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) }
                                : l
                            )
                          )
                        }
                        className="w-20 h-9 px-2 rounded-lg bg-white border border-[#e6ebe6] text-xs text-center"
                      />
                      <button
                        type="button"
                        onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {canUseTieredPricing && line.pricingType === 'special_quotation' && !isCustomNegotiated && (
                      <select
                        value={line.specialQuotationId || ''}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((l, i) =>
                              i === idx ? { ...l, specialQuotationId: e.target.value || undefined } : l
                            )
                          )
                        }
                        className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#e6ebe6] text-[11px] font-semibold"
                      >
                        {hasQuotationRef && cfg && (
                          <option value="">
                            Catalog Quotation Reference — {currency}{' '}
                            {Math.round(cfg.quotationPriceLkr || 0).toLocaleString()}
                          </option>
                        )}
                        {validQuotesForProduct.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.arrangementLabel} — {currency} {q.unitPriceLkr.toLocaleString()} (Min {q.minQty})
                          </option>
                        ))}
                      </select>
                    )}

                    {canUseTieredPricing && isCustomNegotiated && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-[#4a554a]">
                          Custom Negotiated Unit Price ({currency}):
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={line.customNegotiatedUnitPriceLkr ?? ''}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      customNegotiatedUnitPriceLkr: Math.max(
                                        1,
                                        Math.round(Number(e.target.value) || 0)
                                      ),
                                    }
                                  : l
                              )
                            )
                          }
                          className="w-32 h-8 px-2.5 rounded-lg bg-white border border-[#81c784] text-xs font-bold tabular-nums text-[#1b5e20]"
                        />
                      </div>
                    )}

                    {lineStatus && (
                      <div className="text-[11px] flex items-center justify-between gap-2 px-0.5">
                        {lineStatus.ok ? (
                          <>
                            <span className="text-[#1b5e20] font-semibold">
                              {lineStatus.tierLabel} &bull; {currency}{' '}
                              {lineStatus.unitPriceLkr.toLocaleString()} / unit
                              {lineStatus.eligibilityReason ? ` · ${lineStatus.eligibilityReason}` : ''}
                            </span>
                            <span className="font-extrabold text-[#171c18] tabular-nums">
                              Line: {currency} {lineStatus.lineTotalLkr.toLocaleString()}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#93000a] font-semibold">{lineStatus.error}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Delivery / Order Notes</label>
              <input
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || draftLines.length === 0}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {creating ? 'Creating Order...' : 'Create Order & Sync Stock'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Order Cancellation Confirmation Modal */}
      {confirmCancelOpen && selectedOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setConfirmCancelOpen(false)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#ba1a1a]/30 shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">Confirm Order Cancellation</h3>
            <p className="text-xs text-[#4a554a]">
              Are you sure you want to mark order <strong className="font-mono text-[#171c18]">{selectedOrder.orderId}</strong> for{' '}
              <strong>{selectedOrder.customerName}</strong> as <strong>CANCELLED</strong>? This updates fulfillment status and records an audit entry.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Keep Active
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void commitOrderUpdate()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {savingEdit ? 'Cancelling...' : 'Confirm Cancel Order'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Owner-Only Permanent Order Deletion Modal */}
      {isOwner && deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setDeleteTarget(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#ba1a1a]/30 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#ba1a1a]">
              <Trash2 className="w-5 h-5" />
              <h3 className="text-base font-extrabold">Delete Incoming Order Permanently</h3>
            </div>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              Are you sure you want to permanently delete order{' '}
              <strong className="font-mono text-[#171c18]">{deleteTarget.orderId}</strong> from{' '}
              <strong>{deleteTarget.customerName}</strong> ({deleteTarget.customerPhone} &bull;{' '}
              <span className="uppercase">{deleteTarget.orderStatus}</span> &bull; {currency}{' '}
              {deleteTarget.total.toLocaleString()})?
              {deleteTarget.stockDeducted
                ? ' Warehouse stock deducted by this order will be automatically restored before deletion.'
                : ' Associated dashboard notification and transaction records will also be removed.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingOrder}
                onClick={() => void confirmDeleteFakeOrder()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {deletingOrder ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
