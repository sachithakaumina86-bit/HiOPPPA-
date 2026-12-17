'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BarChart3,
  Building2,
  CalendarRange,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  History,
  Link2,
  Loader2,
  Lock,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import {
  CancelInvoiceModal,
  InvoicePaymentHistoryModal,
  InvoiceStatusBadge,
  RecordInvoicePaymentModal,
} from '@/components/management/InvoicePaymentModals';
import {
  InvoicePreviewData,
  InvoicePreviewModal,
} from '@/components/management/InvoicePreviewModal';
import { useAdminAuth } from '@/lib/admin-auth';
import { downloadInvoicePdf } from '@/lib/invoice-pdf';
import {
  escapeSafeCsvCell,
  exportInvoiceReportCsv,
  exportInvoiceReportPdf,
  exportInvoiceReportXlsx,
} from '@/lib/invoice-report-export';
import {
  buildInvoiceReports,
  formatInvoiceReportTableSpec,
  getInvoiceCustomerSourceLabel,
  getInvoiceTypeLabel,
  InvoiceCustomerSourceFilter,
  InvoiceReportDateBasis,
  InvoiceReportDatePreset,
  InvoiceReportFilterState,
  InvoiceReportPaymentStatusFilter,
  InvoiceReportStatusFilter,
  InvoiceReportType,
  InvoiceTypeKey,
} from '@/lib/invoice-reports';
import {
  deleteDraftInvoice,
  saveOrFinaliseInvoice,
  updateInvoiceLifecycleStatus,
  validateInvoiceServerSide,
} from '@/lib/invoice-service';
import {
  formatInvoiceStatusLabel,
  fromMinorUnits,
  generateDraftInvoiceNumber,
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  INVOICE_CUSTOMER_SOURCES,
  InvoiceValidationInput,
  isInvoiceOverdue,
  normalizeInvoiceCustomerSource,
  normalizeRegisteredCustomerId,
  toMinorUnits,
  validateAndComputeInvoice,
} from '@/lib/invoice-validation';
import { ManagementActor, subscribeBusinessSettings } from '@/lib/management-service';
import {
  getEffectiveProductPricingForVariant,
  isSpecialPriceCurrentlyValid,
  isSpecialQuotationCurrentlyValid,
  resolveAuthorizedProductUnitPrice,
} from '@/lib/pricing-utils';
import {
  getEffectiveVariantsForStorefront,
  getProductListingPriceSummary,
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
  sanitizeVariantAttributes,
} from '@/lib/variations';
import {
  BusinessSettings,
  CustomerClassification,
  CustomerRecord,
  InvoiceCustomerSource,
  InvoiceItemRecord,
  InvoiceItemType,
  InvoiceRecord,
  OrderRecord,
  PaymentRecord,
  PricingRequestMode,
  ProductPricingConfig,
  ProductVariantAttribute,
  SpecialQuotationPrice,
  WalkInSaleRecord,
} from '@/lib/types';

interface DraftLineItem {
  id: string;
  itemType: InvoiceItemType;
  productId?: string;
  variantId?: string;
  variantAttributes?: ProductVariantAttribute[];
  sku?: string;
  title: string;
  description: string;
  variantLabel: string;
  unitPriceLkr: number;
  quantity: number;
  lineDiscountLkr: number;
  pricingType?: PricingRequestMode;
  pricingTierLabel?: string;
  specialQuotationId?: string;
  customNegotiatedUnitPriceLkr?: number;
  eligibilityReason?: string;
  customNegotiatedPrice?: boolean;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeLineId(): string {
  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatMoney(currency: string, val: number): string {
  return `${currency} ${Number(val || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function createDefaultReportFilter(): InvoiceReportFilterState {
  return {
    datePreset: 'all',
    startDate: '',
    endDate: '',
    dateBasis: 'issueDate',
    customerId: 'all',
    customerQuery: '',
    invoiceStatus: 'all',
    paymentStatus: 'all',
    invoiceType: 'all',
    customerSource: 'all',
  };
}

export function InvoicesModule({
  invoices,
  invoicePayments = [],
  orders,
  walkInSales,
  customers,
  productPricingConfigs,
  specialQuotations,
  businessSettings: businessSettingsProp,
}: {
  invoices: InvoiceRecord[];
  invoicePayments?: PaymentRecord[];
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  customers: CustomerRecord[];
  productPricingConfigs: ProductPricingConfig[];
  specialQuotations: SpecialQuotationPrice[];
  businessSettings?: BusinessSettings | null;
}) {
  const { products, websiteSettings, contactSettings } = useCms();
  const { user, role, hasPermission } = useAdminAuth();

  const [loadedBusinessSettings, setLoadedBusinessSettings] = useState<BusinessSettings | null>(null);
  const [activeTab, setActiveTab] = useState<'builder' | 'registry' | 'reports'>('builder');
  const [reportType, setReportType] = useState<InvoiceReportType>('invoice_summary');
  const [reportFilter, setReportFilter] = useState<InvoiceReportFilterState>(() =>
    createDefaultReportFilter()
  );
  const appliedDeepLinkRef = useRef<{
    search: string;
    tabApplied: boolean;
    invoiceApplied: boolean;
    orderApplied: boolean;
    walkInApplied: boolean;
    customerApplied: boolean;
  }>({
    search: '',
    tabApplied: false,
    invoiceApplied: false,
    orderApplied: false,
    walkInApplied: false,
    customerApplied: false,
  });

  // Builder state
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [editingDraftNumber, setEditingDraftNumber] = useState<string | null>(null);
  const [previewDraftNumber, setPreviewDraftNumber] = useState<string>(() =>
    generateDraftInvoiceNumber()
  );

  // Section A: Header
  const [issueDate, setIssueDate] = useState<string>(() => getTodayIso());
  const [dueDate, setDueDate] = useState<string>(() => getTodayIso());
  const [paymentTermsOverride, setPaymentTermsOverride] = useState<string | null>(null);
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const [referenceCode, setReferenceCode] = useState('');
  const [linkSourceType, setLinkSourceType] = useState<'none' | 'order' | 'walkin'>('none');
  const [linkedOrderId, setLinkedOrderId] = useState('');
  const [linkedWalkInSaleId, setLinkedWalkInSaleId] = useState('');
  const [customerSource, setCustomerSource] = useState<'' | InvoiceCustomerSource>('');

  // Section B: Customer Snapshot
  const [customerMode, setCustomerMode] = useState<'registered' | 'manual'>('registered');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [custName, setCustName] = useState('');
  const [custCompany, setCustCompany] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custCity, setCustCity] = useState('');
  const [custDistrict, setCustDistrict] = useState('');
  const [custTaxId, setCustTaxId] = useState('');

  // Section C: Line Items
  const [items, setItems] = useState<DraftLineItem[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');

  // Section D: Discounts, Tax, Additional Charges
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<'fixed' | 'percentage'>('fixed');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState<number>(0);
  const [taxRateOverride, setTaxRateOverride] = useState<number | null>(null);
  const [additionalChargeLkr, setAdditionalChargeLkr] = useState<number>(0);

  // Section E: Notes & Terms
  const [notesOverride, setNotesOverride] = useState<string | null>(null);
  const [termsOverride, setTermsOverride] = useState<string | null>(null);

  // Operational state
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedTotalLkr, setVerifiedTotalLkr] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [previewInvoice, setPreviewInvoice] = useState<InvoicePreviewData | null>(null);
  const [finaliseConfirmOpen, setFinaliseConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [markingSentId, setMarkingSentId] = useState<string | null>(null);
  const [paymentModalInvoiceId, setPaymentModalInvoiceId] = useState<string | null>(null);
  const [historyModalInvoiceId, setHistoryModalInvoiceId] = useState<string | null>(null);
  const [cancelModalInvoiceId, setCancelModalInvoiceId] = useState<string | null>(null);

  // Registry filters & sort
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'draft' | 'issued' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled'
  >('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');

  useEffect(() => {
    if (businessSettingsProp) return;
    const unsub = subscribeBusinessSettings((settings) => {
      setLoadedBusinessSettings(settings);
    });
    return () => unsub();
  }, [businessSettingsProp]);

  const businessSettings = businessSettingsProp ?? loadedBusinessSettings;

  const canCreate = role === 'owner' || hasPermission('invoices', 'create');
  const canEdit = role === 'owner' || hasPermission('invoices', 'edit');
  const canDelete = role === 'owner' || hasPermission('invoices', 'delete');
  const canApprove = role === 'owner' || hasPermission('invoices', 'approve');
  const canExport = role === 'owner' || hasPermission('invoices', 'export');
  const canRecordPayment = canCreate || canEdit || canApprove;
  const canUseNonRetailPricing = role === 'owner' || hasPermission('pricing', 'view');

  const actor: ManagementActor | null =
    user?.email && role
      ? {
          uid: user.uid,
          email: user.email,
          role,
        }
      : null;

  const paymentTerms =
    paymentTermsOverride ?? (businessSettings?.defaultPaymentTerms || 'Due on Receipt');
  const currency =
    currencyOverride ??
    (businessSettings?.defaultCurrency || websiteSettings.currencyCode || 'LKR');
  const taxRatePercent = taxRateOverride ?? Number(businessSettings?.defaultTaxRatePercent ?? 0);
  const notes = notesOverride ?? (businessSettings?.defaultInvoiceNotes || '');
  const termsAndConditions = termsOverride ?? (businessSettings?.defaultInvoiceTerms || '');

  const invoicePrefix = businessSettings?.invoicePrefix || 'HI-INV-';

  const activeProducts = useMemo(
    () =>
      products
        .filter((p) => p.status !== 'archived')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 40);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [activeProducts, productSearch]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 40);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [customerSearch, customers]);

  const pricingMap = useMemo(() => {
    const m = new Map<string, ProductPricingConfig>();
    productPricingConfigs.forEach((cfg) => m.set(cfg.productId, cfg));
    return m;
  }, [productPricingConfigs]);

  const activeLinkedInvoiceByOrder = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    for (const inv of invoices) {
      if (inv.status === 'cancelled' || (editingInvoiceId && inv.id === editingInvoiceId)) continue;
      if (inv.linkedOrderId) {
        map.set(inv.linkedOrderId, inv);
      }
    }
    return map;
  }, [editingInvoiceId, invoices]);

  const activeLinkedInvoiceByWalkIn = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    for (const inv of invoices) {
      if (inv.status === 'cancelled' || (editingInvoiceId && inv.id === editingInvoiceId)) continue;
      if (inv.linkedWalkInSaleId) {
        map.set(inv.linkedWalkInSaleId, inv);
      }
    }
    return map;
  }, [editingInvoiceId, invoices]);

  const validationInput: InvoiceValidationInput = useMemo(
    () => ({
      issueDate,
      dueDate,
      paymentTerms,
      currency,
      referenceCode: referenceCode.trim() || undefined,
      linkedOrderId: linkSourceType === 'order' && linkedOrderId ? linkedOrderId : undefined,
      linkedWalkInSaleId:
        linkSourceType === 'walkin' && linkedWalkInSaleId ? linkedWalkInSaleId : undefined,
      customerSource: customerSource || undefined,
      customerId:
        customerMode === 'registered'
          ? normalizeRegisteredCustomerId(selectedCustomerId)
          : undefined,
      customerSnapshot: {
        customerId:
          customerMode === 'registered'
            ? normalizeRegisteredCustomerId(selectedCustomerId)
            : undefined,
        customerType:
          customerMode === 'registered' && normalizeRegisteredCustomerId(selectedCustomerId)
            ? 'registered'
            : 'manual',
        name: custName,
        companyName: custCompany.trim() || undefined,
        phone: custPhone,
        email: custEmail.trim() || undefined,
        addressLine: custAddress.trim() || undefined,
        city: custCity.trim() || undefined,
        district: custDistrict.trim() || undefined,
        taxId: custTaxId.trim() || undefined,
      },
      items: items.map((item) => ({
        id: item.id,
        itemType: item.itemType,
        productId: item.productId,
        variantId: item.variantId,
        variantAttributes: item.variantAttributes,
        sku: item.sku,
        title: item.title,
        description: item.description.trim() || undefined,
        variantLabel: item.variantLabel.trim() || undefined,
        unitPriceLkr: item.unitPriceLkr,
        quantity: item.quantity,
        lineDiscountLkr: item.lineDiscountLkr,
        pricingType: item.pricingType,
        pricingTierLabel: item.pricingTierLabel,
        specialQuotationId: item.specialQuotationId,
        customNegotiatedUnitPriceLkr: item.customNegotiatedUnitPriceLkr,
        eligibilityReason: item.eligibilityReason,
        customNegotiatedPrice: item.customNegotiatedPrice,
      })),
      invoiceDiscountType,
      invoiceDiscountValue,
      taxRatePercent,
      additionalChargeLkr,
      notes: notes.trim() || undefined,
      termsAndConditions: termsAndConditions.trim() || undefined,
    }),
    [
      additionalChargeLkr,
      currency,
      custAddress,
      custCity,
      custCompany,
      custDistrict,
      custEmail,
      custName,
      custPhone,
      custTaxId,
      customerMode,
      customerSource,
      dueDate,
      invoiceDiscountType,
      invoiceDiscountValue,
      issueDate,
      items,
      linkSourceType,
      linkedOrderId,
      linkedWalkInSaleId,
      notes,
      paymentTerms,
      referenceCode,
      selectedCustomerId,
      taxRatePercent,
      termsAndConditions,
    ]
  );

  const liveValidation = useMemo(
    () => validateAndComputeInvoice(validationInput),
    [validationInput]
  );

  // Live minor-unit summary even before full customer/item validation passes
  const liveTotalsPreview = useMemo(() => {
    if (liveValidation.valid) {
      const c = liveValidation.data;
      const grossMinor = c.items.reduce(
        (acc, it) => acc + Math.round(toMinorUnits(it.unitPriceLkr) * it.quantity),
        0
      );
      return {
        grossTotalLkr: fromMinorUnits(grossMinor),
        lineDiscountTotalLkr: c.lineDiscountTotalLkr,
        subtotalLkr: c.subtotalLkr,
        invoiceDiscountAmountLkr: c.invoiceDiscountAmountLkr,
        taxableSubtotalLkr: fromMinorUnits(
          Math.max(0, toMinorUnits(c.subtotalLkr) - toMinorUnits(c.invoiceDiscountAmountLkr))
        ),
        taxAmountLkr: c.taxAmountLkr,
        additionalChargeLkr: c.additionalChargeLkr,
        grandTotalLkr: c.grandTotalLkr,
      };
    }

    let grossMinor = 0;
    let lineDiscMinor = 0;
    let subtotalMinor = 0;
    items.forEach((it) => {
      const qty = Number.isFinite(it.quantity) && it.quantity > 0 ? it.quantity : 0;
      const unitMinor = Number.isFinite(it.unitPriceLkr) && it.unitPriceLkr >= 0 ? toMinorUnits(it.unitPriceLkr) : 0;
      const g = Math.round(unitMinor * qty);
      const d = Math.min(
        g,
        Number.isFinite(it.lineDiscountLkr) && it.lineDiscountLkr >= 0 ? toMinorUnits(it.lineDiscountLkr) : 0
      );
      grossMinor += g;
      lineDiscMinor += d;
      subtotalMinor += Math.max(0, g - d);
    });
    const invDiscMinor =
      invoiceDiscountType === 'percentage'
        ? Math.round((subtotalMinor * Math.min(100, Math.max(0, invoiceDiscountValue || 0))) / 100)
        : Math.min(subtotalMinor, toMinorUnits(Math.max(0, invoiceDiscountValue || 0)));
    const taxableMinor = Math.max(0, subtotalMinor - invDiscMinor);
    const taxMinor = Math.round((taxableMinor * Math.min(100, Math.max(0, taxRatePercent || 0))) / 100);
    const addMinor = toMinorUnits(Math.max(0, additionalChargeLkr || 0));

    return {
      grossTotalLkr: fromMinorUnits(grossMinor),
      lineDiscountTotalLkr: fromMinorUnits(lineDiscMinor),
      subtotalLkr: fromMinorUnits(subtotalMinor),
      invoiceDiscountAmountLkr: fromMinorUnits(invDiscMinor),
      taxableSubtotalLkr: fromMinorUnits(taxableMinor),
      taxAmountLkr: fromMinorUnits(taxMinor),
      additionalChargeLkr: fromMinorUnits(addMinor),
      grandTotalLkr: fromMinorUnits(taxableMinor + taxMinor + addMinor),
    };
  }, [additionalChargeLkr, invoiceDiscountType, invoiceDiscountValue, items, liveValidation, taxRatePercent]);

  const selectedRegisteredCustomer = useMemo(
    () =>
      customerMode === 'registered' && selectedCustomerId
        ? customers.find((c) => c.id === selectedCustomerId) || null
        : null,
    [customerMode, customers, selectedCustomerId]
  );

  const selectedCustomerClassification: CustomerClassification =
    selectedRegisteredCustomer?.customerClassification === 'wholesale' ? 'wholesale' : 'retail';

  const handleSelectCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setVerifiedTotalLkr(null);
    const c = customers.find((item) => item.id === customerId);
    if (!c) return;
    setCustName(c.name || '');
    setCustPhone(c.phone || '');
    setCustEmail(c.email || '');
    setCustAddress(c.addressLine || '');
    setCustCity(c.city || '');
    setCustDistrict(c.district || '');
  };

  const selectedBarProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedProductId) || null,
    [activeProducts, selectedProductId]
  );

  const selectedBarVariants = useMemo(
    () =>
      selectedBarProduct && hasVariationsEnabled(selectedBarProduct)
        ? getEffectiveVariantsForStorefront(selectedBarProduct)
        : [],
    [selectedBarProduct]
  );

  const handleAddErpProduct = () => {
    const product = activeProducts.find((p) => p.id === selectedProductId);
    if (!product) {
      setFeedback({ type: 'error', message: 'Select an ERP product before adding it.' });
      return;
    }

    const variantsEnabled = hasVariationsEnabled(product);
    const matchedVariant = variantsEnabled
      ? resolveProductVariant(
          product,
          { variantId: selectedVariantId || undefined },
          { activeOnly: true }
        )
      : null;

    if (variantsEnabled && !matchedVariant) {
      setFeedback({
        type: 'error',
        message: `Select an active variation for "${product.name}" before adding it.`,
      });
      return;
    }

    const lineVariantLabel = matchedVariant
      ? getVariantDisplayLabel(matchedVariant)
      : product.variants?.[0]?.label || product.packSummary || 'Standard';
    const lineUnitPrice = variantsEnabled
      ? getVariantSellingPriceLkr(product, matchedVariant)
      : Number(product.priceLkr || 0);
    const lineAttrs = matchedVariant ? sanitizeVariantAttributes(matchedVariant.attributes) : undefined;

    setItems((prev) => [
      ...prev,
      {
        id: makeLineId(),
        itemType: 'erp_product',
        productId: product.id,
        variantId: matchedVariant?.id,
        variantAttributes: lineAttrs && lineAttrs.length > 0 ? lineAttrs : undefined,
        sku: matchedVariant?.sku || product.sku,
        title: product.name,
        description: product.shortDescription || '',
        variantLabel: lineVariantLabel,
        unitPriceLkr: lineUnitPrice,
        quantity: 1,
        lineDiscountLkr: 0,
        pricingType: 'retail',
        pricingTierLabel: 'Retail Standard',
      },
    ]);
    setSelectedProductId('');
    setSelectedVariantId('');
    setVerifiedTotalLkr(null);
    setFeedback(null);
  };

  const handleAddManualItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: makeLineId(),
        itemType: 'manual_item',
        title: '',
        description: '',
        variantLabel: '',
        unitPriceLkr: 0,
        quantity: 1,
        lineDiscountLkr: 0,
      },
    ]);
    setVerifiedTotalLkr(null);
    setFeedback(null);
  };

  const updateLineItem = (lineId: string, patch: Partial<DraftLineItem>) => {
    setVerifiedTotalLkr(null);
    setItems((prev) =>
      prev.map((row) => (row.id === lineId ? { ...row, ...patch } : row))
    );
  };

  const handleChangeLineVariant = (lineId: string, nextVariantId: string) => {
    const row = items.find((i) => i.id === lineId);
    if (!row || row.itemType !== 'erp_product' || !row.productId) return;
    const product = products.find((p) => p.id === row.productId);
    if (!product || !hasVariationsEnabled(product)) return;

    const matchedVariant = resolveProductVariant(
      product,
      { variantId: nextVariantId },
      { activeOnly: true }
    );
    if (!matchedVariant) {
      setFeedback({ type: 'error', message: 'Selected variation is inactive or unavailable.' });
      return;
    }

    const tier: PricingRequestMode = row.pricingType || 'retail';
    const resolved = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: pricingMap.get(product.id) || null,
      specialQuotations,
      requestedPricingType: tier,
      quantity: Math.max(1, Math.round(row.quantity || 1)),
      variantId: matchedVariant.id,
      variantLabel: matchedVariant.label,
      sku: matchedVariant.sku,
      specialQuotationId: row.specialQuotationId,
      customNegotiatedUnitPriceLkr: row.customNegotiatedUnitPriceLkr,
      customerId: customerMode === 'registered' ? selectedCustomerId : undefined,
      customerEmail: custEmail || undefined,
      customerPhone: custPhone || undefined,
      customerClassification: selectedCustomerClassification,
      allowNonRetailPrices: canUseNonRetailPricing,
    });

    const attrs = sanitizeVariantAttributes(matchedVariant.attributes);
    const nextPrice = resolved.ok
      ? resolved.unitPriceLkr
      : getVariantSellingPriceLkr(product, matchedVariant);

    setFeedback(null);
    updateLineItem(lineId, {
      variantId: matchedVariant.id,
      variantAttributes: attrs.length > 0 ? attrs : undefined,
      sku: matchedVariant.sku || product.sku,
      variantLabel: getVariantDisplayLabel(matchedVariant),
      unitPriceLkr: nextPrice,
      pricingTierLabel: resolved.ok ? resolved.tierLabel : 'Retail Standard',
      eligibilityReason: resolved.ok ? resolved.eligibilityReason : undefined,
      customNegotiatedPrice: resolved.ok ? Boolean(resolved.customNegotiatedPrice) : false,
    });
  };

  const handleChangePricingTier = (
    lineId: string,
    nextTier: PricingRequestMode,
    specialQuoteId?: string,
    customUnitPriceLkr?: number
  ) => {
    const row = items.find((i) => i.id === lineId);
    if (!row || row.itemType !== 'erp_product' || !row.productId) return;
    const product = products.find((p) => p.id === row.productId);
    if (!product) return;

    const resolved = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: pricingMap.get(product.id) || null,
      specialQuotations,
      requestedPricingType: nextTier,
      quantity: Math.max(1, Math.round(row.quantity || 1)),
      variantId: row.variantId,
      variantLabel: row.variantLabel,
      sku: row.sku,
      specialQuotationId: specialQuoteId,
      customNegotiatedUnitPriceLkr: customUnitPriceLkr,
      customerId: customerMode === 'registered' ? selectedCustomerId : undefined,
      customerEmail: custEmail || undefined,
      customerPhone: custPhone || undefined,
      customerClassification: selectedCustomerClassification,
      allowNonRetailPrices: canUseNonRetailPricing,
    });

    if (!resolved.ok) {
      setFeedback({ type: 'error', message: resolved.error });
      return;
    }

    setFeedback(null);
    updateLineItem(lineId, {
      pricingType: nextTier === 'auto' ? 'auto' : resolved.pricingType,
      unitPriceLkr: resolved.unitPriceLkr,
      pricingTierLabel:
        nextTier === 'auto' ? `Auto (${resolved.tierLabel})` : resolved.tierLabel,
      specialQuotationId: resolved.specialQuotationId,
      customNegotiatedUnitPriceLkr: resolved.customNegotiatedPrice ? resolved.unitPriceLkr : undefined,
      eligibilityReason: resolved.eligibilityReason,
      customNegotiatedPrice: Boolean(resolved.customNegotiatedPrice),
    });
  };

  const handleQuantityChangeWithTierSync = (lineId: string, rawQty: number) => {
    const row = items.find((i) => i.id === lineId);
    if (!row) return;
    const nextQty = Math.max(0.001, rawQty);
    if (
      row.itemType === 'erp_product' &&
      row.productId &&
      canUseNonRetailPricing &&
      row.pricingType &&
      row.pricingType !== 'retail' &&
      !row.customNegotiatedPrice
    ) {
      const product = products.find((p) => p.id === row.productId);
      if (product) {
        const resolved = resolveAuthorizedProductUnitPrice({
          product,
          productPricing: pricingMap.get(product.id) || null,
          specialQuotations,
          requestedPricingType: row.pricingType,
          quantity: Math.max(1, Math.round(nextQty)),
          variantId: row.variantId,
          variantLabel: row.variantLabel,
          sku: row.sku,
          specialQuotationId: row.specialQuotationId,
          customerId: customerMode === 'registered' ? selectedCustomerId : undefined,
          customerEmail: custEmail || undefined,
          customerPhone: custPhone || undefined,
          customerClassification: selectedCustomerClassification,
          allowNonRetailPrices: canUseNonRetailPricing,
        });
        if (resolved.ok) {
          updateLineItem(lineId, {
            quantity: nextQty,
            unitPriceLkr: resolved.unitPriceLkr,
            pricingTierLabel:
              row.pricingType === 'auto' ? `Auto (${resolved.tierLabel})` : resolved.tierLabel,
            eligibilityReason: resolved.eligibilityReason,
          });
          return;
        }
      }
    }
    updateLineItem(lineId, { quantity: nextQty });
  };

  const applyOrderIntoBuilder = useCallback(
    (ord: OrderRecord) => {
      const existing =
        activeLinkedInvoiceByOrder.get(ord.id || ord.orderId) ||
        activeLinkedInvoiceByOrder.get(ord.orderId);
      if (existing) {
        setFeedback({
          type: 'error',
          message: `Order ${ord.orderId} already has active invoice ${existing.invoiceNumber}. Cancel that invoice first before creating a replacement.`,
        });
        return;
      }
      if (ord.orderStatus === 'cancelled') {
        setFeedback({
          type: 'error',
          message: `Order ${ord.orderId} is cancelled and cannot be billed into a new invoice.`,
        });
        return;
      }

      setLinkSourceType('order');
      setLinkedOrderId(ord.id || ord.orderId);
      setLinkedWalkInSaleId('');
      const regCustomerId = normalizeRegisteredCustomerId(ord.customerId);
      setCustomerMode(regCustomerId ? 'registered' : 'manual');
      setSelectedCustomerId(regCustomerId || '');
      setCustName(ord.customerName || '');
      setCustPhone(ord.customerPhone || '');
      setCustEmail(ord.customerEmail || '');
      setCustAddress(ord.addressLine || '');
      setCustCity(ord.city || '');
      setCustDistrict(ord.district || '');

      const mappedItems: DraftLineItem[] = (ord.items || []).map((it) => ({
        id: makeLineId(),
        itemType: it.productId ? 'erp_product' : 'manual_item',
        productId: it.productId,
        variantId: it.variantId,
        variantAttributes: it.variantAttributes,
        sku: it.sku,
        title: it.productName,
        description: '',
        variantLabel: it.variantLabel || '',
        unitPriceLkr: Number(it.unitPrice || 0),
        quantity: Number(it.quantity || 1),
        lineDiscountLkr: Number(it.discountAppliedLkr || 0),
        pricingType: it.pricingType || 'retail',
        pricingTierLabel: it.pricingTierLabel || 'Retail Standard',
        specialQuotationId: it.specialQuotationId,
        eligibilityReason: it.eligibilityReason,
        customNegotiatedPrice: it.customNegotiatedPrice,
      }));
      setItems(mappedItems);
      setInvoiceDiscountType('fixed');
      setInvoiceDiscountValue(Number(ord.discount || 0));
      setAdditionalChargeLkr(Number(ord.shippingFee || 0));
      setReferenceCode((prev) => prev || ord.orderId);
      setVerifiedTotalLkr(null);
      setActiveTab('builder');
      setFeedback({
        type: 'success',
        message: `Imported customer and ${mappedItems.length} item(s) from order ${ord.orderId}.`,
      });
    },
    [activeLinkedInvoiceByOrder]
  );

  const handleImportLinkedOrder = () => {
    const ord = orders.find((o) => (o.id || o.orderId) === linkedOrderId);
    if (!ord) {
      setFeedback({ type: 'error', message: 'Select a Website Order to import.' });
      return;
    }
    applyOrderIntoBuilder(ord);
  };

  const applyWalkInIntoBuilder = useCallback(
    (sale: WalkInSaleRecord) => {
      const existing =
        activeLinkedInvoiceByWalkIn.get(sale.id || sale.saleId) ||
        activeLinkedInvoiceByWalkIn.get(sale.saleId);
      if (existing) {
        setFeedback({
          type: 'error',
          message: `Walk-in sale ${sale.saleId} already has active invoice ${existing.invoiceNumber}. Cancel that invoice first before creating a replacement.`,
        });
        return;
      }
      if (sale.saleStatus === 'voided') {
        setFeedback({
          type: 'error',
          message: `Walk-in sale ${sale.saleId} is voided and cannot be billed into a new invoice.`,
        });
        return;
      }

      setLinkSourceType('walkin');
      setLinkedWalkInSaleId(sale.id || sale.saleId);
      setLinkedOrderId('');
      const regCustomerId =
        sale.customerType === 'registered'
          ? normalizeRegisteredCustomerId(sale.customerId)
          : undefined;
      setCustomerMode(regCustomerId ? 'registered' : 'manual');
      setSelectedCustomerId(regCustomerId || '');
      setCustName(sale.customerName || '');
      setCustPhone(sale.customerPhone || '');
      setCustEmail(sale.customerEmail || '');

      const mappedItems: DraftLineItem[] = (sale.items || []).map((it) => ({
        id: makeLineId(),
        itemType: it.productId ? 'erp_product' : 'manual_item',
        productId: it.productId,
        variantId: it.variantId,
        variantAttributes: it.variantAttributes,
        sku: it.sku,
        title: it.productName,
        description: '',
        variantLabel: it.variantLabel || '',
        unitPriceLkr: Number(it.unitPriceLkr || 0),
        quantity: Number(it.quantity || 1),
        lineDiscountLkr: 0,
        pricingType: it.pricingType || 'retail',
        pricingTierLabel: it.pricingTierLabel || 'Retail Standard',
        specialQuotationId: it.specialQuotationId,
        eligibilityReason: it.eligibilityReason,
        customNegotiatedPrice: it.customNegotiatedPrice,
      }));
      setItems(mappedItems);
      setInvoiceDiscountType('fixed');
      setInvoiceDiscountValue(Number(sale.discountLkr || 0));
      setAdditionalChargeLkr(0);
      setReferenceCode((prev) => prev || sale.saleId);
      setVerifiedTotalLkr(null);
      setActiveTab('builder');
      setFeedback({
        type: 'success',
        message: `Imported customer and ${mappedItems.length} item(s) from walk-in sale ${sale.saleId}.`,
      });
    },
    [activeLinkedInvoiceByWalkIn]
  );

  const handleImportLinkedWalkIn = () => {
    const sale = walkInSales.find((w) => (w.id || w.saleId) === linkedWalkInSaleId);
    if (!sale) {
      setFeedback({ type: 'error', message: 'Select a Walk-in Sale to import.' });
      return;
    }
    applyWalkInIntoBuilder(sale);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawSearch = window.location.search;
    if (!rawSearch) return;

    const timerId = window.setTimeout(() => {
      if (appliedDeepLinkRef.current.search !== rawSearch) {
        appliedDeepLinkRef.current = {
          search: rawSearch,
          tabApplied: false,
          invoiceApplied: false,
          orderApplied: false,
          walkInApplied: false,
          customerApplied: false,
        };
      }

      const params = new URLSearchParams(rawSearch);
      const tabParam = params.get('tab');
      const invoiceIdParam = params.get('invoiceId');
      const orderIdParam = params.get('orderId');
      const walkInIdParam = params.get('walkInSaleId');
      const customerIdParam = params.get('customerId');

      if (!appliedDeepLinkRef.current.tabApplied) {
        if (tabParam === 'reports' || tabParam === 'registry' || tabParam === 'builder') {
          setActiveTab(tabParam);
        }
        appliedDeepLinkRef.current.tabApplied = true;
      }

      if (invoiceIdParam && !appliedDeepLinkRef.current.invoiceApplied && invoices.length > 0) {
        const target = invoices.find(
          (inv) => inv.id === invoiceIdParam || inv.invoiceNumber === invoiceIdParam
        );
        if (target) {
          appliedDeepLinkRef.current.invoiceApplied = true;
          if (tabParam !== 'reports') {
            setActiveTab('registry');
          }
          setSearchQuery(target.invoiceNumber);
          setPreviewInvoice(target);
        }
      }

      if (orderIdParam && !appliedDeepLinkRef.current.orderApplied && orders.length > 0) {
        const targetOrder = orders.find(
          (o) => o.id === orderIdParam || o.orderId === orderIdParam
        );
        if (targetOrder) {
          appliedDeepLinkRef.current.orderApplied = true;
          applyOrderIntoBuilder(targetOrder);
        }
      }

      if (walkInIdParam && !appliedDeepLinkRef.current.walkInApplied && walkInSales.length > 0) {
        const targetSale = walkInSales.find(
          (w) => w.id === walkInIdParam || w.saleId === walkInIdParam
        );
        if (targetSale) {
          appliedDeepLinkRef.current.walkInApplied = true;
          applyWalkInIntoBuilder(targetSale);
        }
      }

      if (customerIdParam && !appliedDeepLinkRef.current.customerApplied && customers.length > 0) {
        const targetCustomer = customers.find((c) => c.id === customerIdParam);
        if (targetCustomer) {
          appliedDeepLinkRef.current.customerApplied = true;
          setActiveTab('builder');
          setCustomerMode('registered');
          setSelectedCustomerId(targetCustomer.id);
          setCustName(targetCustomer.name || '');
          setCustPhone(targetCustomer.phone || '');
          setCustEmail(targetCustomer.email || '');
          setCustAddress(targetCustomer.addressLine || '');
          setCustCity(targetCustomer.city || '');
          setCustDistrict(targetCustomer.district || '');
        }
      }
    }, 0);

    return () => window.clearTimeout(timerId);
  }, [applyOrderIntoBuilder, applyWalkInIntoBuilder, customers, invoices, orders, walkInSales]);

  const resetBuilder = () => {
    setEditingInvoiceId(null);
    setEditingDraftNumber(null);
    setPreviewDraftNumber(generateDraftInvoiceNumber());
    setIssueDate(getTodayIso());
    setDueDate(getTodayIso());
    setPaymentTermsOverride(null);
    setCurrencyOverride(null);
    setReferenceCode('');
    setLinkSourceType('none');
    setLinkedOrderId('');
    setLinkedWalkInSaleId('');
    setCustomerSource('');
    setCustomerMode('registered');
    setSelectedCustomerId('');
    setCustomerSearch('');
    setCustName('');
    setCustCompany('');
    setCustPhone('');
    setCustEmail('');
    setCustAddress('');
    setCustCity('');
    setCustDistrict('');
    setCustTaxId('');
    setItems([]);
    setInvoiceDiscountType('fixed');
    setInvoiceDiscountValue(0);
    setTaxRateOverride(null);
    setAdditionalChargeLkr(0);
    setNotesOverride(null);
    setTermsOverride(null);
    setVerifiedTotalLkr(null);
  };

  const loadDraftIntoBuilder = (inv: InvoiceRecord) => {
    if (inv.status !== 'draft') return;
    setEditingInvoiceId(inv.id);
    setEditingDraftNumber(inv.invoiceNumber);
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate);
    setPaymentTermsOverride(inv.paymentTerms || 'Due on Receipt');
    setCurrencyOverride(inv.currency || 'LKR');
    setReferenceCode(inv.referenceCode || '');

    if (inv.linkedOrderId) {
      setLinkSourceType('order');
      setLinkedOrderId(inv.linkedOrderId);
      setLinkedWalkInSaleId('');
    } else if (inv.linkedWalkInSaleId) {
      setLinkSourceType('walkin');
      setLinkedWalkInSaleId(inv.linkedWalkInSaleId);
      setLinkedOrderId('');
    } else {
      setLinkSourceType('none');
      setLinkedOrderId('');
      setLinkedWalkInSaleId('');
    }
    setCustomerSource(normalizeInvoiceCustomerSource(inv.customerSource) ?? '');

    const snap = inv.customerSnapshot;
    const regCustomerId =
      snap.customerType === 'registered'
        ? normalizeRegisteredCustomerId(inv.customerId || snap.customerId)
        : undefined;
    setCustomerMode(regCustomerId ? 'registered' : 'manual');
    setSelectedCustomerId(regCustomerId || '');
    setCustName(snap.name || '');
    setCustCompany(snap.companyName || '');
    setCustPhone(snap.phone || '');
    setCustEmail(snap.email || '');
    setCustAddress(snap.addressLine || '');
    setCustCity(snap.city || '');
    setCustDistrict(snap.district || '');
    setCustTaxId(snap.taxId || '');

    setItems(
      (inv.items || []).map((it) => ({
        id: it.id || makeLineId(),
        itemType: it.itemType,
        productId: it.productId,
        variantId: it.variantId,
        variantAttributes: it.variantAttributes,
        sku: it.sku,
        title: it.title,
        description: it.description || '',
        variantLabel: it.variantLabel || '',
        unitPriceLkr: Number(it.unitPriceLkr || 0),
        quantity: Number(it.quantity || 1),
        lineDiscountLkr: Number(it.lineDiscountLkr || 0),
        pricingType: it.pricingType,
        pricingTierLabel: it.pricingTierLabel,
        specialQuotationId: it.specialQuotationId,
        customNegotiatedUnitPriceLkr: it.customNegotiatedPrice ? Number(it.unitPriceLkr || 0) : undefined,
        eligibilityReason: it.eligibilityReason,
        customNegotiatedPrice: it.customNegotiatedPrice,
      }))
    );

    setInvoiceDiscountType(inv.invoiceDiscountType || 'fixed');
    setInvoiceDiscountValue(Number(inv.invoiceDiscountValue || 0));
    setTaxRateOverride(Number(inv.taxRatePercent || 0));
    setAdditionalChargeLkr(Number(inv.additionalChargeLkr || 0));
    setNotesOverride(inv.notes || '');
    setTermsOverride(inv.termsAndConditions || '');
    setVerifiedTotalLkr(null);
    setFeedback(null);
    setActiveTab('builder');
  };

  const handleServerVerify = async () => {
    if (!liveValidation.valid) {
      setFeedback({ type: 'error', message: liveValidation.errors[0] });
      return;
    }
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await validateInvoiceServerSide(validationInput, editingInvoiceId || undefined);
      const serverGrandTotal = res.computed?.grandTotalLkr ?? liveValidation.data.grandTotalLkr;
      setVerifiedTotalLkr(serverGrandTotal);
      setFeedback({
        type: 'success',
        message: `Server verified invoice math & references (${formatMoney(currency, serverGrandTotal)}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Server validation failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handlePreviewCurrent = () => {
    if (!liveValidation.valid) {
      setFeedback({ type: 'error', message: liveValidation.errors[0] });
      return;
    }
    const data = liveValidation.data;
    setPreviewInvoice({
      invoiceNumber: editingDraftNumber || previewDraftNumber,
      isDraftNumber: true,
      status: 'draft',
      issueDate: data.issueDate,
      dueDate: data.dueDate,
      paymentTerms: data.paymentTerms,
      currency: data.currency,
      referenceCode: data.referenceCode,
      linkedOrderId: data.linkedOrderId,
      linkedWalkInSaleId: data.linkedWalkInSaleId,
      customerSource: data.customerSource,
      customerSnapshot: data.customerSnapshot,
      items: data.items as InvoiceItemRecord[],
      itemCount: data.itemCount,
      subtotalLkr: data.subtotalLkr,
      lineDiscountTotalLkr: data.lineDiscountTotalLkr,
      invoiceDiscountType: data.invoiceDiscountType,
      invoiceDiscountValue: data.invoiceDiscountValue,
      invoiceDiscountAmountLkr: data.invoiceDiscountAmountLkr,
      taxRatePercent: data.taxRatePercent,
      taxAmountLkr: data.taxAmountLkr,
      additionalChargeLkr: data.additionalChargeLkr,
      grandTotalLkr: data.grandTotalLkr,
      notes: data.notes,
      termsAndConditions: data.termsAndConditions,
      createdByEmail: user?.email || undefined,
    });
  };

  const handleSaveDraft = async () => {
    if (editingInvoiceId ? !canEdit : !canCreate) {
      setFeedback({ type: 'error', message: 'Your role lacks permission to save this invoice draft.' });
      return;
    }
    if (!liveValidation.valid) {
      setFeedback({ type: 'error', message: liveValidation.errors[0] });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await saveOrFinaliseInvoice({
        action: 'save_draft',
        invoiceId: editingInvoiceId || undefined,
        payload: validationInput,
      });
      setEditingInvoiceId(res.invoiceId);
      setEditingDraftNumber(res.invoiceNumber);
      setVerifiedTotalLkr(res.computed.grandTotalLkr);
      setFeedback({
        type: 'success',
        message: `Draft saved (${res.invoiceNumber}). Sequential official number is not consumed until finalised.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save draft invoice.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinaliseConfirmed = async () => {
    if (!canCreate && !(editingInvoiceId && canEdit)) {
      setFeedback({ type: 'error', message: 'Your role lacks permission to finalise invoices.' });
      return;
    }
    if (!liveValidation.valid) {
      setFeedback({ type: 'error', message: liveValidation.errors[0] });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await saveOrFinaliseInvoice({
        action: 'finalise',
        invoiceId: editingInvoiceId || undefined,
        payload: validationInput,
      });

      setFinaliseConfirmOpen(false);
      setFeedback({
        type: 'success',
        message: `Official Invoice ${res.invoiceNumber} issued (${formatMoney(res.computed.currency, res.computed.grandTotalLkr)}) and permanently locked.`,
      });
      setPreviewInvoice({
        id: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        isDraftNumber: false,
        status: 'issued',
        issueDate: res.computed.issueDate,
        dueDate: res.computed.dueDate,
        paymentTerms: res.computed.paymentTerms,
        currency: res.computed.currency,
        referenceCode: res.computed.referenceCode,
        linkedOrderId: res.computed.linkedOrderId,
        linkedWalkInSaleId: res.computed.linkedWalkInSaleId,
        customerSource: res.computed.customerSource,
        customerSnapshot: res.computed.customerSnapshot,
        items: res.computed.items,
        itemCount: res.computed.itemCount,
        subtotalLkr: res.computed.subtotalLkr,
        lineDiscountTotalLkr: res.computed.lineDiscountTotalLkr,
        invoiceDiscountType: res.computed.invoiceDiscountType,
        invoiceDiscountValue: res.computed.invoiceDiscountValue,
        invoiceDiscountAmountLkr: res.computed.invoiceDiscountAmountLkr,
        taxRatePercent: res.computed.taxRatePercent,
        taxAmountLkr: res.computed.taxAmountLkr,
        additionalChargeLkr: res.computed.additionalChargeLkr,
        grandTotalLkr: res.computed.grandTotalLkr,
        amountPaidLkr: 0,
        outstandingBalanceLkr: res.computed.grandTotalLkr,
        paymentCount: 0,
        notes: res.computed.notes,
        termsAndConditions: res.computed.termsAndConditions,
        issuedByEmail: user?.email || undefined,
        issuedAt: new Date().toISOString(),
      });
      resetBuilder();
    } catch (err) {
      setFinaliseConfirmOpen(false);
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to finalise invoice.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteTarget || !actor) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteDraftInvoice(deleteTarget.id, actor);
      if (editingInvoiceId === deleteTarget.id) {
        resetBuilder();
      }
      setFeedback({
        type: 'success',
        message: `Deleted draft invoice ${deleteTarget.invoiceNumber}.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete draft invoice.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPdfRow = async (inv: InvoiceRecord) => {
    setPdfBusyId(inv.id);
    setFeedback(null);
    try {
      await downloadInvoicePdf(inv, {
        businessSettings,
        websiteSettings,
        contactSettings,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to generate invoice PDF.',
      });
    } finally {
      setPdfBusyId(null);
    }
  };

  const handleMarkAsSent = async (inv: InvoiceRecord) => {
    if (!canEdit || inv.status !== 'issued') return;
    setMarkingSentId(inv.id);
    setFeedback(null);
    try {
      await updateInvoiceLifecycleStatus({
        action: 'mark_sent',
        invoiceId: inv.id,
      });
      setFeedback({
        type: 'success',
        message: `Invoice ${inv.invoiceNumber} marked as Sent.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to mark invoice as Sent.',
      });
    } finally {
      setMarkingSentId(null);
    }
  };

  const kpis = useMemo(() => {
    let draftCount = 0;
    let sentCount = 0;
    let partiallyPaidCount = 0;
    let paidCount = 0;
    let overdueCount = 0;
    let outstandingMinor = 0;

    for (const inv of invoices) {
      if (inv.status === 'draft') draftCount += 1;
      if (inv.status === 'sent') sentCount += 1;
      if (inv.status === 'partially_paid') partiallyPaidCount += 1;
      if (inv.status === 'paid') paidCount += 1;
      if (isInvoiceOverdue(inv)) overdueCount += 1;
      if (inv.status !== 'draft' && inv.status !== 'cancelled') {
        outstandingMinor += toMinorUnits(getInvoiceOutstandingBalance(inv));
      }
    }

    return {
      totalCount: invoices.length,
      draftCount,
      sentCount,
      partiallyPaidCount,
      paidCount,
      overdueCount,
      totalOutstandingLkr: fromMinorUnits(outstandingMinor),
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      if (statusFilter === 'overdue') {
        if (!isInvoiceOverdue(inv)) return false;
      } else if (statusFilter !== 'all' && inv.status !== statusFilter) {
        return false;
      }
      if (dateFrom && inv.issueDate < dateFrom) return false;
      if (dateTo && inv.issueDate > dateTo) return false;
      if (!q) return true;
      const haystack = [
        inv.invoiceNumber,
        inv.customerSnapshot?.name,
        inv.customerSnapshot?.companyName,
        inv.customerSnapshot?.phone,
        inv.referenceCode,
        inv.linkedOrderId,
        inv.linkedWalkInSaleId,
        inv.customerSource,
        inv.createdByEmail,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return (a.createdAt || a.issueDate || '').localeCompare(b.createdAt || b.issueDate || '');
      }
      if (sortBy === 'highest') {
        return Number(b.grandTotalLkr || 0) - Number(a.grandTotalLkr || 0);
      }
      if (sortBy === 'lowest') {
        return Number(a.grandTotalLkr || 0) - Number(b.grandTotalLkr || 0);
      }
      return (b.createdAt || b.issueDate || '').localeCompare(a.createdAt || a.issueDate || '');
    });
  }, [dateFrom, dateTo, invoices, searchQuery, sortBy, statusFilter]);

  const activePreviewInvoice = useMemo(() => {
    if (!previewInvoice) return null;
    if (previewInvoice.id) {
      const liveMatch = invoices.find((inv) => inv.id === previewInvoice.id);
      if (liveMatch) return liveMatch;
    }
    return previewInvoice;
  }, [invoices, previewInvoice]);

  const activePaymentInvoice = useMemo(
    () => (paymentModalInvoiceId ? invoices.find((i) => i.id === paymentModalInvoiceId) || null : null),
    [invoices, paymentModalInvoiceId]
  );

  const activeHistoryInvoice = useMemo(
    () => (historyModalInvoiceId ? invoices.find((i) => i.id === historyModalInvoiceId) || null : null),
    [historyModalInvoiceId, invoices]
  );

  const activeCancelInvoice = useMemo(
    () => (cancelModalInvoiceId ? invoices.find((i) => i.id === cancelModalInvoiceId) || null : null),
    [cancelModalInvoiceId, invoices]
  );

  const invoiceReports = useMemo(
    () =>
      buildInvoiceReports({
        invoices,
        payments: invoicePayments,
        filter: reportFilter,
      }),
    [invoicePayments, invoices, reportFilter]
  );

  const activeReportSpec = useMemo(
    () =>
      formatInvoiceReportTableSpec({
        reportType,
        reports: invoiceReports,
        currency,
      }),
    [currency, invoiceReports, reportType]
  );

  const reportCustomerOptions = useMemo(() => {
    const map = new Map<string, string>();
    customers.forEach((c) => {
      map.set(c.id, `${c.name} (${c.phone})`);
    });
    invoices.forEach((inv) => {
      const cid = normalizeRegisteredCustomerId(
        inv.customerId || inv.customerSnapshot?.customerId
      );
      if (cid) {
        if (!map.has(cid)) {
          map.set(cid, `${inv.customerSnapshot?.name || 'Customer'} (${inv.customerSnapshot?.phone || ''})`);
        }
      } else {
        const phoneDigits = (inv.customerSnapshot?.phone || '').replace(/\D/g, '');
        if (phoneDigits) {
          const key = `phone:${phoneDigits}`;
          if (!map.has(key)) {
            map.set(key, `${inv.customerSnapshot?.name || 'Client'} (${inv.customerSnapshot?.phone})`);
          }
        }
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [customers, invoices]);

  const invoiceLookupMap = useMemo(() => {
    const m = new Map<string, InvoiceRecord>();
    invoices.forEach((inv) => m.set(inv.id, inv));
    return m;
  }, [invoices]);

  const handleExportCsv = () => {
    if (!canExport) return;
    const headers = [
      'Invoice Number',
      'Status',
      'Overdue',
      'Issue Date',
      'Due Date',
      'Payment Terms',
      'Currency',
      'Customer Name',
      'Company',
      'Phone',
      'Items',
      'Subtotal',
      'Line Discounts',
      'Invoice Discount',
      'Tax',
      'Additional Charges',
      'Grand Total',
      'Paid Amount',
      'Outstanding Balance',
      'Reference Code',
      'Invoice Type',
      'Linked Order',
      'Linked Walk-in Sale',
      'Customer Source',
    ];
    const rows = filteredInvoices.map((inv) => {
      const overdue = isInvoiceOverdue(inv);
      return [
        inv.invoiceNumber,
        formatInvoiceStatusLabel(inv.status, overdue),
        overdue ? 'YES' : 'NO',
        inv.issueDate,
        inv.dueDate,
        inv.paymentTerms,
        inv.currency,
        inv.customerSnapshot?.name || '',
        inv.customerSnapshot?.companyName || '',
        inv.customerSnapshot?.phone || '',
        inv.itemCount,
        inv.subtotalLkr,
        inv.lineDiscountTotalLkr,
        inv.invoiceDiscountAmountLkr,
        inv.taxAmountLkr,
        inv.additionalChargeLkr,
        inv.grandTotalLkr,
        getInvoiceAmountPaid(inv),
        getInvoiceOutstandingBalance(inv),
        inv.referenceCode || '',
        getInvoiceTypeLabel(inv),
        inv.linkedOrderId || '',
        inv.linkedWalkInSaleId || '',
        getInvoiceCustomerSourceLabel(inv),
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map(escapeSafeCsvCell).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hi-oppa-invoices-${getTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Total Invoices
          </div>
          <div className="text-xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.totalCount}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Drafts
          </div>
          <div className="text-xl font-extrabold text-[#4a554a] mt-1 tabular-nums">
            {kpis.draftCount}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Sent
          </div>
          <div className="text-xl font-extrabold text-[#0d47a1] mt-1 tabular-nums">
            {kpis.sentCount}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Partially Paid
          </div>
          <div className="text-xl font-extrabold text-[#7a5200] mt-1 tabular-nums">
            {kpis.partiallyPaidCount}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Paid Invoices
          </div>
          <div className="text-xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.paidCount}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Overdue
          </div>
          <div
            className={`text-xl font-extrabold mt-1 tabular-nums ${
              kpis.overdueCount > 0 ? 'text-[#93000a]' : 'text-[#171c18]'
            }`}
          >
            {kpis.overdueCount}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-4 xl:col-span-1 bg-[#f2f7f2] rounded-xl border border-[#a5d6a7] p-3.5 shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#1b5e20]">
            Outstanding Due
          </div>
          <div className="text-base font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {formatMoney(currency, kpis.totalOutstandingLkr)}
          </div>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-[#e6ebe6] p-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition-colors ${
              activeTab === 'builder'
                ? 'bg-[#1b5e20] text-white shadow-2xs'
                : 'text-[#4a554a] hover:bg-[#f5f7f5]'
            }`}
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{editingInvoiceId ? 'Edit Draft Invoice' : 'Create Invoice'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('registry')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition-colors ${
              activeTab === 'registry'
                ? 'bg-[#1b5e20] text-white shadow-2xs'
                : 'text-[#4a554a] hover:bg-[#f5f7f5]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Invoice Management ({invoices.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition-colors ${
              activeTab === 'reports'
                ? 'bg-[#1b5e20] text-white shadow-2xs'
                : 'text-[#4a554a] hover:bg-[#f5f7f5]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Reports &amp; Exports</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
              : 'bg-[#ffdad6]/60 border-[#ffb4ab] text-[#93000a]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'builder' ? (
        <div className="space-y-6">
          {editingInvoiceId && (
            <div className="rounded-xl bg-[#e8f5e9] border border-[#81c784] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#1b5e20]">
                <Edit3 className="w-4 h-4" />
                <span>
                  Editing Draft: <span className="font-mono">{editingDraftNumber}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={resetBuilder}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#81c784] text-[#1b5e20] font-bold hover:bg-[#f5f7f5]"
              >
                Discard &amp; Start New Invoice
              </button>
            </div>
          )}

          {/* SECTION A: Invoice Header */}
          <section className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e6ebe6]">
              <div>
                <h2 className="text-sm font-extrabold text-[#171c18]">
                  A. Invoice Header &amp; Metadata
                </h2>
                <p className="text-[11px] text-[#4a554a]">
                  Sequential official number (<span className="font-mono">{invoicePrefix}000001+</span>)
                  is assigned atomically on Finalise.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px] font-mono font-bold text-[#1b5e20]">
                {editingDraftNumber || previewDraftNumber}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Issue Date *</span>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => {
                    setIssueDate(e.target.value);
                    setVerifiedTotalLkr(null);
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Due Date *</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    setVerifiedTotalLkr(null);
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Payment Terms *</span>
                <input
                  type="text"
                  list="invoice-payment-terms-list"
                  value={paymentTerms}
                  onChange={(e) => {
                    setPaymentTermsOverride(e.target.value);
                    setVerifiedTotalLkr(null);
                  }}
                  placeholder="Due on Receipt"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
                <datalist id="invoice-payment-terms-list">
                  <option value="Due on Receipt" />
                  <option value="Net 7 Days" />
                  <option value="Net 15 Days" />
                  <option value="Net 30 Days" />
                  <option value="50% Advance / 50% Delivery" />
                </datalist>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Currency *</span>
                <input
                  type="text"
                  maxLength={10}
                  value={currency}
                  onChange={(e) => {
                    setCurrencyOverride(e.target.value.toUpperCase());
                    setVerifiedTotalLkr(null);
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none uppercase font-mono"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Reference / PO Number</span>
                <input
                  type="text"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder="Optional ref code"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>
            </div>

            {/* Optional Linked Record & Independent Customer Source */}
            <div className="pt-2 border-t border-[#e6ebe6] flex flex-wrap items-end gap-3 text-xs">
              <div className="space-y-1">
                <span className="font-bold text-[#4a554a] flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Optional Linked ERP Record</span>
                </span>
                <select
                  value={linkSourceType}
                  onChange={(e) => {
                    const next = e.target.value as 'none' | 'order' | 'walkin';
                    setLinkSourceType(next);
                    setLinkedOrderId('');
                    setLinkedWalkInSaleId('');
                  }}
                  className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="none">Standalone Invoice (No Link)</option>
                  {orders.length > 0 && <option value="order">Link Website Order</option>}
                  {walkInSales.length > 0 && <option value="walkin">Link Walk-in Sale (POS)</option>}
                </select>
              </div>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Customer Source / Customer Came From</span>
                <select
                  value={customerSource}
                  onChange={(e) => {
                    setCustomerSource((e.target.value as '' | InvoiceCustomerSource) || '');
                    setVerifiedTotalLkr(null);
                  }}
                  aria-label="Customer Source / Customer Came From"
                  className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                >
                  <option value="">Not specified (Optional)</option>
                  {INVOICE_CUSTOMER_SOURCES.map((sourceOption) => (
                    <option key={sourceOption} value={sourceOption}>
                      {sourceOption}
                    </option>
                  ))}
                </select>
              </label>

              {linkSourceType === 'order' && (
                <>
                  <div className="flex-1 min-w-[240px] space-y-1">
                    <span className="font-bold text-[#4a554a]">Select Website Order</span>
                    <select
                      value={linkedOrderId}
                      onChange={(e) => setLinkedOrderId(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                    >
                      <option value="">-- Choose order --</option>
                      {orders.slice(0, 80).map((ord) => {
                        const key = ord.id || ord.orderId;
                        const existingInv =
                          activeLinkedInvoiceByOrder.get(key) ||
                          activeLinkedInvoiceByOrder.get(ord.orderId);
                        const isCancelled = ord.orderStatus === 'cancelled';
                        const disabledOption = isCancelled || Boolean(existingInv);
                        return (
                          <option key={key} value={key} disabled={disabledOption}>
                            {ord.orderId} — {ord.customerName} (Rs.{' '}
                            {Number(ord.total || 0).toLocaleString()})
                            {isCancelled
                              ? ' [Cancelled]'
                              : existingInv
                                ? ` [Invoiced: ${existingInv.invoiceNumber}]`
                                : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleImportLinkedOrder}
                    disabled={!linkedOrderId}
                    className="h-9 px-3 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-bold hover:bg-[#e8f5e9] disabled:opacity-40"
                  >
                    Import Order Details
                  </button>
                </>
              )}

              {linkSourceType === 'walkin' && (
                <>
                  <div className="flex-1 min-w-[240px] space-y-1">
                    <span className="font-bold text-[#4a554a]">Select Walk-in Office Sale</span>
                    <select
                      value={linkedWalkInSaleId}
                      onChange={(e) => setLinkedWalkInSaleId(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                    >
                      <option value="">-- Choose walk-in sale --</option>
                      {walkInSales.slice(0, 80).map((sale) => {
                        const key = sale.id || sale.saleId;
                        const existingInv =
                          activeLinkedInvoiceByWalkIn.get(key) ||
                          activeLinkedInvoiceByWalkIn.get(sale.saleId);
                        const isVoided = sale.saleStatus === 'voided';
                        const disabledOption = isVoided || Boolean(existingInv);
                        return (
                          <option key={key} value={key} disabled={disabledOption}>
                            {sale.saleId} — {sale.customerName} (Rs.{' '}
                            {Number(sale.finalPayableLkr || 0).toLocaleString()})
                            {isVoided
                              ? ' [Voided]'
                              : existingInv
                                ? ` [Invoiced: ${existingInv.invoiceNumber}]`
                                : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleImportLinkedWalkIn}
                    disabled={!linkedWalkInSaleId}
                    className="h-9 px-3 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-bold hover:bg-[#e8f5e9] disabled:opacity-40"
                  >
                    Import Walk-in Details
                  </button>
                </>
              )}
            </div>
          </section>

          {/* SECTION B: Customer Selection & Snapshot */}
          <section className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div>
                <h2 className="text-sm font-extrabold text-[#171c18]">
                  B. Customer Selection &amp; Immutable Billing Snapshot
                </h2>
                <p className="text-[11px] text-[#4a554a]">
                  Snapshot details are preserved permanently on the invoice even if CRM records change later.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomerMode('registered')}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                    customerMode === 'registered'
                      ? 'bg-[#1b5e20] text-white'
                      : 'border border-[#e6ebe6] bg-[#f5f7f5] text-[#4a554a]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Registered CRM Customer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerMode('manual');
                    setSelectedCustomerId('');
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                    customerMode === 'manual'
                      ? 'bg-[#1b5e20] text-white'
                      : 'border border-[#e6ebe6] bg-[#f5f7f5] text-[#4a554a]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Guest / Manual Client</span>
                </button>
              </div>
            </div>

            {customerMode === 'registered' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3 text-xs">
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Filter CRM Directory</span>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search by name, phone, email, city..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                    />
                  </div>
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a] flex items-center justify-between gap-2">
                    <span>Select Registered Customer</span>
                    {selectedRegisteredCustomer && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          selectedCustomerClassification === 'wholesale'
                            ? 'bg-[#1b5e20] text-white'
                            : 'bg-white border border-[#e6ebe6] text-[#4a554a]'
                        }`}
                      >
                        {selectedCustomerClassification === 'wholesale'
                          ? 'Wholesale Account'
                          : 'Retail Customer'}
                      </span>
                    )}
                  </span>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                  >
                    <option value="">-- Choose customer ({filteredCustomers.length}) --</option>
                    {filteredCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone}) — {c.city}
                        {c.customerClassification === 'wholesale' ? ' [WHOLESALE]' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Customer Full Name *</span>
                <input
                  type="text"
                  value={custName}
                  onChange={(e) => {
                    setCustName(e.target.value);
                    setVerifiedTotalLkr(null);
                  }}
                  placeholder="Full name or contact person"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a] flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-[#717a6d]" />
                  <span>Company Name</span>
                </span>
                <input
                  type="text"
                  value={custCompany}
                  onChange={(e) => setCustCompany(e.target.value)}
                  placeholder="Optional business name"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Contact Phone *</span>
                <input
                  type="tel"
                  value={custPhone}
                  onChange={(e) => {
                    setCustPhone(e.target.value);
                    setVerifiedTotalLkr(null);
                  }}
                  placeholder="+94 77 123 4567"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none font-mono"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Email Address</span>
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block sm:col-span-2">
                <span className="font-bold text-[#4a554a]">Billing Street Address</span>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="No. 12, Galle Road..."
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">City</span>
                <input
                  type="text"
                  value={custCity}
                  onChange={(e) => setCustCity(e.target.value)}
                  placeholder="Colombo / Matara"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">District</span>
                  <input
                    type="text"
                    value={custDistrict}
                    onChange={(e) => setCustDistrict(e.target.value)}
                    placeholder="Matara"
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Client Tax ID</span>
                  <input
                    type="text"
                    value={custTaxId}
                    onChange={(e) => setCustTaxId(e.target.value)}
                    placeholder="TIN / VAT"
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none font-mono"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* SECTION C: Invoice Line Items */}
          <section className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div>
                <h2 className="text-sm font-extrabold text-[#171c18]">
                  C. Invoice Line Items (ERP Products &amp; Manual Custom Lines)
                </h2>
                <p className="text-[11px] text-[#4a554a]">
                  Add catalog SKUs with authorized pricing tiers or create custom manual service/product lines.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddManualItem}
                className="h-8 px-3 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Manual Line Item</span>
              </button>
            </div>

            {/* Add ERP Product Bar */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3 text-xs items-end">
              <label className="md:col-span-3 space-y-1 block">
                <span className="font-bold text-[#4a554a]">Search ERP Product</span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Name, SKU, or brand..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                  />
                </div>
              </label>

              <label
                className={`${
                  selectedBarVariants.length > 0 ? 'md:col-span-4' : 'md:col-span-7'
                } space-y-1 block`}
              >
                <span className="font-bold text-[#4a554a]">Select Product SKU</span>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedProductId(nextId);
                    const nextProd = activeProducts.find((p) => p.id === nextId);
                    const nextVars =
                      nextProd && hasVariationsEnabled(nextProd)
                        ? getEffectiveVariantsForStorefront(nextProd)
                        : [];
                    setSelectedVariantId(nextVars[0]?.id || '');
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                >
                  <option value="">-- Choose ERP product ({filteredProducts.length}) --</option>
                  {filteredProducts.map((p) => {
                    const summary = getProductListingPriceSummary(p);
                    return (
                      <option key={p.id} value={p.id}>
                        [{p.sku}] {p.name} —{' '}
                        {summary.hasPriceRange
                          ? `${formatMoney(currency, summary.minPriceLkr)} – ${formatMoney(currency, summary.maxPriceLkr)}`
                          : formatMoney(currency, summary.minPriceLkr)}
                      </option>
                    );
                  })}
                </select>
              </label>

              {selectedBarVariants.length > 0 && (
                <label className="md:col-span-3 space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Select Variation</span>
                  <select
                    value={selectedVariantId}
                    onChange={(e) => setSelectedVariantId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#81c784] bg-white outline-none font-semibold"
                  >
                    {selectedBarVariants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} ({v.sku || selectedBarProduct?.sku}) —{' '}
                        {formatMoney(
                          currency,
                          getVariantSellingPriceLkr(selectedBarProduct!, v)
                        )}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="md:col-span-2">
                <button
                  type="button"
                  onClick={handleAddErpProduct}
                  className="w-full h-9 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Add SKU</span>
                </button>
              </div>
            </div>

            {/* Items List */}
            {items.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-[#c0c9bb] rounded-xl text-xs text-[#4a554a]">
                No line items added yet. Select an ERP product above or click &ldquo;Add Manual Line Item&rdquo;.
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((row, idx) => {
                  const unitMinor = toMinorUnits(Math.max(0, row.unitPriceLkr || 0));
                  const grossMinor = Math.round(unitMinor * Math.max(0, row.quantity || 0));
                  const discMinor = Math.min(
                    grossMinor,
                    toMinorUnits(Math.max(0, row.lineDiscountLkr || 0))
                  );
                  const lineTotal = fromMinorUnits(Math.max(0, grossMinor - discMinor));

                  const baseProdPricing = row.productId ? pricingMap.get(row.productId) : undefined;
                  const prodPricing = getEffectiveProductPricingForVariant(
                    baseProdPricing,
                    row.variantId
                  ).config;
                  const specialValid = Boolean(
                    prodPricing?.specialPriceEnabled && isSpecialPriceCurrentlyValid(prodPricing).valid
                  );
                  const hasQuoteRef = Boolean(
                    prodPricing?.quotationEnabled && (prodPricing.quotationPriceLkr || 0) > 0
                  );
                  const matchingQuotes = row.productId
                    ? specialQuotations.filter(
                        (q) =>
                          q.productId === row.productId &&
                          isSpecialQuotationCurrentlyValid(q).valid &&
                          (!q.variantId || !row.variantId || q.variantId === row.variantId)
                      )
                    : [];

                  return (
                    <div
                      key={row.id}
                      className="rounded-xl border border-[#e6ebe6] bg-[#f5f7f5]/60 p-3.5 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#717a6d]">#{idx + 1}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              row.itemType === 'erp_product'
                                ? 'bg-[#e8f5e9] text-[#1b5e20]'
                                : 'bg-white border border-[#e6ebe6] text-[#4a554a]'
                            }`}
                          >
                            {row.itemType === 'erp_product' ? 'ERP Product' : 'Manual Custom Item'}
                          </span>
                          {row.sku && (
                            <span className="font-mono text-[11px] text-[#4a554a]">
                              SKU: {row.sku}
                            </span>
                          )}
                          {row.pricingTierLabel && (
                            <span className="px-2 py-0.5 rounded bg-white border border-[#e6ebe6] text-[10px] font-bold text-[#388e3c]">
                              {row.pricingTierLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-extrabold text-[#1b5e20] tabular-nums">
                            Line Total: {formatMoney(currency, lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setItems((prev) => prev.filter((item) => item.id !== row.id));
                              setVerifiedTotalLkr(null);
                            }}
                            aria-label={`Remove line item ${idx + 1}`}
                            className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                        <label className="lg:col-span-4 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Item Title *</span>
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) => updateLineItem(row.id, { title: e.target.value })}
                            placeholder="Product or service name"
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Variant / Unit</span>
                          {(() => {
                            const lineProd = row.productId
                              ? products.find((p) => p.id === row.productId)
                              : undefined;
                            const lineVars =
                              row.itemType === 'erp_product' &&
                              lineProd &&
                              hasVariationsEnabled(lineProd)
                                ? getEffectiveVariantsForStorefront(lineProd)
                                : [];
                            if (lineVars.length > 0) {
                              return (
                                <select
                                  value={row.variantId || ''}
                                  onChange={(e) => handleChangeLineVariant(row.id, e.target.value)}
                                  className="w-full h-9 px-2.5 rounded-lg border border-[#81c784] bg-white outline-none font-semibold"
                                >
                                  {!row.variantId && <option value="">Select variation</option>}
                                  {lineVars.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.label} ({v.sku || lineProd?.sku})
                                    </option>
                                  ))}
                                </select>
                              );
                            }
                            return (
                              <input
                                type="text"
                                value={row.variantLabel}
                                onChange={(e) =>
                                  updateLineItem(row.id, { variantLabel: e.target.value })
                                }
                                placeholder="50ml / Pack"
                                className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                              />
                            );
                          })()}
                        </label>

                        <label className="lg:col-span-2 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Unit Price ({currency}) *</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.unitPriceLkr}
                            onChange={(e) => {
                              const nextPrice = Number(e.target.value || 0);
                              if (row.itemType === 'erp_product' && canUseNonRetailPricing) {
                                updateLineItem(row.id, {
                                  unitPriceLkr: nextPrice,
                                  pricingType: 'special_quotation',
                                  specialQuotationId: undefined,
                                  customNegotiatedUnitPriceLkr: nextPrice,
                                  customNegotiatedPrice: true,
                                  pricingTierLabel: 'Custom Special Quote',
                                  eligibilityReason: 'Single-line custom negotiated quotation rate',
                                });
                              } else {
                                updateLineItem(row.id, { unitPriceLkr: nextPrice });
                              }
                            }}
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none tabular-nums"
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Quantity *</span>
                          <input
                            type="number"
                            min={0.001}
                            step="1"
                            value={row.quantity}
                            onChange={(e) =>
                              handleQuantityChangeWithTierSync(row.id, Number(e.target.value || 0))
                            }
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none tabular-nums"
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Line Disc. ({currency})</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.lineDiscountLkr}
                            onChange={(e) =>
                              updateLineItem(row.id, {
                                lineDiscountLkr: Number(e.target.value || 0),
                              })
                            }
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none tabular-nums"
                          />
                        </label>

                        <label className="lg:col-span-8 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Line Description (optional)</span>
                          <input
                            type="text"
                            value={row.description}
                            onChange={(e) =>
                              updateLineItem(row.id, { description: e.target.value })
                            }
                            placeholder="Additional specifications, batch, or service details"
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                          />
                        </label>

                        {row.itemType === 'erp_product' && canUseNonRetailPricing && (
                          <label className="lg:col-span-4 space-y-1 block">
                            <span className="font-bold text-[#4a554a]">Authorized Pricing Tier</span>
                            <select
                              value={
                                row.pricingType === 'special_quotation' && row.specialQuotationId
                                  ? `quote:${row.specialQuotationId}`
                                  : row.pricingType === 'special_quotation' && row.customNegotiatedPrice
                                  ? 'custom_quote'
                                  : row.pricingType || 'retail'
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val.startsWith('quote:')) {
                                  handleChangePricingTier(
                                    row.id,
                                    'special_quotation',
                                    val.slice('quote:'.length)
                                  );
                                } else if (val === 'custom_quote') {
                                  handleChangePricingTier(
                                    row.id,
                                    'special_quotation',
                                    undefined,
                                    Math.max(1, Math.round(row.unitPriceLkr || 1))
                                  );
                                } else {
                                  handleChangePricingTier(row.id, val as PricingRequestMode);
                                }
                              }}
                              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                            >
                              <option value="auto">Auto Best Rate</option>
                              <option value="retail">Retail Standard</option>
                              {specialValid && prodPricing && (
                                <option value="special">
                                  Special Price ({prodPricing.specialPriceLabel || 'Promo'})
                                </option>
                              )}
                              {prodPricing?.wholesaleEnabled && (
                                <option value="wholesale">
                                  Wholesale (Min {prodPricing.wholesaleMinQty})
                                </option>
                              )}
                              {prodPricing?.bulkEnabled && (
                                <option value="bulk">Bulk Quantity Tier</option>
                              )}
                              {hasQuoteRef && prodPricing && (
                                <option value="special_quotation">
                                  Quotation Ref ({formatMoney(currency, prodPricing.quotationPriceLkr || 0)})
                                </option>
                              )}
                              {matchingQuotes.map((q) => (
                                <option key={q.id} value={`quote:${q.id}`}>
                                  Quote: {q.arrangementLabel || q.customerName} ({formatMoney(currency, q.unitPriceLkr)})
                                </option>
                              ))}
                              <option value="custom_quote">Custom Negotiated Rate</option>
                            </select>
                            {row.eligibilityReason && (
                              <span className="block text-[10px] font-semibold text-[#388e3c] mt-0.5">
                                {row.eligibilityReason}
                              </span>
                            )}
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION D & E: Totals Breakdown + Notes/Terms */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Section D Left + Section E */}
            <section className="lg:col-span-7 bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-5">
              <div className="pb-3 border-b border-[#e6ebe6]">
                <h2 className="text-sm font-extrabold text-[#171c18]">
                  D &amp; E. Adjustments, Invoice Notes &amp; Terms
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Discount Type</span>
                  <select
                    value={invoiceDiscountType}
                    onChange={(e) => {
                      setInvoiceDiscountType(e.target.value as 'fixed' | 'percentage');
                      setVerifiedTotalLkr(null);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                  >
                    <option value="fixed">Fixed ({currency})</option>
                    <option value="percentage">Percentage (%)</option>
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">
                    Discount {invoiceDiscountType === 'percentage' ? '(%)' : `(${currency})`}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={invoiceDiscountValue}
                    onChange={(e) => {
                      setInvoiceDiscountValue(Number(e.target.value || 0));
                      setVerifiedTotalLkr(null);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white outline-none tabular-nums"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Tax Rate (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={taxRatePercent}
                    onChange={(e) => {
                      setTaxRateOverride(Number(e.target.value || 0));
                      setVerifiedTotalLkr(null);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white outline-none tabular-nums"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Extra Charge ({currency})</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={additionalChargeLkr}
                    onChange={(e) => {
                      setAdditionalChargeLkr(Number(e.target.value || 0));
                      setVerifiedTotalLkr(null);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white outline-none tabular-nums"
                  />
                </label>
              </div>

              <div className="space-y-4 text-xs">
                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Customer Notes (shown on invoice)</span>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotesOverride(e.target.value)}
                    placeholder="Bank payment instructions, delivery timing notes, etc."
                    className="w-full p-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#4a554a]">Terms &amp; Conditions</span>
                  <textarea
                    rows={3}
                    value={termsAndConditions}
                    onChange={(e) => setTermsOverride(e.target.value)}
                    placeholder="Standard commercial invoice terms &amp; settlement conditions..."
                    className="w-full p-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white focus:border-[#1b5e20] outline-none"
                  />
                </label>
              </div>
            </section>

            {/* Section D Right + Section F Actions */}
            <section className="lg:col-span-5 bg-white rounded-xl border border-[#e6ebe6] p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
                  <h2 className="text-sm font-extrabold text-[#171c18]">
                    F. Summary &amp; Issue Actions
                  </h2>
                  {verifiedTotalLkr !== null && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold">
                      <ShieldCheck className="w-3 h-3" />
                      Server Verified
                    </span>
                  )}
                </div>

                <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#4a554a]">Gross Items ({items.length})</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(currency, liveTotalsPreview.grossTotalLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#1b5e20]">
                    <span>Line Discounts</span>
                    <span className="font-semibold tabular-nums">
                      &minus;{formatMoney(currency, liveTotalsPreview.lineDiscountTotalLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-[#e6ebe6]">
                    <span className="font-bold text-[#171c18]">Net Subtotal</span>
                    <span className="font-bold tabular-nums">
                      {formatMoney(currency, liveTotalsPreview.subtotalLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#1b5e20]">
                    <span>Invoice Discount</span>
                    <span className="font-semibold tabular-nums">
                      &minus;{formatMoney(currency, liveTotalsPreview.invoiceDiscountAmountLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4a554a]">Tax ({taxRatePercent}%)</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(currency, liveTotalsPreview.taxAmountLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4a554a]">Additional Charges</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(currency, liveTotalsPreview.additionalChargeLkr)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2.5 border-t border-[#c0c9bb] text-base font-extrabold text-[#1b5e20]">
                    <span>Grand Total</span>
                    <span className="tabular-nums">
                      {formatMoney(currency, liveTotalsPreview.grandTotalLkr)}
                    </span>
                  </div>
                </div>

                {!liveValidation.valid && (
                  <div className="rounded-xl bg-[#fff8e1] border border-[#ffe082] p-3 text-[11px] text-[#5d4037] space-y-1">
                    <div className="font-extrabold">Required before saving / issuing:</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {liveValidation.errors.slice(0, 4).map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-2">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={verifying || !liveValidation.valid}
                    onClick={() => void handleServerVerify()}
                    className="h-10 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#388e3c]" />
                    <span>{verifying ? 'Verifying...' : 'Verify Math'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!liveValidation.valid}
                    onClick={handlePreviewCurrent}
                    className="h-10 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview / PDF</span>
                  </button>
                </div>

                {(editingInvoiceId ? canEdit : canCreate) && (
                  <button
                    type="button"
                    disabled={submitting || !liveValidation.valid}
                    onClick={() => void handleSaveDraft()}
                    className="w-full h-10 px-4 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] text-xs font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
                  >
                    <FileText className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Saving...'
                        : editingInvoiceId
                        ? 'Update Saved Draft'
                        : 'Save as Draft'}
                    </span>
                  </button>
                )}

                {(canCreate || (editingInvoiceId && canEdit)) && (
                  <button
                    type="button"
                    disabled={submitting || !liveValidation.valid}
                    onClick={() => setFinaliseConfirmOpen(true)}
                    className="w-full h-11 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-45 transition-colors"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Finalise &amp; Issue Official Invoice</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      ) : activeTab === 'registry' ? (
        /* INVOICE MANAGEMENT REGISTRY TAB */
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div>
              <h2 className="text-sm font-extrabold text-[#171c18]">
                Commercial Invoices &amp; Lifecycle Management
              </h2>
              <p className="text-[11px] text-[#4a554a]">
                Preview corporate A4 invoices, download vector PDFs, track due dates, record settlements, and issue payment receipts.
              </p>
            </div>
            {canExport && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredInvoices.length === 0}
                className="h-9 px-3.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({filteredInvoices.length})</span>
              </button>
            )}
          </div>

          {/* Filters & Sort */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice #, customer, phone, company, ref..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as
                    | 'all'
                    | 'draft'
                    | 'issued'
                    | 'sent'
                    | 'partially_paid'
                    | 'paid'
                    | 'overdue'
                    | 'cancelled'
                )
              }
              aria-label="Filter by invoice status"
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="issued">Issued</option>
              <option value="sent">Sent</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Issue date from"
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Issue date to"
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
            />

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest')
              }
              aria-label="Sort invoices"
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Amount</option>
              <option value="lowest">Lowest Amount</option>
            </select>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-[#c0c9bb] rounded-xl text-xs text-[#4a554a]">
              No matching invoices found. Create a new invoice from the &ldquo;Create Invoice&rdquo; tab.
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#e6ebe6] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-extrabold">Invoice #</th>
                    <th className="py-2.5 px-3 font-extrabold">Customer</th>
                    <th className="py-2.5 px-3 font-extrabold">Invoice Date</th>
                    <th className="py-2.5 px-3 font-extrabold">Due Date</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Grand Total</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Paid Amount</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Balance</th>
                    <th className="py-2.5 px-3 font-extrabold">Status</th>
                    <th className="py-2.5 px-3 font-extrabold">Created Date</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {filteredInvoices.map((inv) => {
                    const paid = getInvoiceAmountPaid(inv);
                    const balance = getInvoiceOutstandingBalance(inv);
                    const overdue = isInvoiceOverdue(inv);
                    const invCurrency = inv.currency || 'LKR';

                    return (
                      <tr key={inv.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-3 px-3 align-top">
                          <div className="font-mono font-extrabold text-[#171c18] whitespace-nowrap">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[10px] text-[#717a6d] whitespace-nowrap">
                            {getInvoiceTypeLabel(inv)}
                            {inv.customerSource ? ` • ${inv.customerSource}` : ''}
                          </div>
                          {inv.referenceCode && (
                            <div className="text-[10px] text-[#717a6d] font-mono">
                              Ref: {inv.referenceCode}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-bold text-[#171c18]">
                            {inv.customerSnapshot?.name}
                          </div>
                          <div className="text-[10px] text-[#4a554a] font-mono">
                            {inv.customerSnapshot?.phone}
                            {inv.customerSnapshot?.companyName
                              ? ` • ${inv.customerSnapshot.companyName}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top tabular-nums text-[11px] text-[#4a554a] whitespace-nowrap">
                          {inv.issueDate}
                        </td>
                        <td
                          className={`py-3 px-3 align-top tabular-nums text-[11px] whitespace-nowrap ${
                            overdue ? 'text-[#93000a] font-extrabold' : 'text-[#4a554a]'
                          }`}
                        >
                          {inv.dueDate}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#171c18] tabular-nums align-top whitespace-nowrap">
                          {formatMoney(invCurrency, inv.grandTotalLkr)}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#1b5e20] tabular-nums align-top whitespace-nowrap">
                          {inv.status === 'draft' ? '—' : formatMoney(invCurrency, paid)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-extrabold tabular-nums align-top whitespace-nowrap ${
                            balance > 0 && inv.status !== 'cancelled'
                              ? 'text-[#93000a]'
                              : 'text-[#4a554a]'
                          }`}
                        >
                          {inv.status === 'draft' ? '—' : formatMoney(invCurrency, balance)}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <InvoiceStatusBadge invoice={inv} />
                        </td>
                        <td className="py-3 px-3 align-top tabular-nums text-[11px] text-[#717a6d] whitespace-nowrap">
                          {(inv.createdAt || inv.issueDate || '').slice(0, 10)}
                        </td>
                        <td className="py-3 px-3 text-right align-top">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              title="Preview corporate invoice & print"
                              className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Preview</span>
                            </button>

                            <button
                              type="button"
                              disabled={pdfBusyId === inv.id}
                              onClick={() => void handleDownloadPdfRow(inv)}
                              title="Download A4 corporate PDF"
                              className="h-7 px-2.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {pdfBusyId === inv.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <FileDown className="w-3 h-3" />
                              )}
                              <span>PDF</span>
                            </button>

                            {inv.status === 'draft' && canEdit && (
                              <button
                                type="button"
                                onClick={() => loadDraftIntoBuilder(inv)}
                                className="h-7 px-2.5 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}

                            {inv.status === 'issued' && canEdit && (
                              <button
                                type="button"
                                disabled={markingSentId === inv.id}
                                onClick={() => void handleMarkAsSent(inv)}
                                title="Mark invoice as Sent to customer"
                                className="h-7 px-2.5 rounded-lg border border-[#90caf9] bg-[#e3f2fd] hover:bg-[#bbdefb] text-[#0d47a1] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                {markingSentId === inv.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                <span>Mark Sent</span>
                              </button>
                            )}

                            {inv.status !== 'draft' &&
                              inv.status !== 'cancelled' &&
                              balance > 0 &&
                              canRecordPayment && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentModalInvoiceId(inv.id)}
                                  className="h-7 px-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <CreditCard className="w-3 h-3" />
                                  <span>Pay</span>
                                </button>
                              )}

                            {inv.status !== 'draft' && (
                              <button
                                type="button"
                                onClick={() => setHistoryModalInvoiceId(inv.id)}
                                title="View payment history & receipts"
                                className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-[#171c18] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <History className="w-3 h-3 text-[#388e3c]" />
                                <span>Payments</span>
                              </button>
                            )}

                            {inv.status !== 'draft' &&
                              inv.status !== 'cancelled' &&
                              canApprove && (
                                <button
                                  type="button"
                                  onClick={() => setCancelModalInvoiceId(inv.id)}
                                  title="Cancel issued invoice"
                                  className="h-7 px-2 rounded-lg border border-[#ffb4ab] bg-white hover:bg-[#ffdad6]/50 text-[#93000a] text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <Ban className="w-3 h-3" />
                                </button>
                              )}

                            {inv.status === 'draft' && canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(inv)}
                                className="h-7 px-2 rounded-lg border border-[#ffb4ab] bg-white hover:bg-[#ffdad6]/50 text-[#ba1a1a] text-[11px] font-bold inline-flex items-center gap-1"
                                title="Delete draft invoice"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* INVOICE REPORTS & EXPORTS TAB */
        <div className="space-y-6">
          {/* Filters Panel */}
          <div className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <CalendarRange className="w-4 h-4 text-[#1b5e20]" />
                <div>
                  <h2 className="text-sm font-extrabold text-[#171c18]">
                    Commercial Billing Reports &amp; Exports
                  </h2>
                  <p className="text-[11px] text-[#4a554a]">
                    Synchronized receivables, collection summaries, overdue tracking, and corporate CSV / Excel / PDF exports.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReportFilter(createDefaultReportFilter())}
                className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-white text-[#4a554a] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Date Range Preset</span>
                <select
                  value={reportFilter.datePreset}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      datePreset: e.target.value as InvoiceReportDatePreset,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Time</option>
                  <option value="today">Today</option>
                  <option value="this_week">This Week</option>
                  <option value="this_month">This Month</option>
                  <option value="this_year">This Year</option>
                  <option value="last_30_days">Last 30 Days</option>
                  <option value="custom">Custom Date Range</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Date Basis</span>
                <select
                  value={reportFilter.dateBasis}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      dateBasis: e.target.value as InvoiceReportDateBasis,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="issueDate">Invoice Issue Date</option>
                  <option value="dueDate">Invoice Due Date</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Customer Filter</span>
                <select
                  value={reportFilter.customerId}
                  onChange={(e) =>
                    setReportFilter((prev) => ({ ...prev, customerId: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Customers ({reportCustomerOptions.length})</option>
                  {reportCustomerOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Search Customer / Invoice #</span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={reportFilter.customerQuery}
                    onChange={(e) =>
                      setReportFilter((prev) => ({ ...prev, customerQuery: e.target.value }))
                    }
                    placeholder="Invoice #, client, phone..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] focus:bg-white outline-none"
                  />
                </div>
              </label>

              {reportFilter.datePreset === 'custom' && (
                <>
                  <label className="space-y-1 block">
                    <span className="font-bold text-[#4a554a]">Start Date</span>
                    <input
                      type="date"
                      value={reportFilter.startDate}
                      onChange={(e) =>
                        setReportFilter((prev) => ({ ...prev, startDate: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-bold text-[#4a554a]">End Date</span>
                    <input
                      type="date"
                      value={reportFilter.endDate}
                      onChange={(e) =>
                        setReportFilter((prev) => ({ ...prev, endDate: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                    />
                  </label>
                </>
              )}

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Invoice Status</span>
                <select
                  value={reportFilter.invoiceStatus}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      invoiceStatus: e.target.value as InvoiceReportStatusFilter,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="issued">Issued</option>
                  <option value="sent">Sent</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Payment Settlement</span>
                <select
                  value={reportFilter.paymentStatus}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      paymentStatus: e.target.value as InvoiceReportPaymentStatusFilter,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Settlements</option>
                  <option value="paid">Fully Paid</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Invoice Type</span>
                <select
                  value={reportFilter.invoiceType || 'all'}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      invoiceType: e.target.value as 'all' | InvoiceTypeKey,
                    }))
                  }
                  aria-label="Filter report by Invoice Type"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Invoice Types</option>
                  <option value="standalone">Standalone Invoice</option>
                  <option value="website_order">Website Order</option>
                  <option value="walkin_sale">Walk-in Sale</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-[#4a554a]">Customer Source</span>
                <select
                  value={reportFilter.customerSource || 'all'}
                  onChange={(e) =>
                    setReportFilter((prev) => ({
                      ...prev,
                      customerSource: e.target.value as InvoiceCustomerSourceFilter,
                    }))
                  }
                  aria-label="Filter report by Customer Source"
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
                >
                  <option value="all">All Customer Sources</option>
                  {INVOICE_CUSTOMER_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                  <option value="not_recorded">Not Recorded</option>
                </select>
              </label>
            </div>
          </div>

          {/* Financial KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
                Total Invoices (Active / All)
              </div>
              <div className="text-xl font-extrabold text-[#171c18] mt-1 tabular-nums">
                {invoiceReports.summary.activeInvoicesCount}{' '}
                <span className="text-xs font-semibold text-[#717a6d]">
                  / {invoiceReports.summary.totalInvoices}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
                Active Billed Value
              </div>
              <div className="text-lg font-extrabold text-[#171c18] mt-1 tabular-nums">
                {formatMoney(currency, invoiceReports.summary.totalInvoiceValueLkr)}
              </div>
            </div>

            <div className="bg-[#f2f7f2] rounded-xl border border-[#a5d6a7] p-4 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#1b5e20]">
                Total Amount Collected
              </div>
              <div className="text-lg font-extrabold text-[#1b5e20] mt-1 tabular-nums">
                {formatMoney(currency, invoiceReports.summary.totalAmountCollectedLkr)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#ffb4ab] p-4 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#93000a]">
                Total Outstanding Balance
              </div>
              <div className="text-lg font-extrabold text-[#93000a] mt-1 tabular-nums">
                {formatMoney(currency, invoiceReports.summary.totalOutstandingBalanceLkr)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
                Overdue Balance ({invoiceReports.summary.overdueCount})
              </div>
              <div
                className={`text-lg font-extrabold mt-1 tabular-nums ${
                  invoiceReports.summary.overdueCount > 0 ? 'text-[#93000a]' : 'text-[#171c18]'
                }`}
              >
                {formatMoney(currency, invoiceReports.summary.overdueBalanceLkr)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Paid</div>
              <div className="font-extrabold text-[#1b5e20] mt-0.5 tabular-nums">
                {invoiceReports.summary.paidCount} •{' '}
                {formatMoney(currency, invoiceReports.summary.paidValueLkr)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Partially Paid</div>
              <div className="font-extrabold text-[#7a5200] mt-0.5 tabular-nums">
                {invoiceReports.summary.partiallyPaidCount} •{' '}
                {formatMoney(currency, invoiceReports.summary.partiallyPaidValueLkr)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Unpaid</div>
              <div className="font-extrabold text-[#171c18] mt-0.5 tabular-nums">
                {invoiceReports.summary.unpaidCount} •{' '}
                {formatMoney(currency, invoiceReports.summary.unpaidValueLkr)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">Cancelled</div>
              <div className="font-extrabold text-[#4a554a] mt-0.5 tabular-nums">
                {invoiceReports.summary.cancelledCount} •{' '}
                {formatMoney(currency, invoiceReports.summary.cancelledValueLkr)}
              </div>
            </div>
            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">
                Drafts (Excl. Revenue)
              </div>
              <div className="font-extrabold text-[#4a554a] mt-0.5 tabular-nums">
                {invoiceReports.summary.draftCount} •{' '}
                {formatMoney(currency, invoiceReports.summary.draftValueLkr)}
              </div>
            </div>
            <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3">
              <div className="text-[10px] font-bold uppercase text-[#717a6d]">
                Receipts (Verified / Rev.)
              </div>
              <div className="font-extrabold text-[#1b5e20] mt-0.5 tabular-nums">
                {invoiceReports.summary.verifiedPaymentCount} /{' '}
                <span className="text-[#93000a]">
                  {invoiceReports.summary.reversedPaymentCount}
                </span>
              </div>
            </div>
          </div>

          {/* Separate Breakdown Sections: Invoice Type vs Customer Acquisition Source */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-3">
              <div>
                <h3 className="text-xs font-extrabold text-[#171c18] uppercase tracking-wider">
                  A. Invoice Type Summary
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  Sales record origin breakdown across active non-cancelled invoices (no overlap).
                </p>
              </div>
              <div className="overflow-x-auto border border-[#e6ebe6] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] uppercase text-[#4a554a]">
                    <tr>
                      <th className="py-2 px-2.5 font-extrabold">Invoice Type</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Active</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Billed</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Collected</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {invoiceReports.invoiceTypeBreakdown.map((row) => (
                      <tr key={row.key} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-2 px-2.5 font-bold text-[#171c18]">
                          {row.label}
                          {(row.draftCount > 0 || row.cancelledCount > 0) && (
                            <span className="block text-[10px] font-normal text-[#717a6d]">
                              {row.draftCount} draft • {row.cancelledCount} cancelled
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-bold">
                          {row.invoiceCount}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold">
                          {formatMoney(currency, row.totalBilledLkr)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-[#1b5e20]">
                          {formatMoney(currency, row.totalCollectedLkr)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-[#93000a]">
                          {formatMoney(currency, row.outstandingBalanceLkr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-3">
              <div>
                <h3 className="text-xs font-extrabold text-[#171c18] uppercase tracking-wider">
                  B. Customer Acquisition Source Summary
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  Where customers came from (untracked legacy invoices remain &ldquo;Not Recorded&rdquo;).
                </p>
              </div>
              <div className="overflow-x-auto border border-[#e6ebe6] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] uppercase text-[#4a554a]">
                    <tr>
                      <th className="py-2 px-2.5 font-extrabold">Customer Source</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Active</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Billed</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Collected</th>
                      <th className="py-2 px-2.5 font-extrabold text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {invoiceReports.customerSourceBreakdown.map((row) => (
                      <tr key={row.key} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-2 px-2.5 font-bold text-[#171c18]">
                          {row.label}
                          {(row.draftCount > 0 || row.cancelledCount > 0) && (
                            <span className="block text-[10px] font-normal text-[#717a6d]">
                              {row.draftCount} draft • {row.cancelledCount} cancelled
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-bold">
                          {row.invoiceCount}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold">
                          {formatMoney(currency, row.totalBilledLkr)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-[#1b5e20]">
                          {formatMoney(currency, row.totalCollectedLkr)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-[#93000a]">
                          {formatMoney(currency, row.outstandingBalanceLkr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Report Tabs & Export Bar */}
          <div className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'invoice_summary', label: 'Invoice Summary' },
                    { key: 'customer_wise', label: 'Customer-Wise' },
                    { key: 'outstanding', label: 'Outstanding' },
                    { key: 'payment_collection', label: 'Payment Collection' },
                    { key: 'overdue', label: 'Overdue' },
                    { key: 'cancelled', label: 'Cancelled' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setReportType(tab.key)}
                    className={`h-8 px-3 rounded-lg text-xs font-bold transition-colors ${
                      reportType === tab.key
                        ? 'bg-[#1b5e20] text-white'
                        : 'border border-[#e6ebe6] bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {canExport && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={activeReportSpec.rows.length === 0}
                    onClick={() =>
                      exportInvoiceReportCsv({
                        reportType,
                        reports: invoiceReports,
                        currency,
                      })
                    }
                    className="h-8 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5 text-[#1b5e20]" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeReportSpec.rows.length === 0}
                    onClick={() =>
                      exportInvoiceReportXlsx({
                        reportType,
                        reports: invoiceReports,
                        filter: reportFilter,
                        currency,
                        companyName: businessSettings?.companyName || undefined,
                      })
                    }
                    className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeReportSpec.rows.length === 0}
                    onClick={() =>
                      exportInvoiceReportPdf({
                        reportType,
                        reports: invoiceReports,
                        filter: reportFilter,
                        currency,
                        context: {
                          businessSettings,
                          websiteSettings,
                          contactSettings,
                        },
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>PDF Report</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#171c18]">{activeReportSpec.title}</h3>
              <span className="text-[11px] text-[#4a554a]">{activeReportSpec.subtitle}</span>
            </div>

            {activeReportSpec.rows.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-[#c0c9bb] rounded-xl text-xs text-[#4a554a]">
                No records match the current report filters.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#e6ebe6] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      {activeReportSpec.headers.map((header, idx) => (
                        <th
                          key={header}
                          className={`py-2.5 px-3 font-extrabold whitespace-nowrap ${
                            activeReportSpec.numericColIndices.includes(idx) ? 'text-right' : ''
                          }`}
                        >
                          {header}
                        </th>
                      ))}
                      {reportType !== 'customer_wise' && (
                        <th className="py-2.5 px-3 font-extrabold text-right">View</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {activeReportSpec.rows.map((row, rIdx) => {
                      const rowInvoiceId =
                        reportType === 'invoice_summary'
                          ? invoiceReports.filteredInvoices[rIdx]?.id
                          : reportType === 'outstanding'
                            ? invoiceReports.outstandingRows[rIdx]?.invoiceId
                            : reportType === 'overdue'
                              ? invoiceReports.overdueRows[rIdx]?.invoiceId
                              : reportType === 'cancelled'
                                ? invoiceReports.cancelledRows[rIdx]?.invoiceId
                                : reportType === 'payment_collection'
                                  ? invoiceReports.paymentCollectionRows[rIdx]?.invoiceId
                                  : undefined;
                      const matchedInv = rowInvoiceId ? invoiceLookupMap.get(rowInvoiceId) : undefined;

                      return (
                        <tr key={`${reportType}-${rIdx}`} className="hover:bg-[#f5f7f5]/60">
                          {row.map((cell, cIdx) => {
                            const isNumeric = activeReportSpec.numericColIndices.includes(cIdx);
                            const isCurrency =
                              isNumeric && activeReportSpec.headers[cIdx]?.includes(currency);
                            const formatted =
                              typeof cell === 'number' && isCurrency
                                ? Number(cell).toLocaleString('en-LK', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                : String(cell ?? '');

                            return (
                              <td
                                key={`${rIdx}-${cIdx}`}
                                className={`py-2.5 px-3 whitespace-nowrap ${
                                  isNumeric ? 'text-right tabular-nums font-semibold' : ''
                                } ${cIdx === 0 ? 'font-mono font-bold text-[#171c18]' : 'text-[#4a554a]'}`}
                              >
                                {formatted}
                              </td>
                            );
                          })}
                          {reportType !== 'customer_wise' && (
                            <td className="py-2.5 px-3 text-right">
                              {matchedInv && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewInvoice(matchedInv)}
                                  className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Open</span>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {activeReportSpec.totalsRow && (
                    <tfoot className="bg-[#e8f5e9] border-t border-[#a5d6a7] text-[#1b5e20] font-extrabold">
                      <tr>
                        {activeReportSpec.totalsRow.map((cell, cIdx) => {
                          const isNumeric = activeReportSpec.numericColIndices.includes(cIdx);
                          const isCurrency =
                            isNumeric && activeReportSpec.headers[cIdx]?.includes(currency);
                          const formatted =
                            typeof cell === 'number' && isCurrency
                              ? Number(cell).toLocaleString('en-LK', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })
                              : String(cell ?? '');
                          return (
                            <td
                              key={`tot-${cIdx}`}
                              className={`py-2.5 px-3 whitespace-nowrap ${
                                isNumeric ? 'text-right tabular-nums' : ''
                              }`}
                            >
                              {formatted}
                            </td>
                          );
                        })}
                        {reportType !== 'customer_wise' && <td className="py-2.5 px-3" />}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Corporate A4 Invoice Preview Modal */}
      {activePreviewInvoice && (
        <InvoicePreviewModal
          invoice={activePreviewInvoice}
          businessSettings={businessSettings}
          onClose={() => setPreviewInvoice(null)}
          onRecordPayment={
            activePreviewInvoice.id && canRecordPayment
              ? () => {
                  const id = activePreviewInvoice.id!;
                  setPreviewInvoice(null);
                  setPaymentModalInvoiceId(id);
                }
              : undefined
          }
          onOpenPaymentHistory={
            activePreviewInvoice.id
              ? () => {
                  const id = activePreviewInvoice.id!;
                  setPreviewInvoice(null);
                  setHistoryModalInvoiceId(id);
                }
              : undefined
          }
        />
      )}

      {/* Record Payment Modal */}
      {activePaymentInvoice && (
        <RecordInvoicePaymentModal
          invoice={activePaymentInvoice}
          onClose={() => setPaymentModalInvoiceId(null)}
          onSuccess={(_payment, msg) => {
            const openHistId = activePaymentInvoice.id;
            setPaymentModalInvoiceId(null);
            setFeedback({ type: 'success', message: msg });
            setHistoryModalInvoiceId(openHistId);
          }}
        />
      )}

      {/* Payment History & Receipts Modal */}
      {activeHistoryInvoice && (
        <InvoicePaymentHistoryModal
          invoice={activeHistoryInvoice}
          businessSettings={businessSettings}
          canApprove={canApprove}
          canRecordPayment={canRecordPayment}
          onOpenRecordPayment={() => {
            const id = activeHistoryInvoice.id;
            setHistoryModalInvoiceId(null);
            setPaymentModalInvoiceId(id);
          }}
          onChanged={(msg) => setFeedback({ type: 'success', message: msg })}
          onClose={() => setHistoryModalInvoiceId(null)}
        />
      )}

      {/* Cancel Issued Invoice Modal */}
      {activeCancelInvoice && (
        <CancelInvoiceModal
          invoice={activeCancelInvoice}
          onClose={() => setCancelModalInvoiceId(null)}
          onSuccess={(_status, msg) => {
            setCancelModalInvoiceId(null);
            setFeedback({ type: 'success', message: msg });
          }}
        />
      )}

      {/* Finalise Confirmation Modal */}
      {finaliseConfirmOpen && liveValidation.valid && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => !submitting && setFinaliseConfirmOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#1b5e20]">
                <Lock className="w-5 h-5" />
                <h3 className="text-base font-extrabold">Confirm Invoice Finalisation</h3>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setFinaliseConfirmOpen(false)}
                className="p-1 rounded-lg hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[#4a554a] space-y-2 leading-relaxed">
              <p>
                Finalising this invoice will atomically assign an official sequential{' '}
                <span className="font-mono font-bold text-[#171c18]">{invoicePrefix}XXXXXX</span>{' '}
                number and permanently lock it against future edits or deletion.
              </p>
              <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3 space-y-1 text-[#171c18]">
                <div>
                  <span className="text-[#4a554a]">Client:</span>{' '}
                  <span className="font-bold">{liveValidation.data.customerSnapshot.name}</span>
                </div>
                <div>
                  <span className="text-[#4a554a]">Items:</span>{' '}
                  <span className="font-bold">{liveValidation.data.itemCount}</span>
                </div>
                <div>
                  <span className="text-[#4a554a]">Grand Total:</span>{' '}
                  <span className="font-extrabold text-[#1b5e20]">
                    {formatMoney(
                      liveValidation.data.currency,
                      liveValidation.data.grandTotalLkr
                    )}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setFinaliseConfirmOpen(false)}
                className="h-9 px-4 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinaliseConfirmed()}
                className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>{submitting ? 'Finalising...' : 'Confirm & Issue Invoice'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Draft Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#ba1a1a]">
                <Trash2 className="w-5 h-5" />
                <h3 className="text-base font-extrabold">Delete Draft Invoice</h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#4a554a] leading-relaxed">
              Permanently delete draft invoice{' '}
              <span className="font-mono font-bold text-[#171c18]">
                {deleteTarget.invoiceNumber}
              </span>{' '}
              for <span className="font-bold">{deleteTarget.customerSnapshot?.name}</span>? This
              cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDeleteDraft()}
                className="h-9 px-4 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Deleting...' : 'Delete Draft'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
