'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  BadgePercent,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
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
import { StoreImage } from '@/components/StoreImage';
import { useAdminAuth } from '@/lib/admin-auth';
import { exportToSafeCsv, ManagementActor } from '@/lib/management-service';
import {
  deleteSpecialQuotationPrice,
  saveProductPricingConfig,
  saveSpecialQuotationPrice,
  toggleSpecialQuotationActive,
} from '@/lib/pricing-service';
import {
  computeProductFivePriceSummary,
  formatPricingTypeLabel,
  isSpecialPriceCurrentlyValid,
  isSpecialQuotationCurrentlyValid,
  resolveAuthorizedProductUnitPrice,
  validateBulkTiers,
  validateQuotationReferenceConfig,
  validateSpecialPriceConfig,
  validateSpecialQuotationInput,
  validateVariantPricingOverrides,
  validateWholesaleConfig,
} from '@/lib/pricing-utils';
import { toSafeUserMessage } from '@/lib/security';
import {
  BulkPriceTier,
  CustomerClassification,
  CustomerRecord,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
  VariantPricingOverride,
} from '@/lib/types';
import {
  getProductListingPriceSummary,
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
} from '@/lib/variations';

type PricingTab = 'matrix' | 'special';
type MatrixFilter =
  | 'all'
  | 'wholesale_on'
  | 'bulk_on'
  | 'special_on'
  | 'quotation_on'
  | 'has_overrides'
  | 'retail_only';
type SpecialFilter = 'all' | 'active' | 'inactive' | 'expired';

interface BulkTierDraftRow {
  id: string;
  label: string;
  minQty: string;
  maxQty: string;
  unitPriceLkr: string;
}

interface VariantOverrideDraft {
  enabled: boolean;
  expanded: boolean;
  wholesaleEnabled: boolean;
  wholesalePriceLkr: string;
  wholesaleMinQty: string;
  bulkEnabled: boolean;
  bulkTiers: BulkTierDraftRow[];
  specialPriceEnabled: boolean;
  specialPriceLkr: string;
  specialPriceStartDate: string;
  specialPriceEndDate: string;
  specialPriceLabel: string;
  quotationEnabled: boolean;
  quotationPriceLkr: string;
  quotationNotes: string;
}

const ITEMS_PER_PAGE = 15;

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
  const { products, categories, brands, websiteSettings } = useCms();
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
  const [brandFilter, setBrandFilter] = useState('all');
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>('all');
  const [specialFilter, setSpecialFilter] = useState<SpecialFilter>('all');
  const [matrixPage, setMatrixPage] = useState(1);
  const [specialPage, setSpecialPage] = useState(1);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 5-Tier Product Configurator Modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [wEnabled, setWEnabled] = useState(false);
  const [wPrice, setWPrice] = useState('');
  const [wMinQty, setWMinQty] = useState('10');
  const [bEnabled, setBEnabled] = useState(false);
  const [bTiers, setBTiers] = useState<BulkTierDraftRow[]>([]);
  const [sEnabled, setSEnabled] = useState(false);
  const [sPrice, setSPrice] = useState('');
  const [sStartDate, setSStartDate] = useState('');
  const [sEndDate, setSEndDate] = useState('');
  const [sLabel, setSLabel] = useState('');
  const [qRefEnabled, setQRefEnabled] = useState(false);
  const [qRefPrice, setQRefPrice] = useState('');
  const [qRefNotes, setQRefNotes] = useState('');
  const [varOverridesDraft, setVarOverridesDraft] = useState<Record<string, VariantOverrideDraft>>({});
  const [showVariationOverrides, setShowVariationOverrides] = useState(false);
  const [pricingNotes, setPricingNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pendingDeactivationConfirm, setPendingDeactivationConfirm] = useState<string[] | null>(null);

  // Simulator state inside 5-Tier Modal
  const [simQty, setSimQty] = useState('10');
  const [simCustClass, setSimCustClass] = useState<CustomerClassification>('retail');
  const [simVariantId, setSimVariantId] = useState('');

  // Customer Special Quotation Modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<SpecialQuotationPrice | null>(null);
  const [qProductId, setQProductId] = useState('');
  const [qVariantId, setQVariantId] = useState('');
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

  // Confirmation modals
  const [confirmToggleQuote, setConfirmToggleQuote] = useState<SpecialQuotationPrice | null>(null);
  const [togglingQuote, setTogglingQuote] = useState(false);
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
    const activeSpecialPrices = productPricingConfigs.filter(
      (c) => isSpecialPriceCurrentlyValid(c).valid
    ).length;
    const activeQuotationRefs = productPricingConfigs.filter(
      (c) => c.quotationEnabled && (c.quotationPriceLkr || 0) > 0
    ).length;
    const activeSpecialQuotes = specialQuotations.filter(
      (q) => isSpecialQuotationCurrentlyValid(q).valid
    ).length;
    return {
      totalSkus: products.length,
      wholesaleEnabled,
      bulkEnabled,
      activeSpecialPrices,
      activeQuotationTotal: activeSpecialQuotes + activeQuotationRefs,
      activeSpecialQuotes,
      activeQuotationRefs,
    };
  }, [productPricingConfigs, products.length, specialQuotations]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.mainCategory !== categoryFilter) return false;
      if (brandFilter !== 'all' && p.brandSlug !== brandFilter && p.brand !== brandFilter) {
        return false;
      }
      const cfg = pricingMap.get(p.id);
      const summary = computeProductFivePriceSummary(p, cfg, specialQuotations);
      const hasAnyQuote = summary.quotationRefActive || summary.customerQuotesCount > 0;
      const hasSpecialCfg = Boolean(cfg?.specialPriceEnabled && (cfg.specialPriceLkr || 0) > 0);
      const hasOverrides = summary.variantOverrideCount > 0;

      if (matrixFilter === 'wholesale_on' && !summary.wholesaleActive) return false;
      if (matrixFilter === 'bulk_on' && !summary.bulkActive) return false;
      if (matrixFilter === 'special_on' && !hasSpecialCfg) return false;
      if (matrixFilter === 'quotation_on' && !hasAnyQuote) return false;
      if (matrixFilter === 'has_overrides' && !hasOverrides) return false;
      if (
        matrixFilter === 'retail_only' &&
        (summary.wholesaleActive || summary.bulkActive || hasSpecialCfg || hasAnyQuote)
      ) {
        return false;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [
    brandFilter,
    categoryFilter,
    matrixFilter,
    pricingMap,
    products,
    searchQuery,
    specialQuotations,
  ]);

  const totalMatrixPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const safeMatrixPage = Math.min(matrixPage, totalMatrixPages);
  const paginatedProducts = useMemo(() => {
    const start = (safeMatrixPage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredProducts, safeMatrixPage]);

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
        (item.variantLabel || '').toLowerCase().includes(q) ||
        (item.customerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, specialFilter, specialQuotations]);

  const totalSpecialPages = Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE));
  const safeSpecialPage = Math.min(specialPage, totalSpecialPages);
  const paginatedQuotations = useMemo(() => {
    const start = (safeSpecialPage - 1) * ITEMS_PER_PAGE;
    return filteredQuotations.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredQuotations, safeSpecialPage]);

  const selectedQuoteProduct = useMemo(
    () => products.find((p) => p.id === qProductId) || null,
    [products, qProductId]
  );

  const openProductPricingModal = (product: Product) => {
    const existing = pricingMap.get(product.id);
    setEditingProduct(product);
    setWEnabled(Boolean(existing?.wholesaleEnabled));
    setWPrice(existing && existing.wholesalePriceLkr > 0 ? String(existing.wholesalePriceLkr) : '');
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
    setSEnabled(Boolean(existing?.specialPriceEnabled));
    setSPrice(
      existing && (existing.specialPriceLkr || 0) > 0 ? String(existing.specialPriceLkr) : ''
    );
    setSStartDate(existing?.specialPriceStartDate || '');
    setSEndDate(existing?.specialPriceEndDate || '');
    setSLabel(existing?.specialPriceLabel || '');
    setQRefEnabled(Boolean(existing?.quotationEnabled));
    setQRefPrice(
      existing && (existing.quotationPriceLkr || 0) > 0 ? String(existing.quotationPriceLkr) : ''
    );
    setQRefNotes(existing?.quotationNotes || '');
    setPricingNotes(existing?.notes || '');

    const draftMap: Record<string, VariantOverrideDraft> = {};
    const productVariants = product.variants || [];
    for (const v of productVariants) {
      const ov = existing?.variantOverrides?.[v.id];
      draftMap[v.id] = {
        enabled: Boolean(ov),
        expanded: Boolean(ov),
        wholesaleEnabled: Boolean(ov?.wholesaleEnabled),
        wholesalePriceLkr:
          ov?.wholesalePriceLkr && ov.wholesalePriceLkr > 0 ? String(ov.wholesalePriceLkr) : '',
        wholesaleMinQty: String(ov?.wholesaleMinQty || existing?.wholesaleMinQty || 10),
        bulkEnabled: Boolean(ov?.bulkEnabled),
        bulkTiers: (ov?.bulkTiers || []).map((t) => ({
          id: t.id,
          label: t.label || '',
          minQty: String(t.minQty),
          maxQty: t.maxQty === null || t.maxQty === undefined ? '' : String(t.maxQty),
          unitPriceLkr: String(t.unitPriceLkr),
        })),
        specialPriceEnabled: Boolean(ov?.specialPriceEnabled),
        specialPriceLkr:
          ov?.specialPriceLkr && ov.specialPriceLkr > 0 ? String(ov.specialPriceLkr) : '',
        specialPriceStartDate: ov?.specialPriceStartDate || '',
        specialPriceEndDate: ov?.specialPriceEndDate || '',
        specialPriceLabel: ov?.specialPriceLabel || '',
        quotationEnabled: Boolean(ov?.quotationEnabled),
        quotationPriceLkr:
          ov?.quotationPriceLkr && ov.quotationPriceLkr > 0 ? String(ov.quotationPriceLkr) : '',
        quotationNotes: ov?.quotationNotes || '',
      };
    }
    setVarOverridesDraft(draftMap);
    setShowVariationOverrides(Boolean(existing?.variantOverrides && Object.keys(existing.variantOverrides).length > 0));
    setSimQty('10');
    setSimCustClass('wholesale');
    setSimVariantId(
      hasVariationsEnabled(product)
        ? productVariants.find((v) => v.active !== false)?.id || productVariants[0]?.id || ''
        : ''
    );
    setPendingDeactivationConfirm(null);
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

  const updateVariantDraft = (
    variantId: string,
    updater: (prev: VariantOverrideDraft) => VariantOverrideDraft
  ) => {
    setVarOverridesDraft((prev) => {
      const current = prev[variantId];
      if (!current) return prev;
      return { ...prev, [variantId]: updater(current) };
    });
  };

  const buildVariantOverridesPayload = (): Record<string, VariantPricingOverride> => {
    const out: Record<string, VariantPricingOverride> = {};
    for (const [varId, draft] of Object.entries(varOverridesDraft)) {
      if (!draft.enabled) continue;
      out[varId] = {
        wholesaleEnabled: draft.wholesaleEnabled,
        wholesalePriceLkr: draft.wholesalePriceLkr.trim() === '' ? 0 : Number(draft.wholesalePriceLkr),
        wholesaleMinQty: draft.wholesaleMinQty.trim() === '' ? 1 : Number(draft.wholesaleMinQty),
        bulkEnabled: draft.bulkEnabled,
        bulkTiers: draft.bulkTiers.map((t) => ({
          id: t.id,
          label: t.label.trim(),
          minQty: Number(t.minQty),
          maxQty: t.maxQty.trim() === '' ? null : Number(t.maxQty),
          unitPriceLkr: Number(t.unitPriceLkr),
        })),
        specialPriceEnabled: draft.specialPriceEnabled,
        specialPriceLkr: draft.specialPriceLkr.trim() === '' ? 0 : Number(draft.specialPriceLkr),
        specialPriceStartDate: draft.specialPriceStartDate || undefined,
        specialPriceEndDate: draft.specialPriceEndDate || undefined,
        specialPriceLabel: draft.specialPriceLabel || undefined,
        quotationEnabled: draft.quotationEnabled,
        quotationPriceLkr: draft.quotationPriceLkr.trim() === '' ? 0 : Number(draft.quotationPriceLkr),
        quotationNotes: draft.quotationNotes || undefined,
      };
    }
    return out;
  };

  const liveBulkPreviewValidation = useMemo(() => {
    if (!editingProduct) {
      return { valid: true, errors: [] as string[], normalizedTiers: [] as BulkPriceTier[] };
    }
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

  const liveModalSimulation = useMemo(() => {
    if (!editingProduct) return null;
    const qty = Math.max(1, Math.round(Number(simQty) || 1));
    const draftCfg: ProductPricingConfig = {
      id: editingProduct.id,
      productId: editingProduct.id,
      productSku: editingProduct.sku,
      productName: editingProduct.name,
      wholesaleEnabled: wEnabled,
      wholesalePriceLkr: wPrice.trim() === '' ? 0 : Number(wPrice),
      wholesaleMinQty: wMinQty.trim() === '' ? 1 : Number(wMinQty),
      bulkEnabled: bEnabled,
      bulkTiers: bTiers.map((row) => ({
        id: row.id,
        label: row.label.trim(),
        minQty: Number(row.minQty) || 1,
        maxQty: row.maxQty.trim() === '' ? null : Number(row.maxQty),
        unitPriceLkr: Number(row.unitPriceLkr) || 0,
      })),
      specialPriceEnabled: sEnabled,
      specialPriceLkr: sPrice.trim() === '' ? 0 : Number(sPrice),
      specialPriceStartDate: sStartDate || undefined,
      specialPriceEndDate: sEndDate || undefined,
      specialPriceLabel: sLabel || undefined,
      quotationEnabled: qRefEnabled,
      quotationPriceLkr: qRefPrice.trim() === '' ? 0 : Number(qRefPrice),
      quotationNotes: qRefNotes || undefined,
      variantOverrides: (() => {
        const out: Record<string, VariantPricingOverride> = {};
        for (const [varId, draft] of Object.entries(varOverridesDraft)) {
          if (!draft.enabled) continue;
          out[varId] = {
            wholesaleEnabled: draft.wholesaleEnabled,
            wholesalePriceLkr:
              draft.wholesalePriceLkr.trim() === '' ? 0 : Number(draft.wholesalePriceLkr),
            wholesaleMinQty:
              draft.wholesaleMinQty.trim() === '' ? 1 : Number(draft.wholesaleMinQty),
            bulkEnabled: draft.bulkEnabled,
            bulkTiers: draft.bulkTiers.map((t) => ({
              id: t.id,
              label: t.label.trim(),
              minQty: Number(t.minQty) || 1,
              maxQty: t.maxQty.trim() === '' ? null : Number(t.maxQty),
              unitPriceLkr: Number(t.unitPriceLkr) || 0,
            })),
            specialPriceEnabled: draft.specialPriceEnabled,
            specialPriceLkr:
              draft.specialPriceLkr.trim() === '' ? 0 : Number(draft.specialPriceLkr),
            specialPriceStartDate: draft.specialPriceStartDate || undefined,
            specialPriceEndDate: draft.specialPriceEndDate || undefined,
            specialPriceLabel: draft.specialPriceLabel || undefined,
            quotationEnabled: draft.quotationEnabled,
            quotationPriceLkr:
              draft.quotationPriceLkr.trim() === '' ? 0 : Number(draft.quotationPriceLkr),
            quotationNotes: draft.quotationNotes || undefined,
          };
        }
        return out;
      })(),
    };

    return resolveAuthorizedProductUnitPrice({
      product: editingProduct,
      productPricing: draftCfg,
      requestedPricingType: 'auto',
      quantity: qty,
      variantId: simVariantId || undefined,
      customerClassification: simCustClass,
      allowNonRetailPrices: true,
    });
  }, [
    bEnabled,
    bTiers,
    editingProduct,
    qRefEnabled,
    qRefNotes,
    qRefPrice,
    sEnabled,
    sEndDate,
    sLabel,
    sPrice,
    sStartDate,
    simCustClass,
    simQty,
    simVariantId,
    varOverridesDraft,
    wEnabled,
    wMinQty,
    wPrice,
  ]);

  const handleSaveProductPricing = async (e: React.FormEvent, bypassConfirm = false) => {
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

    const parsedSpecial = validateSpecialPriceConfig({
      specialPriceEnabled: sEnabled,
      specialPriceLkr: sPrice.trim() === '' ? 0 : Number(sPrice),
      specialPriceStartDate: sStartDate,
      specialPriceEndDate: sEndDate,
      specialPriceLabel: sLabel,
    });
    if (!parsedSpecial.valid) {
      setModalError(parsedSpecial.errors[0]);
      return;
    }

    const parsedQuotation = validateQuotationReferenceConfig({
      quotationEnabled: qRefEnabled,
      quotationPriceLkr: qRefPrice.trim() === '' ? 0 : Number(qRefPrice),
      quotationNotes: qRefNotes,
    });
    if (!parsedQuotation.valid) {
      setModalError(parsedQuotation.errors[0]);
      return;
    }

    const rawOverrides = buildVariantOverridesPayload();
    const parsedOverrides = validateVariantPricingOverrides(rawOverrides);
    if (!parsedOverrides.valid) {
      setModalError(parsedOverrides.errors[0]);
      return;
    }

    // Confirm before deactivating any previously active tier
    if (!bypassConfirm) {
      const existing = pricingMap.get(editingProduct.id);
      const deactivated: string[] = [];
      if (existing?.wholesaleEnabled && !wEnabled) deactivated.push('Wholesale Pricing');
      if (existing?.bulkEnabled && !bEnabled) deactivated.push('Bulk Quantity Tiers');
      if (existing?.specialPriceEnabled && !sEnabled) deactivated.push('Special Promotional Price');
      if (existing?.quotationEnabled && !qRefEnabled) {
        deactivated.push('Special Quotation Reference Price');
      }
      if (deactivated.length > 0) {
        setPendingDeactivationConfirm(deactivated);
        return;
      }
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
          specialPriceEnabled: parsedSpecial.normalized.specialPriceEnabled,
          specialPriceLkr: parsedSpecial.normalized.specialPriceLkr,
          specialPriceStartDate: parsedSpecial.normalized.specialPriceStartDate,
          specialPriceEndDate: parsedSpecial.normalized.specialPriceEndDate,
          specialPriceLabel: parsedSpecial.normalized.specialPriceLabel,
          quotationEnabled: parsedQuotation.normalized.quotationEnabled,
          quotationPriceLkr: parsedQuotation.normalized.quotationPriceLkr,
          quotationNotes: parsedQuotation.normalized.quotationNotes,
          variantOverrides: parsedOverrides.normalizedOverrides,
          notes: pricingNotes,
        },
        actor
      );
      setNotice(
        `Saved 5-tier pricing for "${editingProduct.name}". Storefront Retail Price (${currency} ${editingProduct.priceLkr.toLocaleString()}) remains unchanged.`
      );
      setPendingDeactivationConfirm(null);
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
    setQVariantId(quote?.variantId || '');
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

    const matchedVariant =
      qVariantId && targetProduct.variants
        ? targetProduct.variants.find((v) => v.id === qVariantId)
        : undefined;

    const check = validateSpecialQuotationInput({
      productId: targetProduct.id,
      variantId: matchedVariant?.id || undefined,
      variantLabel: matchedVariant ? getVariantDisplayLabel(matchedVariant) : undefined,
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
          variantId: matchedVariant?.id,
          variantLabel: matchedVariant ? getVariantDisplayLabel(matchedVariant) : undefined,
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
        `${editingQuote ? 'Updated' : 'Created'} special quotation for "${targetProduct.name}"${
          matchedVariant ? ` (${matchedVariant.label})` : ''
        } (${currency} ${check.normalized.unitPriceLkr.toLocaleString()}).`
      );
      setQuoteModalOpen(false);
    } catch (err) {
      setQuoteModalError(toSafeUserMessage(err, 'Unable to save special quotation.'));
    } finally {
      setSavingQuote(false);
    }
  };

  const handleToggleQuoteActiveConfirmed = async (quote: SpecialQuotationPrice) => {
    if (!actor || !canEdit || togglingQuote) return;
    setTogglingQuote(true);
    setError(null);
    try {
      await toggleSpecialQuotationActive(quote, !quote.active, actor);
      setNotice(
        `${quote.active ? 'Deactivated' : 'Activated'} special quotation "${quote.arrangementLabel}".`
      );
      setConfirmToggleQuote(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update quotation status.'));
    } finally {
      setTogglingQuote(false);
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
        `hioppa-5-tier-pricing-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          'SKU',
          'Product Name',
          'Brand',
          'Category',
          'Retail Price (LKR)',
          'Wholesale Enabled',
          'Wholesale Price (LKR)',
          'Wholesale Min Qty',
          'Bulk Enabled',
          'Bulk Tiers Summary',
          'Special Price Enabled',
          'Special Price (LKR)',
          'Special Price Dates',
          'Special Price Status',
          'Quotation Ref Enabled',
          'Quotation Ref Price (LKR)',
          'Active Customer Quotes',
          'Variation Overrides',
        ],
        filteredProducts.map((p) => {
          const cfg = pricingMap.get(p.id);
          const summary = computeProductFivePriceSummary(p, cfg, specialQuotations);
          const tiersStr = (cfg?.bulkTiers || [])
            .map(
              (t) =>
                `${t.minQty}${t.maxQty === null ? '+' : `-${t.maxQty}`}:Rs.${t.unitPriceLkr}`
            )
            .join(' | ');
          return [
            p.sku,
            p.name,
            p.brand,
            p.mainCategoryLabel,
            summary.retailPriceLkr,
            summary.wholesaleActive ? 'Yes' : 'No',
            summary.wholesalePriceLkr ?? '',
            summary.wholesaleActive ? summary.wholesaleMinQty : '',
            summary.bulkActive ? 'Yes' : 'No',
            tiersStr,
            cfg?.specialPriceEnabled ? 'Yes' : 'No',
            summary.specialPriceLkr ?? '',
            summary.specialPriceStartDate || summary.specialPriceEndDate
              ? `${summary.specialPriceStartDate || 'Open'} to ${summary.specialPriceEndDate || 'Open'}`
              : '',
            summary.specialStatus,
            summary.quotationRefActive ? 'Yes' : 'No',
            summary.quotationPriceLkr ?? '',
            summary.customerQuotesCount,
            summary.variantOverrideCount,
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
          'Variation',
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
          q.variantLabel || 'All Variations',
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

      {/* Privacy & 5-Tier Separation Governance Banner */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1b5e20] shrink-0 mt-0.5" />
        <div className="text-xs text-[#4a554a] leading-relaxed space-y-1">
          <div className="font-extrabold text-[#171c18] flex flex-wrap items-center gap-2">
            <span>Five-Tier Selling Price Architecture</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
              <Lock className="w-3 h-3" /> Private ERP Storage
            </span>
          </div>
          <p>
            <strong>1. Retail</strong> drives storefront checkout (edited only in Products Catalog).{' '}
            <strong>2. Wholesale</strong> (Wholesale-classified B2B accounts),{' '}
            <strong>3. Bulk Tiers</strong> (volume brackets),{' '}
            <strong>4. Special Price</strong> (date-bounded promos), and{' '}
            <strong>5. Special Quotations</strong> (reference &amp; customer-specific agreements) are managed independently, never derived from Owner purchase costs, and resolved lowest-eligible non-stacking.
          </p>
        </div>
      </div>

      {/* 5-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#717a6d]">
            1. Retail Catalog SKUs
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.totalSkus}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Public retail baseline</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
            2. Wholesale Enabled
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.wholesaleEnabled}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">B2B min qty tiers</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
            3. Bulk Tiers Active
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1 tabular-nums">
            {kpis.bulkEnabled}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Volume bracket SKUs</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
            4. Live Special Prices
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.activeSpecialPrices}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">Active promo windows</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
            5. Special Quotations
          </div>
          <div className="text-2xl font-extrabold text-[#1b5e20] mt-1 tabular-nums">
            {kpis.activeSpecialQuotes}
          </div>
          <p className="text-[11px] text-[#4a554a] mt-0.5">
            Active quotes &bull; {kpis.activeQuotationRefs} ref rates
          </p>
        </div>
      </div>

      {/* Controls & Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('matrix')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'matrix'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>5-Price Product Matrix ({products.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('special')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'special'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Customer Special Quotations ({specialQuotations.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <button
              type="button"
              onClick={handleExportPricingCsv}
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Export CSV</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => openQuoteModal()}
              className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>New Customer Quotation</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setMatrixPage(1);
              setSpecialPage(1);
            }}
            placeholder={
              activeTab === 'matrix'
                ? 'Search product name, SKU, barcode, or brand...'
                : 'Search customer, arrangement label, SKU, variation, or product...'
            }
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
          />
        </div>

        {activeTab === 'matrix' ? (
          <>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setMatrixPage(1);
              }}
              className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
            <select
              value={brandFilter}
              onChange={(e) => {
                setBrandFilter(e.target.value);
                setMatrixPage(1);
              }}
              className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              value={matrixFilter}
              onChange={(e) => {
                setMatrixFilter(e.target.value as MatrixFilter);
                setMatrixPage(1);
              }}
              className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Pricing Statuses</option>
              <option value="wholesale_on">Wholesale Enabled</option>
              <option value="bulk_on">Bulk Tiers Enabled</option>
              <option value="special_on">Special Price Configured</option>
              <option value="quotation_on">Has Special Quote / Ref</option>
              <option value="has_overrides">Has Variation Overrides</option>
              <option value="retail_only">Retail Only</option>
            </select>
          </>
        ) : (
          <select
            value={specialFilter}
            onChange={(e) => {
              setSpecialFilter(e.target.value as SpecialFilter);
              setSpecialPage(1);
            }}
            className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
          >
            <option value="all">All Agreements</option>
            <option value="active">Currently Valid &amp; Active</option>
            <option value="inactive">Paused / Inactive</option>
            <option value="expired">Expired</option>
          </select>
        )}
      </div>

      {/* TAB 1: UNIFIED 5-PRICE PRODUCT MATRIX */}
      {activeTab === 'matrix' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {filteredProducts.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Tag className="w-8 h-8 text-[#81c784] mx-auto" />
              <p className="text-sm font-bold text-[#171c18]">No products match your filter</p>
              <p className="text-xs text-[#4a554a]">
                Adjust your search or category filter to inspect pricing configurations.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Product &amp; SKU</th>
                      <th className="py-3 px-4 font-extrabold">1. Retail</th>
                      <th className="py-3 px-4 font-extrabold">2. Wholesale</th>
                      <th className="py-3 px-4 font-extrabold">3. Bulk Tiers</th>
                      <th className="py-3 px-4 font-extrabold">4. Special Price</th>
                      <th className="py-3 px-4 font-extrabold">5. Special Quote</th>
                      <th className="py-3 px-4 font-extrabold">Updated</th>
                      <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {paginatedProducts.map((product) => {
                      const cfg = pricingMap.get(product.id);
                      const summary = computeProductFivePriceSummary(
                        product,
                        cfg,
                        specialQuotations
                      );
                      const listingSummary = getProductListingPriceSummary(product);
                      const variantsOn = hasVariationsEnabled(product);
                      const activeVarCount = (product.variants || []).filter(
                        (v) => v.active !== false
                      ).length;

                      return (
                        <tr key={product.id} className="hover:bg-[#f5f7f5]/60 align-top">
                          <td className="py-3 px-4 min-w-[230px]">
                            <div className="flex items-start gap-2.5">
                              <StoreImage
                                src={product.image}
                                alt={product.name}
                                className="w-10 h-10 rounded-lg object-cover border border-[#e6ebe6] bg-white shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-[#171c18] leading-snug">
                                  {product.name}
                                </div>
                                <div className="text-[11px] font-mono text-[#717a6d]">
                                  {product.sku} &bull; {product.brand}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span className="text-[10px] text-[#4a554a]">
                                    {product.mainCategoryLabel}
                                  </span>
                                  {variantsOn && activeVarCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-bold text-[#171c18]">
                                      {activeVarCount} variations
                                    </span>
                                  )}
                                  {summary.variantOverrideCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-bold text-[#1b5e20]">
                                      {summary.variantOverrideCount} override
                                      {summary.variantOverrideCount === 1 ? '' : 's'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 1. Retail */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-extrabold text-[#171c18] tabular-nums">
                              {listingSummary.hasPriceRange
                                ? `${currency} ${listingSummary.minPriceLkr.toLocaleString()} – ${listingSummary.maxPriceLkr.toLocaleString()}`
                                : `${currency} ${summary.retailPriceLkr.toLocaleString()}`}
                            </div>
                            <Link
                              href="/admin/products"
                              className="text-[10px] text-[#388e3c] hover:underline font-semibold"
                            >
                              Catalog baseline
                            </Link>
                          </td>

                          {/* 2. Wholesale */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {summary.wholesaleActive && summary.wholesalePriceLkr !== null ? (
                              <div className="space-y-0.5">
                                <div className="font-extrabold text-[#1b5e20] tabular-nums">
                                  {currency} {summary.wholesalePriceLkr.toLocaleString()}
                                </div>
                                <span className="inline-block px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold">
                                  Min {summary.wholesaleMinQty} units
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#717a6d]">Disabled</span>
                            )}
                          </td>

                          {/* 3. Bulk Tiers */}
                          <td className="py-3 px-4">
                            {summary.bulkActive && cfg ? (
                              <div className="space-y-1 min-w-[140px]">
                                {cfg.bulkTiers.slice(0, 2).map((t) => (
                                  <div
                                    key={t.id}
                                    className="text-[11px] font-semibold text-[#171c18] tabular-nums"
                                  >
                                    <span className="text-[#4a554a]">
                                      {t.minQty}
                                      {t.maxQty === null ? '+' : `–${t.maxQty}`}:
                                    </span>{' '}
                                    <span className="font-extrabold text-[#1b5e20]">
                                      {currency} {t.unitPriceLkr.toLocaleString()}
                                    </span>
                                  </div>
                                ))}
                                {cfg.bulkTiers.length > 2 && (
                                  <div className="text-[10px] text-[#388e3c] font-bold">
                                    +{cfg.bulkTiers.length - 2} more tier(s)
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#717a6d]">Disabled</span>
                            )}
                          </td>

                          {/* 4. Special Price */}
                          <td className="py-3 px-4">
                            {summary.specialPriceLkr !== null ? (
                              <div className="space-y-1 min-w-[145px]">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-extrabold text-[#1b5e20] tabular-nums">
                                    {currency} {summary.specialPriceLkr.toLocaleString()}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                      summary.specialStatus === 'active'
                                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                                        : summary.specialStatus === 'scheduled'
                                        ? 'bg-[#f5f7f5] border border-[#81c784] text-[#1b5e20]'
                                        : 'bg-[#ffdad6]/70 text-[#93000a]'
                                    }`}
                                  >
                                    {summary.specialStatus}
                                  </span>
                                </div>
                                {summary.specialPriceLabel && (
                                  <div className="text-[10px] font-semibold text-[#171c18] truncate max-w-[150px]">
                                    {summary.specialPriceLabel}
                                  </div>
                                )}
                                {(summary.specialPriceStartDate || summary.specialPriceEndDate) && (
                                  <div className="text-[10px] text-[#717a6d] font-mono">
                                    {summary.specialPriceStartDate || 'Now'} &rarr;{' '}
                                    {summary.specialPriceEndDate || 'Open'}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#717a6d]">Disabled</span>
                            )}
                          </td>

                          {/* 5. Special Quotation */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="space-y-1">
                              {summary.quotationRefActive && summary.quotationPriceLkr !== null ? (
                                <div className="font-extrabold text-[#1b5e20] tabular-nums">
                                  Ref: {currency} {summary.quotationPriceLkr.toLocaleString()}
                                </div>
                              ) : (
                                <div className="text-[11px] text-[#717a6d]">No ref rate</div>
                              )}
                              {summary.customerQuotesCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSearchQuery(product.sku);
                                    setActiveTab('special');
                                  }}
                                  className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold hover:underline"
                                >
                                  {summary.customerQuotesCount} customer quote
                                  {summary.customerQuotesCount === 1 ? '' : 's'}
                                </button>
                              ) : (
                                <div className="text-[10px] text-[#717a6d]">0 customer quotes</div>
                              )}
                            </div>
                          </td>

                          {/* Audit Stamp */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {cfg?.updatedAt ? (
                              <div className="text-[10px] text-[#4a554a]">
                                <div className="font-semibold text-[#171c18]">
                                  {String(cfg.updatedAt).slice(0, 10)}
                                </div>
                                {cfg.updatedByEmail && (
                                  <div className="text-[#717a6d] truncate max-w-[120px]">
                                    {cfg.updatedByEmail}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] text-[#717a6d]">Default Retail</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            {(canCreate || canEdit) && (
                              <button
                                type="button"
                                onClick={() => openProductPricingModal(product)}
                                className="px-2.5 py-1.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/70 hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <BadgePercent className="w-3.5 h-3.5" />
                                <span>Configure 5 Tiers</span>
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => openQuoteModal(undefined, product)}
                                className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Quote</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalMatrixPages > 1 && (
                <div className="px-4 py-3 border-t border-[#e6ebe6] bg-[#f5f7f5] flex items-center justify-between text-xs">
                  <span className="text-[#4a554a] font-semibold">
                    Showing {(safeMatrixPage - 1) * ITEMS_PER_PAGE + 1}–
                    {Math.min(safeMatrixPage * ITEMS_PER_PAGE, filteredProducts.length)} of{' '}
                    {filteredProducts.length} products
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeMatrixPage <= 1}
                      onClick={() => setMatrixPage((p) => Math.max(1, p - 1))}
                      className="h-8 px-2.5 rounded-lg border border-[#e6ebe6] bg-white disabled:opacity-40 font-bold inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="px-2 font-bold text-[#171c18]">
                      Page {safeMatrixPage} / {totalMatrixPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeMatrixPage >= totalMatrixPages}
                      onClick={() => setMatrixPage((p) => Math.min(totalMatrixPages, p + 1))}
                      className="h-8 px-2.5 rounded-lg border border-[#e6ebe6] bg-white disabled:opacity-40 font-bold inline-flex items-center gap-1"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: CUSTOMER SPECIAL QUOTATION AGREEMENTS */}
      {activeTab === 'special' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {filteredQuotations.length === 0 ? (
            <div className="py-14 text-center space-y-2.5">
              <Sparkles className="w-8 h-8 text-[#81c784] mx-auto" />
              <p className="text-sm font-bold text-[#171c18]">
                No special quotation agreements found
              </p>
              <p className="text-xs text-[#4a554a] max-w-md mx-auto">
                Create negotiated B2B or VIP product quotes with optional variation targeting, minimum order quantities, and validity dates.
              </p>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => openQuoteModal()}
                  className="mt-2 px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Customer Special Quotation</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Arrangement / Customer</th>
                      <th className="py-3 px-4 font-extrabold">Product &amp; Variation</th>
                      <th className="py-3 px-4 font-extrabold">Quoted Rate</th>
                      <th className="py-3 px-4 font-extrabold">Min Qty</th>
                      <th className="py-3 px-4 font-extrabold">Validity Window</th>
                      <th className="py-3 px-4 font-extrabold">Status</th>
                      <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {paginatedQuotations.map((quote) => {
                      const validity = isSpecialQuotationCurrentlyValid(quote);
                      return (
                        <tr key={quote.id} className="hover:bg-[#f5f7f5]/60">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#171c18]">
                              {quote.arrangementLabel || quote.customerName}
                            </div>
                            <div className="text-[11px] text-[#4a554a] flex items-center gap-1.5">
                              <Users className="w-3 h-3 text-[#388e3c]" />
                              <span>{quote.customerName}</span>
                            </div>
                            {(quote.customerEmail || quote.customerPhone) && (
                              <div className="text-[10px] text-[#717a6d] font-mono">
                                {[quote.customerPhone, quote.customerEmail]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#171c18]">{quote.productName}</div>
                            <div className="text-[11px] font-mono text-[#717a6d]">
                              {quote.productSku}
                            </div>
                            {quote.variantLabel && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold">
                                Variation: {quote.variantLabel}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-extrabold text-[#1b5e20] tabular-nums whitespace-nowrap">
                            {currency} {quote.unitPriceLkr.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 font-bold tabular-nums">{quote.minQty} units</td>
                          <td className="py-3 px-4 text-[11px] text-[#4a554a] whitespace-nowrap">
                            {quote.validFrom || quote.validUntil ? (
                              <span>
                                {quote.validFrom || 'Open'} &rarr; {quote.validUntil || 'Open'}
                              </span>
                            ) : (
                              <span className="text-[#717a6d]">No expiry set</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {validity.valid ? (
                              <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                                Active
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-[#ffdad6]/70 text-[#93000a] text-[10px] font-extrabold uppercase">
                                {!quote.active ? 'Paused' : 'Outside Dates'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (quote.active) {
                                      setConfirmToggleQuote(quote);
                                    } else {
                                      void handleToggleQuoteActiveConfirmed(quote);
                                    }
                                  }}
                                  className="px-2 py-1 rounded border border-[#e6ebe6] text-[11px] font-bold hover:border-[#1b5e20]"
                                >
                                  {quote.active ? 'Disable' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openQuoteModal(quote)}
                                  className="p-1.5 rounded border border-[#e6ebe6] hover:border-[#1b5e20] inline-flex items-center"
                                  title="Edit quotation"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQuote(quote)}
                                className="p-1.5 rounded border border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40 inline-flex items-center"
                                title="Delete quotation"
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

              {totalSpecialPages > 1 && (
                <div className="px-4 py-3 border-t border-[#e6ebe6] bg-[#f5f7f5] flex items-center justify-between text-xs">
                  <span className="text-[#4a554a] font-semibold">
                    Showing {(safeSpecialPage - 1) * ITEMS_PER_PAGE + 1}–
                    {Math.min(safeSpecialPage * ITEMS_PER_PAGE, filteredQuotations.length)} of{' '}
                    {filteredQuotations.length} quotations
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeSpecialPage <= 1}
                      onClick={() => setSpecialPage((p) => Math.max(1, p - 1))}
                      className="h-8 px-2.5 rounded-lg border border-[#e6ebe6] bg-white disabled:opacity-40 font-bold inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="px-2 font-bold text-[#171c18]">
                      Page {safeSpecialPage} / {totalSpecialPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeSpecialPage >= totalSpecialPages}
                      onClick={() => setSpecialPage((p) => Math.min(totalSpecialPages, p + 1))}
                      className="h-8 px-2.5 rounded-lg border border-[#e6ebe6] bg-white disabled:opacity-40 font-bold inline-flex items-center gap-1"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 5-TIER PRODUCT PRICING CONFIGURATOR MODAL */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => {
              setPendingDeactivationConfirm(null);
              setEditingProduct(null);
            }}
          />
          <form
            onSubmit={(e) => handleSaveProductPricing(e, false)}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="p-5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex items-start justify-between gap-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Configure 5-Tier Selling Prices
                </div>
                <h3 className="text-base font-extrabold text-[#171c18]">{editingProduct.name}</h3>
                <div className="text-xs text-[#4a554a] font-mono mt-0.5">
                  SKU: {editingProduct.sku} &bull; Brand: {editingProduct.brand}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingDeactivationConfirm(null);
                  setEditingProduct(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {modalError && (
                <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-[#93000a] font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* 1. Retail Baseline & Live Auto Simulator */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase text-[#4a554a]">
                      1. Public Retail Price (Read-Only)
                    </span>
                    <Link
                      href="/admin/products"
                      className="text-[11px] font-bold text-[#1b5e20] hover:underline"
                    >
                      Edit in Products &rarr;
                    </Link>
                  </div>
                  <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
                    {currency} {editingProduct.priceLkr.toLocaleString()}
                  </div>
                  <p className="text-[11px] text-[#4a554a]">
                    Storefront buyers always pay Retail (or variation retail). Wholesale, Bulk, Special Price, and Special Quotations never modify Retail or access Owner purchase cost.
                  </p>
                </div>

                {/* Live Auto Best-Price Simulator */}
                <div className="p-4 rounded-xl bg-[#e8f5e9]/60 border border-[#81c784] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase text-[#1b5e20] flex items-center gap-1">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Live &ldquo;Auto&rdquo; Best-Price Simulator</span>
                    </span>
                    <span className="text-[10px] font-bold text-[#388e3c]">Non-Stacking</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-[#4a554a] block mb-0.5">
                        Test Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={simQty}
                        onChange={(e) => setSimQty(e.target.value)}
                        className="w-full h-8 px-2 rounded-lg bg-white border border-[#a5d6a7] font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-[#4a554a] block mb-0.5">
                        Account Type
                      </label>
                      <select
                        value={simCustClass}
                        onChange={(e) => setSimCustClass(e.target.value as CustomerClassification)}
                        className="w-full h-8 px-2 rounded-lg bg-white border border-[#a5d6a7] font-semibold"
                      >
                        <option value="retail">Retail Account</option>
                        <option value="wholesale">Wholesale Account</option>
                      </select>
                    </div>
                    {hasVariationsEnabled(editingProduct) && (
                      <div className="col-span-2 sm:col-span-1">
                        <label className="text-[10px] font-bold text-[#4a554a] block mb-0.5">
                          Variation
                        </label>
                        <select
                          value={simVariantId}
                          onChange={(e) => setSimVariantId(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-white border border-[#a5d6a7] font-semibold"
                        >
                          {(editingProduct.variants || [])
                            .filter((v) => v.active !== false)
                            .map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label} ({currency} {getVariantSellingPriceLkr(editingProduct, v).toLocaleString()})
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>
                  {liveModalSimulation && liveModalSimulation.ok ? (
                    <div className="p-2.5 rounded-lg bg-white border border-[#a5d6a7] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-[#1b5e20]">
                          Wins: {formatPricingTypeLabel(liveModalSimulation.pricingType)} &mdash;{' '}
                          {currency} {liveModalSimulation.unitPriceLkr.toLocaleString()} / unit
                        </div>
                        <div className="text-[10px] text-[#4a554a]">
                          {liveModalSimulation.eligibilityReason}
                          {liveModalSimulation.configScope === 'variant'
                            ? ' (Variation override)'
                            : ''}
                        </div>
                      </div>
                      <div className="text-right font-extrabold text-[#171c18] tabular-nums">
                        Total: {currency} {liveModalSimulation.lineTotalLkr.toLocaleString()}
                      </div>
                    </div>
                  ) : liveModalSimulation && !liveModalSimulation.ok ? (
                    <div className="text-[11px] font-semibold text-[#93000a]">
                      {liveModalSimulation.error}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* 2. Wholesale Pricing Section */}
              <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-[#171c18] text-sm">
                      2. Wholesale Pricing (Wholesale-Classified Accounts)
                    </div>
                    <p className="text-[11px] text-[#4a554a]">
                      Strictly reserved for Wholesale customers in Auto mode once minimum order quantity is reached.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 font-bold text-[#1b5e20] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wEnabled}
                      onChange={(e) => setWEnabled(e.target.checked)}
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span>Enable Wholesale</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Wholesale Unit Price ({currency})</label>
                    <input
                      type="number"
                      min={0}
                      value={wPrice}
                      onChange={(e) => setWPrice(e.target.value)}
                      disabled={!wEnabled}
                      placeholder="e.g. 3800"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Minimum Order Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={wMinQty}
                      onChange={(e) => setWMinQty(e.target.value)}
                      disabled={!wEnabled}
                      placeholder="10"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Bulk Pricing Tiers Section */}
              <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-[#171c18] text-sm">
                      3. Bulk Quantity Tiers (Up to 20 Brackets)
                    </div>
                    <p className="text-[11px] text-[#4a554a]">
                      Configure non-overlapping volume ranges; unit rate automatically updates as quantity changes.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 font-bold text-[#1b5e20] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setBEnabled(checked);
                        if (checked && bTiers.length === 0) {
                          handleAddBulkTierRow();
                        }
                      }}
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span>Enable Bulk Pricing</span>
                  </label>
                </div>

                <div className="space-y-2.5">
                  {bTiers.map((row, idx) => (
                    <div
                      key={row.id}
                      className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                    >
                      <div className="sm:col-span-3">
                        <label className="text-[10px] font-bold text-[#4a554a] block mb-1">
                          Tier Label (Optional)
                        </label>
                        <input
                          value={row.label}
                          onChange={(e) =>
                            setBTiers((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                            )
                          }
                          placeholder={`Tier #${idx + 1}`}
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#e6ebe6]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-[#4a554a] block mb-1">
                          Min Qty *
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.minQty}
                          onChange={(e) =>
                            setBTiers((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, minQty: e.target.value } : r))
                            )
                          }
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#e6ebe6] font-mono font-bold"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-[#4a554a] block mb-1">
                          Max Qty
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.maxQty}
                          onChange={(e) =>
                            setBTiers((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, maxQty: e.target.value } : r))
                            )
                          }
                          placeholder="Open +"
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#e6ebe6] font-mono"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="text-[10px] font-bold text-[#4a554a] block mb-1">
                          Unit Price ({currency}) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.unitPriceLkr}
                          onChange={(e) =>
                            setBTiers((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, unitPriceLkr: e.target.value } : r
                              )
                            )
                          }
                          placeholder="3500"
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#e6ebe6] font-mono font-bold"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setBTiers((prev) => prev.filter((_, i) => i !== idx))}
                          className="h-8 w-8 rounded-lg border border-[#e6ebe6] bg-white text-[#ba1a1a] hover:bg-[#ffdad6]/40 flex items-center justify-center"
                          title="Remove tier"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {bTiers.length < 20 && (
                  <button
                    type="button"
                    onClick={handleAddBulkTierRow}
                    className="px-3 py-1.5 rounded-lg border border-[#a5d6a7] bg-[#e8f5e9]/60 hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Bulk Quantity Tier</span>
                  </button>
                )}

                {!liveBulkPreviewValidation.valid && (
                  <div className="p-2.5 rounded-lg bg-[#ffdad6]/40 border border-[#ba1a1a]/30 text-[#93000a] text-[11px] font-semibold">
                    {liveBulkPreviewValidation.errors[0]}
                  </div>
                )}
              </div>

              {/* 4. Special Promotional Price Section */}
              <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-[#171c18] text-sm flex items-center gap-2">
                      <span>4. Special Price (Promotional Window)</span>
                      <Calendar className="w-4 h-4 text-[#388e3c]" />
                    </div>
                    <p className="text-[11px] text-[#4a554a]">
                      Limited-time promotional selling price that automatically stops outside Start/End dates or when disabled.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 font-bold text-[#1b5e20] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sEnabled}
                      onChange={(e) => setSEnabled(e.target.checked)}
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span>Enable Special Price</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Special Price ({currency})</label>
                    <input
                      type="number"
                      min={0}
                      value={sPrice}
                      onChange={(e) => setSPrice(e.target.value)}
                      disabled={!sEnabled}
                      placeholder="e.g. 4200"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Campaign Label (Optional)</label>
                    <input
                      value={sLabel}
                      onChange={(e) => setSLabel(e.target.value)}
                      disabled={!sEnabled}
                      placeholder="e.g. Avurudu Flash Rate"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Start Date (Optional)</label>
                    <input
                      type="date"
                      value={sStartDate}
                      onChange={(e) => setSStartDate(e.target.value)}
                      disabled={!sEnabled}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">End Date (Optional)</label>
                    <input
                      type="date"
                      value={sEndDate}
                      onChange={(e) => setSEndDate(e.target.value)}
                      disabled={!sEnabled}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* 5. Special Quotation Reference Price */}
              <div className="p-4 rounded-xl border border-[#e6ebe6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-[#171c18] text-sm">
                      5. Special Quotation Reference Price
                    </div>
                    <p className="text-[11px] text-[#4a554a]">
                      Optional product-level benchmark quote rate for sales staff (customer-specific agreements &amp; single-line custom quotes also remain available).
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 font-bold text-[#1b5e20] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={qRefEnabled}
                      onChange={(e) => setQRefEnabled(e.target.checked)}
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span>Enable Reference Quote</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Quotation Unit Price ({currency})</label>
                    <input
                      type="number"
                      min={0}
                      value={qRefPrice}
                      onChange={(e) => setQRefPrice(e.target.value)}
                      disabled={!qRefEnabled}
                      placeholder="e.g. 3600"
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Quotation Guidance / Notes</label>
                    <input
                      value={qRefNotes}
                      onChange={(e) => setQRefNotes(e.target.value)}
                      disabled={!qRefEnabled}
                      placeholder="Conditions for applying this quote..."
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>

              {/* Collapsible Per-Variation Pricing Overrides */}
              {(editingProduct.variants || []).length > 0 && (
                <div className="rounded-xl border border-[#e6ebe6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowVariationOverrides((prev) => !prev)}
                    className="w-full p-4 bg-[#f5f7f5] flex items-center justify-between text-left"
                  >
                    <div>
                      <div className="font-extrabold text-[#171c18] text-sm">
                        Variation-Specific Pricing Overrides ({(editingProduct.variants || []).length}{' '}
                        variation{(editingProduct.variants || []).length === 1 ? '' : 's'})
                      </div>
                      <p className="text-[11px] text-[#4a554a]">
                        By default, every variation inherits the parent product tiers above. Enable overrides only for variations needing distinct rates.
                      </p>
                    </div>
                    {showVariationOverrides ? (
                      <ChevronUp className="w-4 h-4 text-[#4a554a]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#4a554a]" />
                    )}
                  </button>

                  {showVariationOverrides && (
                    <div className="p-4 space-y-3 bg-white border-t border-[#e6ebe6]">
                      {(editingProduct.variants || []).map((variant) => {
                        const draft = varOverridesDraft[variant.id];
                        if (!draft) return null;
                        const varRetail = getVariantSellingPriceLkr(editingProduct, variant);
                        return (
                          <div
                            key={variant.id}
                            className="p-3.5 rounded-xl border border-[#e6ebe6] bg-[#f5f7f5]/50 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-extrabold text-[#171c18]">
                                  {getVariantDisplayLabel(variant)} &bull; Retail {currency}{' '}
                                  {varRetail.toLocaleString()}
                                </div>
                                <div className="text-[10px] font-mono text-[#717a6d]">
                                  SKU: {variant.sku || editingProduct.sku} &bull;{' '}
                                  {draft.enabled ? 'Custom Override Active' : 'Inherits Parent Tiers'}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={draft.enabled}
                                    onChange={(e) =>
                                      updateVariantDraft(variant.id, (prev) => ({
                                        ...prev,
                                        enabled: e.target.checked,
                                        expanded: e.target.checked,
                                      }))
                                    }
                                    className="w-4 h-4 accent-[#1b5e20]"
                                  />
                                  <span>Override Parent</span>
                                </label>
                                {draft.enabled && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateVariantDraft(variant.id, (prev) => ({
                                        ...prev,
                                        expanded: !prev.expanded,
                                      }))
                                    }
                                    className="px-2 py-1 rounded border border-[#e6ebe6] bg-white text-[10px] font-bold"
                                  >
                                    {draft.expanded ? 'Collapse' : 'Edit'}
                                  </button>
                                )}
                              </div>
                            </div>

                            {draft.enabled && draft.expanded && (
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[#e6ebe6]">
                                {/* Variant Wholesale */}
                                <div className="p-2.5 rounded-lg bg-white border border-[#e6ebe6] space-y-2">
                                  <label className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20]">
                                    <input
                                      type="checkbox"
                                      checked={draft.wholesaleEnabled}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          wholesaleEnabled: e.target.checked,
                                        }))
                                      }
                                      className="accent-[#1b5e20]"
                                    />
                                    <span>Wholesale</span>
                                  </label>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      disabled={!draft.wholesaleEnabled}
                                      value={draft.wholesalePriceLkr}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          wholesalePriceLkr: e.target.value,
                                        }))
                                      }
                                      placeholder="Price"
                                      className="h-8 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-50"
                                    />
                                    <input
                                      type="number"
                                      min={1}
                                      disabled={!draft.wholesaleEnabled}
                                      value={draft.wholesaleMinQty}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          wholesaleMinQty: e.target.value,
                                        }))
                                      }
                                      placeholder="Min Qty"
                                      className="h-8 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-50"
                                    />
                                  </div>
                                </div>

                                {/* Variant Special Price */}
                                <div className="p-2.5 rounded-lg bg-white border border-[#e6ebe6] space-y-2">
                                  <label className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20]">
                                    <input
                                      type="checkbox"
                                      checked={draft.specialPriceEnabled}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          specialPriceEnabled: e.target.checked,
                                        }))
                                      }
                                      className="accent-[#1b5e20]"
                                    />
                                    <span>Special Price</span>
                                  </label>
                                  <div className="space-y-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      disabled={!draft.specialPriceEnabled}
                                      value={draft.specialPriceLkr}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          specialPriceLkr: e.target.value,
                                        }))
                                      }
                                      placeholder="Special Price LKR"
                                      className="w-full h-8 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-50"
                                    />
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <input
                                        type="date"
                                        disabled={!draft.specialPriceEnabled}
                                        value={draft.specialPriceStartDate}
                                        onChange={(e) =>
                                          updateVariantDraft(variant.id, (prev) => ({
                                            ...prev,
                                            specialPriceStartDate: e.target.value,
                                          }))
                                        }
                                        className="h-7 px-1.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[10px] disabled:opacity-50"
                                      />
                                      <input
                                        type="date"
                                        disabled={!draft.specialPriceEnabled}
                                        value={draft.specialPriceEndDate}
                                        onChange={(e) =>
                                          updateVariantDraft(variant.id, (prev) => ({
                                            ...prev,
                                            specialPriceEndDate: e.target.value,
                                          }))
                                        }
                                        className="h-7 px-1.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[10px] disabled:opacity-50"
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Variant Quotation Reference */}
                                <div className="p-2.5 rounded-lg bg-white border border-[#e6ebe6] space-y-2">
                                  <label className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20]">
                                    <input
                                      type="checkbox"
                                      checked={draft.quotationEnabled}
                                      onChange={(e) =>
                                        updateVariantDraft(variant.id, (prev) => ({
                                          ...prev,
                                          quotationEnabled: e.target.checked,
                                        }))
                                      }
                                      className="accent-[#1b5e20]"
                                    />
                                    <span>Quote Reference</span>
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!draft.quotationEnabled}
                                    value={draft.quotationPriceLkr}
                                    onChange={(e) =>
                                      updateVariantDraft(variant.id, (prev) => ({
                                        ...prev,
                                        quotationPriceLkr: e.target.value,
                                      }))
                                    }
                                    placeholder="Quote Price LKR"
                                    className="w-full h-8 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-50"
                                  />
                                </div>

                                {/* Variant Bulk Tiers */}
                                <div className="md:col-span-3 p-2.5 rounded-lg bg-white border border-[#e6ebe6] space-y-2">
                                  <div className="flex items-center justify-between">
                                    <label className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20]">
                                      <input
                                        type="checkbox"
                                        checked={draft.bulkEnabled}
                                        onChange={(e) => {
                                          const checked = e.target.checked;
                                          updateVariantDraft(variant.id, (prev) => ({
                                            ...prev,
                                            bulkEnabled: checked,
                                            bulkTiers:
                                              checked && prev.bulkTiers.length === 0
                                                ? [
                                                    {
                                                      id: `vt_${Date.now().toString(36)}`,
                                                      label: '',
                                                      minQty: '5',
                                                      maxQty: '',
                                                      unitPriceLkr: '',
                                                    },
                                                  ]
                                                : prev.bulkTiers,
                                          }));
                                        }}
                                        className="accent-[#1b5e20]"
                                      />
                                      <span>Variation Bulk Tiers</span>
                                    </label>
                                    {draft.bulkEnabled && draft.bulkTiers.length < 20 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateVariantDraft(variant.id, (prev) => ({
                                            ...prev,
                                            bulkTiers: [
                                              ...prev.bulkTiers,
                                              {
                                                id: `vt_${Date.now().toString(36)}_${prev.bulkTiers.length + 1}`,
                                                label: '',
                                                minQty: '10',
                                                maxQty: '',
                                                unitPriceLkr: '',
                                              },
                                            ],
                                          }))
                                        }
                                        className="text-[11px] font-bold text-[#1b5e20] hover:underline"
                                      >
                                        + Add Bracket
                                      </button>
                                    )}
                                  </div>
                                  {draft.bulkEnabled &&
                                    draft.bulkTiers.map((bt, bIdx) => (
                                      <div key={bt.id} className="grid grid-cols-12 gap-2 items-center">
                                        <input
                                          type="number"
                                          min={1}
                                          value={bt.minQty}
                                          onChange={(e) =>
                                            updateVariantDraft(variant.id, (prev) => ({
                                              ...prev,
                                              bulkTiers: prev.bulkTiers.map((row, i) =>
                                                i === bIdx ? { ...row, minQty: e.target.value } : row
                                              ),
                                            }))
                                          }
                                          placeholder="Min"
                                          className="col-span-3 h-7 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                                        />
                                        <input
                                          type="number"
                                          min={1}
                                          value={bt.maxQty}
                                          onChange={(e) =>
                                            updateVariantDraft(variant.id, (prev) => ({
                                              ...prev,
                                              bulkTiers: prev.bulkTiers.map((row, i) =>
                                                i === bIdx ? { ...row, maxQty: e.target.value } : row
                                              ),
                                            }))
                                          }
                                          placeholder="Max (opt)"
                                          className="col-span-3 h-7 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                                        />
                                        <input
                                          type="number"
                                          min={1}
                                          value={bt.unitPriceLkr}
                                          onChange={(e) =>
                                            updateVariantDraft(variant.id, (prev) => ({
                                              ...prev,
                                              bulkTiers: prev.bulkTiers.map((row, i) =>
                                                i === bIdx
                                                  ? { ...row, unitPriceLkr: e.target.value }
                                                  : row
                                              ),
                                            }))
                                          }
                                          placeholder="Unit Price"
                                          className="col-span-5 h-7 px-2 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono font-bold"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateVariantDraft(variant.id, (prev) => ({
                                              ...prev,
                                              bulkTiers: prev.bulkTiers.filter((_, i) => i !== bIdx),
                                            }))
                                          }
                                          className="col-span-1 text-[#ba1a1a] flex justify-center"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="font-bold block mb-1">Internal Pricing Policy Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={pricingNotes}
                  onChange={(e) => setPricingNotes(e.target.value)}
                  placeholder="Optional dealer terms, B2B eligibility notes, or campaign guidance..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              {pendingDeactivationConfirm && (
                <div className="p-3.5 rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 space-y-2">
                  <div className="font-extrabold text-[#93000a] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Confirm Tier Deactivation</span>
                  </div>
                  <p className="text-[11px] text-[#93000a]">
                    You are disabling previously active tier(s):{' '}
                    <strong>{pendingDeactivationConfirm.join(', ')}</strong>. Active orders/invoices already saved remain unchanged, while future transactions will no longer apply those tiers.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingDeactivationConfirm(null)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] font-bold"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      disabled={savingPricing}
                      onClick={(e) => void handleSaveProductPricing(e, true)}
                      className="px-4 py-1.5 rounded-lg bg-[#ba1a1a] text-white font-bold"
                    >
                      {savingPricing ? 'Saving...' : 'Confirm Disable & Save'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingDeactivationConfirm(null);
                  setEditingProduct(null);
                }}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPricing}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider"
              >
                {savingPricing ? 'Saving...' : 'Save 5-Tier Pricing'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SPECIAL QUOTATION MODAL */}
      {quoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setQuoteModalOpen(false)} />
          <form
            onSubmit={handleSaveSpecialQuotation}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="p-5 bg-[#f5f7f5] border-b border-[#e6ebe6] flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingQuote ? 'Edit Customer Special Quotation' : 'New Customer Special Quotation'}
              </h3>
              <button type="button" onClick={() => setQuoteModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
              {quoteModalError && (
                <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-[#93000a] font-semibold">
                  {quoteModalError}
                </div>
              )}

              <div>
                <label className="font-bold block mb-1">Product SKU *</label>
                <select
                  required
                  value={qProductId}
                  onChange={(e) => {
                    setQProductId(e.target.value);
                    setQVariantId('');
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Retail {currency} {p.priceLkr.toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>

              {selectedQuoteProduct && (selectedQuoteProduct.variants || []).length > 0 && (
                <div>
                  <label className="font-bold block mb-1">
                    Target Variation (Optional — Leave All Variations for product-wide)
                  </label>
                  <select
                    value={qVariantId}
                    onChange={(e) => setQVariantId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
                  >
                    <option value="">All Variations (Product-wide)</option>
                    {(selectedQuoteProduct.variants || []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {getVariantDisplayLabel(v)} — Retail {currency}{' '}
                        {getVariantSellingPriceLkr(selectedQuoteProduct, v).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {customers.length > 0 && (
                <div>
                  <label className="font-bold block mb-1">Link Registered Customer (Optional)</label>
                  <select
                    value={qCustomerId}
                    onChange={(e) => handleSelectCrmCustomer(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="">Select from CRM or enter details below...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                        {c.customerClassification === 'wholesale' ? ' [Wholesale]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Customer / Business Name *</label>
                  <input
                    required
                    value={qCustomerName}
                    onChange={(e) => setQCustomerName(e.target.value)}
                    placeholder="Salon / Retailer / VIP Name"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Arrangement Label *</label>
                  <input
                    required
                    value={qArrangementLabel}
                    onChange={(e) => setQArrangementLabel(e.target.value)}
                    placeholder="e.g. Kandy Salon Q2 Contract"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Customer Phone (Optional)</label>
                  <input
                    value={qCustomerPhone}
                    onChange={(e) => setQCustomerPhone(e.target.value)}
                    placeholder="0771234567"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Customer Email (Optional)</label>
                  <input
                    type="email"
                    value={qCustomerEmail}
                    onChange={(e) => setQCustomerEmail(e.target.value)}
                    placeholder="buyer@company.lk"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Agreed Unit Price ({currency}) *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={qUnitPrice}
                    onChange={(e) => setQUnitPrice(e.target.value)}
                    placeholder="e.g. 3400"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Minimum Quantity *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={qMinQty}
                    onChange={(e) => setQMinQty(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Valid From (Optional)</label>
                  <input
                    type="date"
                    value={qValidFrom}
                    onChange={(e) => setQValidFrom(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Valid Until (Optional)</label>
                  <input
                    type="date"
                    value={qValidUntil}
                    onChange={(e) => setQValidUntil(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-bold text-[#1b5e20] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={qActive}
                  onChange={(e) => setQActive(e.target.checked)}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span>Quotation is Active &amp; Authorized for Orders / POS / Invoices</span>
              </label>

              <div>
                <label className="font-bold block mb-1">Agreement Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={qNotes}
                  onChange={(e) => setQNotes(e.target.value)}
                  placeholder="Terms, approval reference, or payment conditions..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="p-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQuote}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider"
              >
                {savingQuote ? 'Saving...' : editingQuote ? 'Update Quotation' : 'Save Quotation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM DISABLE QUOTATION MODAL */}
      {confirmToggleQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setConfirmToggleQuote(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">Disable Special Quotation?</h3>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              Pausing <strong>{confirmToggleQuote.arrangementLabel}</strong> ({currency}{' '}
              {confirmToggleQuote.unitPriceLkr.toLocaleString()}) will prevent staff from applying this quote to future orders, POS sales, or invoices until re-activated.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmToggleQuote(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={togglingQuote}
                onClick={() => void handleToggleQuoteActiveConfirmed(confirmToggleQuote)}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] text-white text-xs font-bold"
              >
                {togglingQuote ? 'Pausing...' : 'Disable Quotation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE QUOTATION CONFIRM MODAL */}
      {confirmDeleteQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setConfirmDeleteQuote(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">Delete Special Quotation?</h3>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              Are you sure you want to permanently remove{' '}
              <strong>{confirmDeleteQuote.arrangementLabel}</strong> ({currency}{' '}
              {confirmDeleteQuote.unitPriceLkr.toLocaleString()})? Historical orders and invoices already created will keep their recorded prices.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteQuote(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingQuote}
                onClick={handleConfirmDeleteQuote}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] text-white text-xs font-bold"
              >
                {deletingQuote ? 'Deleting...' : 'Delete Quotation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
