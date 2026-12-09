'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BadgePercent,
  CheckCircle2,
  Download,
  Layers,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { exportToSafeCsv, ManagementActor } from '@/lib/management-service';
import {
  deleteSpecialQuotationPrice,
  saveProductPricingConfig,
  saveSpecialQuotationPrice,
  toggleSpecialQuotationActive,
} from '@/lib/pricing-service';
import {
  isSpecialQuotationCurrentlyValid,
  validateBulkTiers,
  validateSpecialQuotationInput,
  validateWholesaleConfig,
} from '@/lib/pricing-utils';
import { toSafeUserMessage } from '@/lib/security';
import {
  BulkPriceTier,
  CustomerRecord,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
} from '@/lib/types';

type PricingTab = 'matrix' | 'special';
type MatrixFilter = 'all' | 'wholesale_on' | 'bulk_on' | 'has_special' | 'retail_only';
type SpecialFilter = 'all' | 'active' | 'inactive' | 'expired';

export function PricingManagementModule({
  productPricingConfigs,
  specialQuotations,
  customers = [],
}: {
  productPricingConfigs: ProductPricingConfig[];
  specialQuotations: SpecialQuotationPrice[];
  customers?: CustomerRecord[];
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, categories, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const canCreate = role === 'owner' || hasPermission('pricing', 'create');
  const canEdit = role === 'owner' || hasPermission('pricing', 'edit');
  const canDelete = role === 'owner' || hasPermission('pricing', 'delete');
  const canExport = role === 'owner' || hasPermission('pricing', 'export');

  const actor: ManagementActor | null =
    user && role ? { uid: user.uid, email: user.email || 'staff', role } : null;

  const [activeTab, setActiveTab] = useState<PricingTab>('matrix');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>('all');
  const [specialFilter, setSpecialFilter] = useState<SpecialFilter>('all');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Wholesale & Bulk Modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [wEnabled, setWEnabled] = useState(false);
  const [wPrice, setWPrice] = useState('');
  const [wMinQty, setWMinQty] = useState('10');
  const [bEnabled, setBEnabled] = useState(false);
  const [bTiers, setBTiers] = useState<
    Array<{ id: string; label: string; minQty: string; maxQty: string; unitPriceLkr: string }>
  >([]);
  const [pricingNotes, setPricingNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);

  // Special Quotation Modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<SpecialQuotationPrice | null>(null);
  const [qProductId, setQProductId] = useState('');
  const [qCustomerId, setQCustomerId] = useState('');
  const [qCustomerName, setQCustomerName] = useState('');
  const [qCustomerEmail, setQCustomerEmail] = useState('');
  const [qCustomerPhone, setQCustomerPhone] = useState('');
  const [qArrangementLabel, setQArrangementLabel] = useState('');
  const [qUnitPrice, setQUnitPrice] = useState('');
  const [qMinQty, setQMinQty] = useState('1');
  const [qValidFrom, setQValidFrom] = useState('');
  const [qValidUntil, setQValidUntil] = useState('');
  const [qActive, setQActive] = useState(true);
  const [qNotes, setQNotes] = useState('');
  const [quoteModalError, setQuoteModalError] = useState<string | null>(null);
  const [savingQuote, setSavingQuote] = useState(false);

  // Delete confirmation modal
  const [confirmDeleteQuote, setConfirmDeleteQuote] = useState<SpecialQuotationPrice | null>(null);
  const [deletingQuote, setDeletingQuote] = useState(false);

  const pricingMap = useMemo(() => {
    const map = new Map<string, ProductPricingConfig>();
    for (const cfg of productPricingConfigs) {
      map.set(cfg.productId || cfg.id, cfg);
    }
    return map;
  }, [productPricingConfigs]);

  const specialCountByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of specialQuotations) {
      if (isSpecialQuotationCurrentlyValid(q).valid) {
        map.set(q.productId, (map.get(q.productId) || 0) + 1);
      }
    }
    return map;
  }, [specialQuotations]);

  const kpis = useMemo(() => {
    const wholesaleEnabled = productPricingConfigs.filter((c) => c.wholesaleEnabled).length;
    const bulkEnabled = productPricingConfigs.filter(
      (c) => c.bulkEnabled && (c.bulkTiers || []).length > 0
    ).length;
    const activeSpecials = specialQuotations.filter(
      (q) => isSpecialQuotationCurrentlyValid(q).valid
    ).length;
    return {
      totalSkus: products.length,
      wholesaleEnabled,
      bulkEnabled,
      activeSpecials,
    };
  }, [productPricingConfigs, products.length, specialQuotations]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.mainCategory !== categoryFilter) return false;
      const cfg = pricingMap.get(p.id);
      const hasSpecial = (specialCountByProduct.get(p.id) || 0) > 0;
      const hasWholesale = Boolean(cfg?.wholesaleEnabled);
      const hasBulk = Boolean(cfg?.bulkEnabled && (cfg?.bulkTiers || []).length > 0);

      if (matrixFilter === 'wholesale_on' && !hasWholesale) return false;
      if (matrixFilter === 'bulk_on' && !hasBulk) return false;
      if (matrixFilter === 'has_special' && !hasSpecial) return false;
      if (matrixFilter === 'retail_only' && (hasWholesale || hasBulk || hasSpecial)) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, matrixFilter, pricingMap, products, searchQuery, specialCountByProduct]);

  const filteredQuotations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    return specialQuotations.filter((item) => {
      const isExpired = Boolean(item.validUntil && item.validUntil < today);
      if (specialFilter === 'active' && !isSpecialQuotationCurrentlyValid(item).valid) {
        return false;
      }
      if (specialFilter === 'inactive' && item.active) return false;
      if (specialFilter === 'expired' && !isExpired) return false;
      if (!q) return true;
      return (
        item.productName.toLowerCase().includes(q) ||
        item.productSku.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.arrangementLabel.toLowerCase().includes(q) ||
        (item.customerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, specialFilter, specialQuotations]);

  const openProductPricingModal = (product: Product) => {
    const existing = pricingMap.get(product.id);
    setEditingProduct(product);
    setWEnabled(Boolean(existing?.wholesaleEnabled));
    setWPrice(
      existing && existing.wholesalePriceLkr > 0 ? String(existing.wholesalePriceLkr) : ''
    );
    setWMinQty(String(existing?.wholesaleMinQty || 10));
    setBEnabled(Boolean(existing?.bulkEnabled));
    setBTiers(
      (existing?.bulkTiers || []).map((t) => ({
        id: t.id,
        label: t.label || '',
        minQty: String(t.minQty),
        maxQty: t.maxQty === null || t.maxQty === undefined ? '' : String(t.maxQty),
        unitPriceLkr: String(t.unitPriceLkr),
      }))
    );
    setPricingNotes(existing?.notes || '');
    setModalError(null);
    setError(null);
    setNotice(null);
  };

  const handleAddBulkTierRow = () => {
    setBTiers((prev) => {
      const last = prev[prev.length - 1];
      const suggestedMin =
        last && Number(last.maxQty) > 0
          ? String(Number(last.maxQty) + 1)
          : last && Number(last.minQty) > 0
          ? String(Number(last.minQty) + 10)
          : '10';
      return [
        ...prev,
        {
          id: `tier_${Date.now().toString(36)}_${prev.length + 1}`,
          label: '',
          minQty: suggestedMin,
          maxQty: '',
          unitPriceLkr: '',
        },
      ];
    });
  };

  const liveBulkPreviewValidation = useMemo(() => {
    if (!editingProduct) return { valid: true, errors: [] as string[], normalizedTiers: [] as BulkPriceTier[] };
    const mapped = bTiers.map((row) => ({
      id: row.id,
      label: row.label,
      minQty: Number(row.minQty),
      maxQty: row.maxQty.trim() === '' ? null : Number(row.maxQty),
      unitPriceLkr: Number(row.unitPriceLkr),
    }));
    if (!bEnabled && mapped.length === 0) {
      return { valid: true, errors: [], normalizedTiers: [] };
    }
    return validateBulkTiers(mapped, bEnabled);
  }, [bEnabled, bTiers, editingProduct]);

  const handleSaveProductPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !actor || (!canEdit && !canCreate) || savingPricing) return;

    setModalError(null);
    const parsedWholesale = validateWholesaleConfig({
      wholesaleEnabled: wEnabled,
      wholesalePriceLkr: wPrice.trim() === '' ? 0 : Number(wPrice),
      wholesaleMinQty: wMinQty.trim() === '' ? 1 : Number(wMinQty),
    });
    if (!parsedWholesale.valid) {
      setModalError(parsedWholesale.errors[0]);
      return;
    }

    const mappedTiers: BulkPriceTier[] = bTiers.map((row) => ({
      id: row.id,
      label: row.label.trim(),
      minQty: Number(row.minQty),
      maxQty: row.maxQty.trim() === '' ? null : Number(row.maxQty),
      unitPriceLkr: Number(row.unitPriceLkr),
    }));
    const parsedBulk = validateBulkTiers(mappedTiers, bEnabled);
    if (!parsedBulk.valid) {
      setModalError(parsedBulk.errors[0]);
      return;
    }

    setSavingPricing(true);
    try {
      await saveProductPricingConfig(
        {
          product: editingProduct,
          wholesaleEnabled: wEnabled,
          wholesalePriceLkr: parsedWholesale.normalizedPrice,
          wholesaleMinQty: parsedWholesale.normalizedMinQty,
          bulkEnabled: bEnabled,
          bulkTiers: parsedBulk.normalizedTiers,
          notes: pricingNotes,
        },
        actor
      );
      setNotice(
        `Saved private pricing tiers for "${editingProduct.name}". Public Retail Price (${currency} ${editingProduct.priceLkr.toLocaleString()}) remains unchanged.`
      );
      setEditingProduct(null);
    } catch (err) {
      setModalError(toSafeUserMessage(err, 'Unable to save product pricing configuration.'));
    } finally {
      setSavingPricing(false);
    }
  };

  const openQuoteModal = (quote?: SpecialQuotationPrice, defaultProduct?: Product) => {
    setEditingQuote(quote || null);
    setQProductId(quote?.productId || defaultProduct?.id || products[0]?.id || '');
    setQCustomerId(quote?.customerId || '');
    setQCustomerName(quote?.customerName || '');
    setQCustomerEmail(quote?.customerEmail || '');
    setQCustomerPhone(quote?.customerPhone || '');
    setQArrangementLabel(quote?.arrangementLabel || '');
    setQUnitPrice(quote ? String(quote.unitPriceLkr) : '');
    setQMinQty(String(quote?.minQty || 1));
    setQValidFrom(quote?.validFrom || '');
    setQValidUntil(quote?.validUntil || '');
    setQActive(quote ? quote.active : true);
    setQNotes(quote?.notes || '');
    setQuoteModalError(null);
    setQuoteModalOpen(true);
  };

  const handleSelectCrmCustomer = (custId: string) => {
    setQCustomerId(custId);
    const match = customers.find((c) => c.id === custId);
    if (match) {
      setQCustomerName(match.name);
      setQCustomerEmail(match.email || '');
      setQCustomerPhone(match.phone || '');
      if (!qArrangementLabel.trim()) {
        setQArrangementLabel(`${match.name} Special Rate`);
      }
    }
  };

  const handleSaveSpecialQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingQuote) return;
    if (!editingQuote && !canCreate) return;
    if (editingQuote && !canEdit) return;

    const targetProduct = products.find((p) => p.id === qProductId);
    if (!targetProduct) {
      setQuoteModalError('Select a valid catalog product.');
      return;
    }

    const check = validateSpecialQuotationInput({
      productId: targetProduct.id,
      customerName: qCustomerName,
      arrangementLabel: qArrangementLabel || qCustomerName,
      customerId: qCustomerId,
      customerEmail: qCustomerEmail,
      customerPhone: qCustomerPhone,
      unitPriceLkr: Number(qUnitPrice),
      minQty: Number(qMinQty || 1),
      validFrom: qValidFrom,
      validUntil: qValidUntil,
      active: qActive,
      notes: qNotes,
    });
    if (!check.valid) {
      setQuoteModalError(check.errors[0]);
      return;
    }

    setSavingQuote(true);
    setQuoteModalError(null);
    try {
      await saveSpecialQuotationPrice(
        {
          id: editingQuote?.id,
          product: targetProduct,
          customerId: qCustomerId,
          customerName: qCustomerName,
          customerEmail: qCustomerEmail,
          customerPhone: qCustomerPhone,
          arrangementLabel: qArrangementLabel || qCustomerName,
          unitPriceLkr: check.normalized.unitPriceLkr,
          minQty: check.normalized.minQty,
          validFrom: qValidFrom,
          validUntil: qValidUntil,
          active: qActive,
          notes: qNotes,
        },
        actor
      );
      setNotice(
        `${editingQuote ? 'Updated' : 'Created'} special quotation for "${targetProduct.name}" (${currency} ${check.normalized.unitPriceLkr.toLocaleString()}).`
      );
      setQuoteModalOpen(false);
    } catch (err) {
      setQuoteModalError(toSafeUserMessage(err, 'Unable to save special quotation.'));
    } finally {
      setSavingQuote(false);
    }
  };

  const handleToggleQuoteActive = async (quote: SpecialQuotationPrice) => {
    if (!actor || !canEdit) return;
    setError(null);
    try {
      await toggleSpecialQuotationActive(quote, !quote.active, actor);
      setNotice(
        `${quote.active ? 'Deactivated' : 'Activated'} special quotation "${quote.arrangementLabel}".`
      );
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update quotation status.'));
    }
  };

  const handleConfirmDeleteQuote = async () => {
    if (!confirmDeleteQuote || !actor || !canDelete || deletingQuote) return;
    setDeletingQuote(true);
    setError(null);
    try {
      await deleteSpecialQuotationPrice(confirmDeleteQuote, actor);
      setNotice(`Deleted special quotation "${confirmDeleteQuote.arrangementLabel}".`);
      setConfirmDeleteQuote(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete special quotation.'));
    } finally {
      setDeletingQuote(false);
    }
  };

  const handleExportPricingCsv = () => {
    if (!canExport) return;
    if (activeTab === 'matrix') {
      exportToSafeCsv(
        `hioppa-product-pricing-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          'SKU',
          'Product Name',
          'Category',
          'Retail Price (LKR)',
          'Wholesale Enabled',
          'Wholesale Price (LKR)',
          'Wholesale Min Qty',
          'Bulk Enabled',
          'Bulk Tiers Summary',
          'Active Special Quotes',
        ],
        filteredProducts.map((p) => {
          const cfg = pricingMap.get(p.id);
          const tiersStr = (cfg?.bulkTiers || [])
            .map(
              (t) =>
                `${t.minQty}${t.maxQty === null ? '+' : `-${t.maxQty}`}:Rs.${t.unitPriceLkr}`
            )
            .join(' | ');
          return [
            p.sku,
            p.name,
            p.mainCategoryLabel,
            p.priceLkr,
            cfg?.wholesaleEnabled ? 'Yes' : 'No',
            cfg?.wholesaleEnabled ? cfg.wholesalePriceLkr : '',
            cfg?.wholesaleEnabled ? cfg.wholesaleMinQty : '',
            cfg?.bulkEnabled ? 'Yes' : 'No',
            tiersStr,
            specialCountByProduct.get(p.id) || 0,
          ];
        })
      );
    } else {
      exportToSafeCsv(
        `hioppa-special-quotations-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          'Quote ID',
          'SKU',
          'Product',
          'Customer / Arrangement',
          'Customer Email',
          'Customer Phone',
          'Special Unit Price (LKR)',
          'Min Qty',
          'Valid From',
          'Valid Until',
          'Active',
        ],
        filteredQuotations.map((q) => [
          q.id,
          q.productSku,
          q.productName,
          q.arrangementLabel || q.customerName,
          q.customerEmail || '',
          q.customerPhone || '',
          q.unitPriceLkr,
          q.minQty,
          q.validFrom || '',
          q.validUntil || '',
          q.active ? 'Active' : 'Inactive',
        ])
      );
    }
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/50 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#81c784] text-[#1b5e20]'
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
              setError(null);
              setNotice(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Privacy & Separation Governance Banner */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1b5e20] shrink-0 mt-0.5" />
        <div className="text-xs text-[#4a554a] leading-relaxed space-y-1">
          <div className="font-extrabold text-[#171c18] flex items-center gap-2">
            <span>Separated Four-Tier Pricing Architecture</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
              <Lock className="w-3 h-3" /> Private B2B Storage
            </span>
          </div>
          <p>
            <strong>Retail Price</strong> powers the public storefront &amp; checkout and is edited only in the Products Catalog.{' '}
            <strong>Wholesale Pricing</strong>, <strong>Bulk Quantity Tiers</strong>, and{' '}
            <strong>Special Customer Quotations</strong> are stored privately in protected Firestore collections, never exposed to public shoppers, never calculated from cost multipliers, and audited on every update.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d]">
            Retail Catalog SKUs
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.totalSkus}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Public retail baseline preserved</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Wholesale Enabled
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.wholesaleEnabled}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">SKUs with active B2B min qty rates</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
            Bulk Tiers Configured
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.bulkEnabled}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Owner-defined volume brackets</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Active Special Quotes
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.activeSpecials}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Customer-specific private rates</p>
        </div>
      </div>

      {/* Mode Tabs + Toolbar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'matrix'
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Retail · Wholesale · Bulk Matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('special')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'special'
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Special Quotations ({specialQuotations.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <button
                type="button"
                onClick={handleExportPricingCsv}
                className="px-3.5 py-2 rounded-xl border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-xs font-bold text-[#171c18] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#1b5e20]" />
                <span>Export CSV</span>
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => openQuoteModal()}
                className="px-4 py-2 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Special Quote</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-1">
            <Search className="w-4 h-4 text-[#717a6d] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'matrix'
                  ? 'Search product name, SKU, or brand...'
                  : 'Search customer, arrangement, SKU, or product...'
              }
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          {activeTab === 'matrix' ? (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={matrixFilter}
                onChange={(e) => setMatrixFilter(e.target.value as MatrixFilter)}
                className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Pricing Configurations</option>
                <option value="wholesale_on">Wholesale Enabled</option>
                <option value="bulk_on">Bulk Tiers Active</option>
                <option value="has_special">Has Active Special Quotes</option>
                <option value="retail_only">Retail Only (No B2B Tiers)</option>
              </select>
            </>
          ) : (
            <select
              value={specialFilter}
              onChange={(e) => setSpecialFilter(e.target.value as SpecialFilter)}
              className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Special Quotations</option>
              <option value="active">Active &amp; Within Dates</option>
              <option value="inactive">Disabled / Paused</option>
              <option value="expired">Expired Quotations</option>
            </select>
          )}
        </div>
      </div>

      {/* TAB 1: Product Pricing Matrix */}
      {activeTab === 'matrix' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d]">
                  <th className="py-3 px-4">Product &amp; SKU</th>
                  <th className="py-3 px-4">Retail Price (Public)</th>
                  <th className="py-3 px-4">Wholesale Rate</th>
                  <th className="py-3 px-4">Bulk Quantity Tiers</th>
                  <th className="py-3 px-4">Special Quotes</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6] text-xs">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#717a6d]">
                      No products match your pricing search filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => {
                    const cfg = pricingMap.get(product.id);
                    const specialCount = specialCountByProduct.get(product.id) || 0;
                    const sortedTiers = [...(cfg?.bulkTiers || [])].sort(
                      (a, b) => a.minQty - b.minQty
                    );

                    return (
                      <tr key={product.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-[#171c18]">{product.name}</div>
                          <div className="text-[11px] text-[#717a6d] font-mono">
                            {product.sku} &bull; {product.mainCategoryLabel}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-[#171c18] tabular-nums">
                            {currency} {product.priceLkr.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-[#717a6d]">Storefront Retail</div>
                        </td>
                        <td className="py-3.5 px-4">
                          {cfg?.wholesaleEnabled ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                                Enabled &bull; {currency} {cfg.wholesalePriceLkr.toLocaleString()}
                              </span>
                              <div className="text-[10px] text-[#4a554a]">
                                Min qty: {cfg.wholesaleMinQty} units
                              </div>
                            </div>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded bg-[#f5f7f5] text-[#717a6d] text-[10px] font-bold uppercase">
                              Disabled
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {cfg?.bulkEnabled && sortedTiers.length > 0 ? (
                            <div className="space-y-1">
                              {sortedTiers.slice(0, 3).map((tier) => (
                                <div
                                  key={tier.id}
                                  className="text-[11px] font-semibold text-[#171c18] tabular-nums"
                                >
                                  <span className="text-[#388e3c] font-bold">
                                    {tier.minQty}
                                    {tier.maxQty === null ? '+' : `–${tier.maxQty}`}:
                                  </span>{' '}
                                  {currency} {tier.unitPriceLkr.toLocaleString()}
                                </div>
                              ))}
                              {sortedTiers.length > 3 && (
                                <div className="text-[10px] text-[#717a6d]">
                                  +{sortedTiers.length - 3} more tiers
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#717a6d]">Not Configured</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {specialCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery(product.sku);
                                setActiveTab('special');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e8f5e9] border border-[#81c784]/60 text-[#1b5e20] text-[10px] font-extrabold uppercase hover:bg-[#dcedc8]"
                            >
                              <Tag className="w-3 h-3" />
                              <span>{specialCount} Active</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#717a6d]">None</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(canEdit || canCreate) && (
                              <button
                                type="button"
                                onClick={() => openProductPricingModal(product)}
                                className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[11px] font-bold text-[#171c18] inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3 h-3 text-[#1b5e20]" />
                                <span>Wholesale / Bulk</span>
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => openQuoteModal(undefined, product)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[11px] font-bold text-[#1b5e20] inline-flex items-center gap-1"
                                title="Create Special Quotation for this SKU"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Quote</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Special Quotation Pricing */}
      {activeTab === 'special' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d]">
                  <th className="py-3 px-4">Customer / Arrangement</th>
                  <th className="py-3 px-4">Product SKU</th>
                  <th className="py-3 px-4">Special Price vs Retail</th>
                  <th className="py-3 px-4">Min Qty &amp; Validity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6] text-xs">
                {filteredQuotations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#717a6d]">
                      No special quotation agreements found matching your filter.
                    </td>
                  </tr>
                ) : (
                  filteredQuotations.map((quote) => {
                    const productRef = products.find((p) => p.id === quote.productId);
                    const validity = isSpecialQuotationCurrentlyValid(quote);
                    const today = new Date().toISOString().slice(0, 10);
                    const isExpired = Boolean(quote.validUntil && quote.validUntil < today);

                    return (
                      <tr key={quote.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-[#171c18] flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#1b5e20]" />
                            <span>{quote.arrangementLabel || quote.customerName}</span>
                          </div>
                          <div className="text-[11px] text-[#4a554a]">
                            {quote.customerName}
                            {quote.customerEmail ? ` • ${quote.customerEmail}` : ''}
                            {quote.customerPhone ? ` • ${quote.customerPhone}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#171c18]">{quote.productName}</div>
                          <div className="text-[10px] font-mono text-[#717a6d]">{quote.productSku}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-[#1b5e20] tabular-nums">
                            {currency} {quote.unitPriceLkr.toLocaleString()}
                          </div>
                          {productRef && (
                            <div className="text-[10px] text-[#717a6d]">
                              Retail: {currency} {productRef.priceLkr.toLocaleString()}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#171c18]">
                            Min {quote.minQty} unit{quote.minQty === 1 ? '' : 's'}
                          </div>
                          <div className="text-[10px] text-[#717a6d]">
                            {quote.validFrom || quote.validUntil
                              ? `${quote.validFrom || 'Now'} → ${quote.validUntil || 'Open'}`
                              : 'No expiry limit'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {validity.valid ? (
                            <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                              Active
                            </span>
                          ) : !quote.active ? (
                            <span className="px-2 py-0.5 rounded bg-[#f5f7f5] text-[#717a6d] text-[10px] font-bold uppercase">
                              Inactive
                            </span>
                          ) : isExpired ? (
                            <span className="px-2 py-0.5 rounded bg-[#ffdad6]/70 text-[#93000a] text-[10px] font-extrabold uppercase">
                              Expired
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-extrabold uppercase">
                              Scheduled
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleQuoteActive(quote)}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[11px] font-bold"
                                >
                                  {quote.active ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openQuoteModal(quote)}
                                  className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#1b5e20]"
                                  title="Edit special quotation"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQuote(quote)}
                                className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#ffdad6]/40 text-[#ba1a1a]"
                                title="Delete special quotation"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Wholesale & Bulk Pricing Configurator */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setEditingProduct(null)} />
          <form
            onSubmit={handleSaveProductPricing}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Configure Wholesale &amp; Bulk Tiers
                </h3>
                <p className="text-xs text-[#4a554a]">
                  {editingProduct.name} ({editingProduct.sku})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 text-xs font-semibold text-[#93000a] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            {/* Retail Reference Strip */}
            <div className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d]">
                  Protected Public Retail Price
                </div>
                <div className="text-sm font-extrabold text-[#171c18] tabular-nums">
                  {currency} {editingProduct.priceLkr.toLocaleString()}
                </div>
              </div>
              <Link
                href={role === 'owner' ? '/owner/products' : '/director/products'}
                className="text-[11px] font-bold text-[#1b5e20] hover:underline"
              >
                Edit Retail Price in Products Catalog &rarr;
              </Link>
            </div>

            {/* Wholesale Pricing Box */}
            <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18] flex items-center gap-1.5">
                    <BadgePercent className="w-4 h-4 text-[#1b5e20]" />
                    <span>Wholesale Pricing</span>
                  </h4>
                  <p className="text-[11px] text-[#717a6d]">
                    Private B2B per-unit selling price with minimum qualifying quantity.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#171c18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wEnabled}
                    onChange={(e) => setWEnabled(e.target.checked)}
                    className="rounded border-[#e6ebe6] text-[#1b5e20] focus:ring-[#1b5e20]"
                  />
                  <span>Enable Wholesale</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">
                    Wholesale Unit Price ({currency}) {wEnabled ? '*' : ''}
                  </label>
                  <input
                    type="number"
                    min={wEnabled ? 1 : 0}
                    value={wPrice}
                    onChange={(e) => setWPrice(e.target.value)}
                    placeholder="Enter Owner-defined unit price"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Minimum Wholesale Order Qty *</label>
                  <input
                    type="number"
                    min={1}
                    value={wMinQty}
                    onChange={(e) => setWMinQty(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>
            </div>

            {/* Bulk Quantity Tiers Box */}
            <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18] flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#1b5e20]" />
                    <span>Bulk Quantity Tiers</span>
                  </h4>
                  <p className="text-[11px] text-[#717a6d]">
                    Define exact quantity brackets and unit prices manually. Overlapping brackets are blocked.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#171c18] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bEnabled}
                      onChange={(e) => setBEnabled(e.target.checked)}
                      className="rounded border-[#e6ebe6] text-[#1b5e20] focus:ring-[#1b5e20]"
                    />
                    <span>Enable Bulk Tiers</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddBulkTierRow}
                    disabled={bTiers.length >= 20}
                    className="px-3 py-1.5 rounded-lg bg-[#e8f5e9] hover:bg-[#dcedc8] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Tier</span>
                  </button>
                </div>
              </div>

              {bTiers.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-dashed border-[#cfd8cf] text-center text-xs text-[#717a6d]">
                  No bulk pricing tiers defined for this product. Click &ldquo;Add Tier&rdquo; to enter quantity brackets and unit prices.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2 text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d] px-1">
                    <span className="col-span-3">Min Qty *</span>
                    <span className="col-span-3">Max Qty (Optional)</span>
                    <span className="col-span-3">Unit Price ({currency}) *</span>
                    <span className="col-span-2">Label</span>
                    <span className="col-span-1 text-right">Del</span>
                  </div>
                  {bTiers.map((row, idx) => (
                    <div key={row.id} className="grid grid-cols-12 gap-2 items-center text-xs">
                      <input
                        type="number"
                        min={1}
                        required
                        value={row.minQty}
                        onChange={(e) =>
                          setBTiers((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, minQty: e.target.value } : r))
                          )
                        }
                        className="col-span-3 h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      />
                      <input
                        type="number"
                        min={1}
                        value={row.maxQty}
                        placeholder="Open (+)"
                        onChange={(e) =>
                          setBTiers((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, maxQty: e.target.value } : r))
                          )
                        }
                        className="col-span-3 h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      />
                      <input
                        type="number"
                        min={1}
                        required
                        value={row.unitPriceLkr}
                        placeholder="Price"
                        onChange={(e) =>
                          setBTiers((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, unitPriceLkr: e.target.value } : r
                            )
                          )
                        }
                        className="col-span-3 h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      />
                      <input
                        type="text"
                        value={row.label}
                        placeholder="Optional"
                        onChange={(e) =>
                          setBTiers((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                          )
                        }
                        className="col-span-2 h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                      />
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => setBTiers((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!liveBulkPreviewValidation.valid && (
                <div className="p-2.5 rounded-lg bg-[#ffdad6]/40 border border-[#ba1a1a]/30 text-[11px] font-semibold text-[#93000a] space-y-0.5">
                  {liveBulkPreviewValidation.errors.map((errMsg, idx) => (
                    <div key={idx}>{errMsg}</div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Internal Pricing Notes</label>
              <input
                value={pricingNotes}
                onChange={(e) => setPricingNotes(e.target.value)}
                placeholder="Optional note on wholesale MOQ or distributor conditions..."
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPricing}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {savingPricing ? 'Saving Pricing...' : 'Save Pricing Configuration'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create / Edit Special Quotation Price */}
      {quoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setQuoteModalOpen(false)} />
          <form
            onSubmit={handleSaveSpecialQuotation}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {editingQuote ? 'Edit Special Quotation Price' : 'New Special Quotation Price'}
                </h3>
                <p className="text-xs text-[#4a554a]">
                  Private negotiated price restricted to authorized order workflows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quoteModalError && (
              <div className="p-3 rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 text-xs font-semibold text-[#93000a] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{quoteModalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Product SKU *</label>
                <select
                  value={qProductId}
                  onChange={(e) => setQProductId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku} — Retail {currency} {p.priceLkr.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              {customers.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Link CRM Customer (Optional)</label>
                  <select
                    value={qCustomerId}
                    onChange={(e) => handleSelectCrmCustomer(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="">Custom Customer / Unlinked Arrangement</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone || c.email || c.district})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold block mb-1">Customer / Account Name *</label>
                <input
                  required
                  value={qCustomerName}
                  onChange={(e) => setQCustomerName(e.target.value)}
                  placeholder="e.g., Kandy Seoul Salon"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Arrangement Label *</label>
                <input
                  required
                  value={qArrangementLabel}
                  onChange={(e) => setQArrangementLabel(e.target.value)}
                  placeholder="e.g., VIP Partner Rate Q4"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Customer Phone (Optional Lock)</label>
                <input
                  value={qCustomerPhone}
                  onChange={(e) => setQCustomerPhone(e.target.value)}
                  placeholder="+94 77 ..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Customer Email (Optional Lock)</label>
                <input
                  type="email"
                  value={qCustomerEmail}
                  onChange={(e) => setQCustomerEmail(e.target.value)}
                  placeholder="partner@business.lk"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Special Unit Price ({currency}) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={qUnitPrice}
                  onChange={(e) => setQUnitPrice(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Minimum Order Qty *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={qMinQty}
                  onChange={(e) => setQMinQty(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Valid From (Optional)</label>
                <input
                  type="date"
                  value={qValidFrom}
                  onChange={(e) => setQValidFrom(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Valid Until (Optional)</label>
                <input
                  type="date"
                  value={qValidUntil}
                  onChange={(e) => setQValidUntil(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 font-bold text-[#171c18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qActive}
                    onChange={(e) => setQActive(e.target.checked)}
                    className="rounded border-[#e6ebe6] text-[#1b5e20] focus:ring-[#1b5e20]"
                  />
                  <span>Active (Eligible for authorized order selection within validity dates)</span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Notes</label>
                <input
                  value={qNotes}
                  onChange={(e) => setQNotes(e.target.value)}
                  placeholder="Optional agreement notes or approval reference..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQuote}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {savingQuote ? 'Saving Quotation...' : editingQuote ? 'Save Special Quote' : 'Create Special Quote'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Special Quotation */}
      {confirmDeleteQuote && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setConfirmDeleteQuote(null)}
          />
          <div className="relative z-10 bg-white rounded-2xl border border-[#ba1a1a]/30 shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">
              Delete Special Quotation Price?
            </h3>
            <p className="text-xs text-[#4a554a]">
              Removing{' '}
              <strong className="text-[#171c18]">
                {confirmDeleteQuote.arrangementLabel}
              </strong>{' '}
              for <strong>{confirmDeleteQuote.productName}</strong> will not modify past completed orders, which retain their recorded price snapshots.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteQuote(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingQuote}
                onClick={() => void handleConfirmDeleteQuote()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {deletingQuote ? 'Deleting...' : 'Delete Quote'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
