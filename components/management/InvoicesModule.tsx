'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  Info,
  Link2,
  Lock,
  PackagePlus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import {
  InvoicePreviewData,
  InvoicePreviewModal,
} from '@/components/management/InvoicePreviewModal';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteDraftInvoice,
  saveOrFinaliseInvoice,
  validateInvoiceServerSide,
} from '@/lib/invoice-service';
import {
  fromMinorUnits,
  generateDraftInvoiceNumber,
  InvoiceValidationInput,
  toMinorUnits,
  validateAndComputeInvoice,
} from '@/lib/invoice-validation';
import { ManagementActor, subscribeBusinessSettings } from '@/lib/management-service';
import { resolveAuthorizedProductUnitPrice } from '@/lib/pricing-utils';
import {
  BusinessSettings,
  CustomerRecord,
  InvoiceItemRecord,
  InvoiceItemType,
  InvoiceRecord,
  OrderRecord,
  PricingType,
  ProductPricingConfig,
  SpecialQuotationPrice,
  WalkInSaleRecord,
} from '@/lib/types';

interface DraftLineItem {
  id: string;
  itemType: InvoiceItemType;
  productId?: string;
  sku?: string;
  title: string;
  description: string;
  variantLabel: string;
  unitPriceLkr: number;
  quantity: number;
  lineDiscountLkr: number;
  pricingType?: PricingType;
  pricingTierLabel?: string;
  specialQuotationId?: string;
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

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function InvoicesModule({
  invoices,
  orders,
  walkInSales,
  customers,
  productPricingConfigs,
  specialQuotations,
  businessSettings: businessSettingsProp,
}: {
  invoices: InvoiceRecord[];
  orders: OrderRecord[];
  walkInSales: WalkInSaleRecord[];
  customers: CustomerRecord[];
  productPricingConfigs: ProductPricingConfig[];
  specialQuotations: SpecialQuotationPrice[];
  businessSettings?: BusinessSettings | null;
}) {
  const { products, websiteSettings } = useCms();
  const { user, role, hasPermission } = useAdminAuth();

  const [loadedBusinessSettings, setLoadedBusinessSettings] = useState<BusinessSettings | null>(null);
  const [activeTab, setActiveTab] = useState<'builder' | 'registry'>('builder');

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

  // Registry filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'issued'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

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
  const canExport = role === 'owner' || hasPermission('invoices', 'export');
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
      customerId: customerMode === 'registered' && selectedCustomerId ? selectedCustomerId : undefined,
      customerSnapshot: {
        customerId:
          customerMode === 'registered' && selectedCustomerId ? selectedCustomerId : undefined,
        customerType: customerMode,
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

  const handleAddErpProduct = () => {
    const product = activeProducts.find((p) => p.id === selectedProductId);
    if (!product) {
      setFeedback({ type: 'error', message: 'Select an ERP product before adding it.' });
      return;
    }

    const defaultVariant = product.variants?.[0]?.label || product.packSummary || 'Standard';
    setItems((prev) => [
      ...prev,
      {
        id: makeLineId(),
        itemType: 'erp_product',
        productId: product.id,
        sku: product.sku,
        title: product.name,
        description: product.shortDescription || '',
        variantLabel: defaultVariant,
        unitPriceLkr: Number(product.priceLkr || 0),
        quantity: 1,
        lineDiscountLkr: 0,
        pricingType: 'retail',
        pricingTierLabel: 'Retail Standard',
      },
    ]);
    setSelectedProductId('');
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

  const handleChangePricingTier = (
    lineId: string,
    nextTier: PricingType,
    specialQuoteId?: string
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
      specialQuotationId: specialQuoteId,
      customerId: customerMode === 'registered' ? selectedCustomerId : undefined,
      customerEmail: custEmail || undefined,
      customerPhone: custPhone || undefined,
      allowNonRetailPrices: canUseNonRetailPricing,
    });

    if (!resolved.ok) {
      setFeedback({ type: 'error', message: resolved.error });
      return;
    }

    setFeedback(null);
    updateLineItem(lineId, {
      pricingType: resolved.pricingType,
      unitPriceLkr: resolved.unitPriceLkr,
      pricingTierLabel: resolved.tierLabel,
      specialQuotationId: resolved.specialQuotationId,
    });
  };

  const handleImportLinkedOrder = () => {
    const ord = orders.find((o) => (o.id || o.orderId) === linkedOrderId);
    if (!ord) {
      setFeedback({ type: 'error', message: 'Select a Website Order to import.' });
      return;
    }
    setCustomerMode(ord.customerId ? 'registered' : 'manual');
    setSelectedCustomerId(ord.customerId || '');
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
    }));
    setItems(mappedItems);
    setInvoiceDiscountType('fixed');
    setInvoiceDiscountValue(Number(ord.discount || 0));
    setAdditionalChargeLkr(Number(ord.shippingFee || 0));
    setReferenceCode((prev) => prev || ord.orderId);
    setVerifiedTotalLkr(null);
    setFeedback({
      type: 'success',
      message: `Imported customer and ${mappedItems.length} item(s) from order ${ord.orderId}.`,
    });
  };

  const handleImportLinkedWalkIn = () => {
    const sale = walkInSales.find((w) => (w.id || w.saleId) === linkedWalkInSaleId);
    if (!sale) {
      setFeedback({ type: 'error', message: 'Select a Walk-in Sale to import.' });
      return;
    }
    setCustomerMode(sale.customerType === 'registered' && sale.customerId ? 'registered' : 'manual');
    setSelectedCustomerId(sale.customerId || '');
    setCustName(sale.customerName || '');
    setCustPhone(sale.customerPhone || '');
    setCustEmail(sale.customerEmail || '');

    const mappedItems: DraftLineItem[] = (sale.items || []).map((it) => ({
      id: makeLineId(),
      itemType: it.productId ? 'erp_product' : 'manual_item',
      productId: it.productId,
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
    }));
    setItems(mappedItems);
    setInvoiceDiscountType('fixed');
    setInvoiceDiscountValue(Number(sale.discountLkr || 0));
    setAdditionalChargeLkr(0);
    setReferenceCode((prev) => prev || sale.saleId);
    setVerifiedTotalLkr(null);
    setFeedback({
      type: 'success',
      message: `Imported customer and ${mappedItems.length} item(s) from walk-in sale ${sale.saleId}.`,
    });
  };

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

    const snap = inv.customerSnapshot;
    setCustomerMode(snap.customerType === 'registered' ? 'registered' : 'manual');
    setSelectedCustomerId(inv.customerId || snap.customerId || '');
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
      const res = await validateInvoiceServerSide(validationInput);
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

  const kpis = useMemo(() => {
    const drafts = invoices.filter((i) => i.status === 'draft');
    const issued = invoices.filter((i) => i.status === 'issued');
    const issuedTotalMinor = issued.reduce(
      (sum, inv) => sum + toMinorUnits(Number(inv.grandTotalLkr || 0)),
      0
    );
    return {
      totalCount: invoices.length,
      draftCount: drafts.length,
      issuedCount: issued.length,
      issuedTotalLkr: fromMinorUnits(issuedTotalMinor),
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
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
        inv.createdByEmail,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [dateFrom, dateTo, invoices, searchQuery, statusFilter]);

  const handleExportCsv = () => {
    if (!canExport) return;
    const headers = [
      'Invoice Number',
      'Status',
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
      'Reference Code',
      'Linked Order',
      'Linked Walk-in Sale',
      'Created By',
    ];
    const rows = filteredInvoices.map((inv) => [
      inv.invoiceNumber,
      inv.status,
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
      inv.referenceCode || '',
      inv.linkedOrderId || '',
      inv.linkedWalkInSaleId || '',
      inv.createdByEmail || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n');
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#717a6d]">
            Total Invoices
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.totalCount}
          </div>
          <div className="text-[11px] text-[#4a554a] mt-0.5">All drafts &amp; issued bills</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#717a6d]">
            Saved Drafts
          </div>
          <div className="text-2xl font-extrabold text-[#388e3c] mt-1 tabular-nums">
            {kpis.draftCount}
          </div>
          <div className="text-[11px] text-[#4a554a] mt-0.5">Editable before finalisation</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#717a6d]">
            Issued Invoices
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.issuedCount}
          </div>
          <div className="text-[11px] text-[#4a554a] mt-0.5">Sequential &amp; permanently locked</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#717a6d]">
            Issued Total Value
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {formatMoney(currency, kpis.issuedTotalLkr)}
          </div>
          <div className="text-[11px] text-[#4a554a] mt-0.5">Zero inventory or order impact</div>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-[#e6ebe6] p-2">
        <div className="flex items-center gap-2">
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
            <span>Saved Drafts &amp; Issued ({invoices.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#4a554a] px-2">
          <Info className="w-3.5 h-3.5 text-[#388e3c] shrink-0" />
          <span>Phase 01: Invoice creation does not deduct warehouse stock or alter orders.</span>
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

            {/* Optional Linked Record */}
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
                        return (
                          <option key={key} value={key}>
                            {ord.orderId} — {ord.customerName} (Rs. {Number(ord.total || 0).toLocaleString()})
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
                        return (
                          <option key={key} value={key}>
                            {sale.saleId} — {sale.customerName} (Rs.{' '}
                            {Number(sale.finalPayableLkr || 0).toLocaleString()})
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
                  <span>Manual / Custom Client</span>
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
                  <span className="font-bold text-[#4a554a]">Select Registered Customer</span>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                  >
                    <option value="">-- Choose customer ({filteredCustomers.length}) --</option>
                    {filteredCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone}) — {c.city}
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
              <label className="md:col-span-4 space-y-1 block">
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

              <label className="md:col-span-6 space-y-1 block">
                <span className="font-bold text-[#4a554a]">Select Product SKU</span>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                >
                  <option value="">-- Choose ERP product ({filteredProducts.length}) --</option>
                  {filteredProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.name} — {formatMoney(currency, p.priceLkr)}
                    </option>
                  ))}
                </select>
              </label>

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

                  const prodPricing = row.productId ? pricingMap.get(row.productId) : undefined;
                  const matchingQuotes = row.productId
                    ? specialQuotations.filter((q) => q.productId === row.productId && q.active)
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
                          <input
                            type="text"
                            value={row.variantLabel}
                            onChange={(e) =>
                              updateLineItem(row.id, { variantLabel: e.target.value })
                            }
                            placeholder="50ml / Pack"
                            className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1 block">
                          <span className="font-bold text-[#4a554a]">Unit Price ({currency}) *</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.unitPriceLkr}
                            onChange={(e) =>
                              updateLineItem(row.id, {
                                unitPriceLkr: Number(e.target.value || 0),
                              })
                            }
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
                              updateLineItem(row.id, {
                                quantity: Number(e.target.value || 0),
                              })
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
                                } else {
                                  handleChangePricingTier(row.id, val as PricingType);
                                }
                              }}
                              className="w-full h-9 px-3 rounded-lg border border-[#e6ebe6] bg-white outline-none"
                            >
                              <option value="retail">Retail Standard</option>
                              {prodPricing?.wholesaleEnabled && (
                                <option value="wholesale">
                                  Wholesale (Min {prodPricing.wholesaleMinQty})
                                </option>
                              )}
                              {prodPricing?.bulkEnabled && (
                                <option value="bulk">Bulk Quantity Tier</option>
                              )}
                              {matchingQuotes.map((q) => (
                                <option key={q.id} value={`quote:${q.id}`}>
                                  Quote: {q.arrangementLabel || q.customerName} ({formatMoney(currency, q.unitPriceLkr)})
                                </option>
                              ))}
                            </select>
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
      ) : (
        /* SAVED DRAFTS & ISSUED INVOICES TAB */
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div>
              <h2 className="text-sm font-extrabold text-[#171c18]">
                Saved Drafts &amp; Issued Commercial Invoices
              </h2>
              <p className="text-[11px] text-[#4a554a]">
                Draft invoices remain editable or deletable. Issued invoices are permanently locked with sequential numbers.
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

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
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
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'draft' | 'issued')}
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Drafts Only</option>
              <option value="issued">Issued Only</option>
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
                    <th className="py-2.5 px-3 font-extrabold">Status</th>
                    <th className="py-2.5 px-3 font-extrabold">Customer</th>
                    <th className="py-2.5 px-3 font-extrabold">Dates</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">Items</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Grand Total</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#f5f7f5]/60">
                      <td className="py-3 px-3 align-top">
                        <div className="font-mono font-extrabold text-[#171c18]">
                          {inv.invoiceNumber}
                        </div>
                        {inv.referenceCode && (
                          <div className="text-[10px] text-[#717a6d] font-mono">
                            Ref: {inv.referenceCode}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top">
                        {inv.status === 'issued' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1b5e20] text-white text-[10px] font-extrabold uppercase">
                            <Lock className="w-3 h-3" />
                            Issued &bull; Locked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                            Draft
                          </span>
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
                      <td className="py-3 px-3 align-top tabular-nums text-[11px] text-[#4a554a]">
                        <div>Issue: {inv.issueDate}</div>
                        <div>Due: {inv.dueDate}</div>
                      </td>
                      <td className="py-3 px-3 text-center font-bold tabular-nums align-top">
                        {inv.itemCount}
                      </td>
                      <td className="py-3 px-3 text-right font-extrabold text-[#1b5e20] tabular-nums align-top">
                        {formatMoney(inv.currency || 'LKR', inv.grandTotalLkr)}
                      </td>
                      <td className="py-3 px-3 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="h-7 px-2.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Preview Modal */}
      {previewInvoice && (
        <InvoicePreviewModal
          invoice={previewInvoice}
          businessSettings={businessSettings}
          onClose={() => setPreviewInvoice(null)}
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
              <p className="text-[11px] text-[#388e3c] font-semibold">
                Note: Warehouse stock levels and existing orders will NOT be modified.
              </p>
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
