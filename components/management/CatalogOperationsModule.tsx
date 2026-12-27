'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderTree,
  Image as ImageIcon,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useCms } from '@/components/CmsContext';
import { ProductContentFieldsEditor } from '@/components/management/ProductContentFieldsEditor';
import { ProductVariationsEditor } from '@/components/management/ProductVariationsEditor';
import { StoreImage } from '@/components/StoreImage';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteBrand,
  deleteCategory,
  deleteCollection,
  deleteOffer,
  deleteProduct,
  saveBrand,
  saveCategory,
  saveCollection,
  saveOffer,
  saveProduct,
  toSlug,
} from '@/lib/cms-service';
import {
  exportToSafeCsv,
  getProductVariantCosts,
  saveProductVariantCosts,
  writeAuditLog,
} from '@/lib/management-service';
import { ProductContentDraftValues } from '@/lib/product-content';
import { toSafeUserMessage } from '@/lib/security';
import {
  computeAggregateStockFromVariants,
  computeBaseSellingPriceFromVariants,
  getProductListingPriceSummary,
  hasVariationsEnabled,
  sanitizeProductVariants,
  validateProductVariations,
} from '@/lib/variations';
import {
  AvailabilityStatus,
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  CmsStatus,
  MediaItem,
  Product,
  ProductVariant,
} from '@/lib/types';

export type CatalogViewMode = 'products' | 'categories' | 'brands' | 'collections' | 'offers';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getNextMonthIso(): string {
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
}

function createSlugId(prefix: string, name: string): string {
  const base = toSlug(name);
  return base || `${prefix}-${Date.now().toString(36)}`;
}

export function CatalogOperationsModule({
  mode,
}: {
  mode: CatalogViewMode;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const {
    products,
    categories,
    brands,
    collections,
    offers,
    websiteSettings,
  } = useCms();

  const currency = websiteSettings.currencySymbol || 'Rs.';
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CmsStatus>('all');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Media Picker Modal
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaTargetType, setMediaTargetType] = useState<MediaItem['mediaType']>('product');
  const [mediaCallback, setMediaCallback] = useState<((url: string) => void) | null>(null);

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    id: string;
    label: string;
    kind: CatalogViewMode;
  } | null>(null);

  // Product Form Modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pCategory, setPCategory] = useState('k-beauty');
  const [pSubcategory, setPSubcategory] = useState('Skincare');
  const [pPrice, setPPrice] = useState(3500);
  const [pOriginalPrice, setPOriginalPrice] = useState(0);
  const [pStock, setPStock] = useState(20);
  const [pAvail, setPAvail] = useState<AvailabilityStatus>('in_stock');
  const [pStatus, setPStatus] = useState<CmsStatus>('published');
  const [pPackSummary, setPPackSummary] = useState('Standard Pack');
  const [pLotCode, setPLotCode] = useState('KR-BATCH-01');
  const [pImage, setPImage] = useState('');
  const [pShortDesc, setPShortDesc] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pHowToUse, setPHowToUse] = useState('');
  const [pKeyIngredientsText, setPKeyIngredientsText] = useState('');
  const [pIngredientScience, setPIngredientScience] = useState('');
  const [pImportedIngredients, setPImportedIngredients] = useState('');
  const [pShippingInfo, setPShippingInfo] = useState('');
  const [pImportantInfo, setPImportantInfo] = useState('');
  const [pVariationsEnabled, setPVariationsEnabled] = useState(false);
  const [pVariants, setPVariants] = useState<ProductVariant[]>([]);
  const [pVariantCosts, setPVariantCosts] = useState<Record<string, number>>({});

  // Category Form Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryMeta | null>(null);
  const [cName, setCName] = useState('');
  const [cSlug, setCSlug] = useState('');
  const [cSubtitle, setCSubtitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cImage, setCImage] = useState('');
  const [cShowHome, setCShowHome] = useState(true);
  const [cStatus, setCStatus] = useState<CmsStatus>('published');

  // Brand Form Modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<BrandMeta | null>(null);
  const [bName, setBName] = useState('');
  const [bSlug, setBSlug] = useState('');
  const [bTagline, setBTagline] = useState('');
  const [bSpecialty, setBSpecialty] = useState('');
  const [bOrigin, setBOrigin] = useState('Seoul, South Korea');
  const [bPrimaryCat, setBPrimaryCat] = useState('k-beauty');
  const [bDesc, setBDesc] = useState('');
  const [bLogo, setBLogo] = useState('');
  const [bFeatured, setBFeatured] = useState(true);
  const [bStatus, setBStatus] = useState<CmsStatus>('published');

  // Collection Form Modal
  const [colModalOpen, setColModalOpen] = useState(false);
  const [editingCol, setEditingCol] = useState<CmsCollection | null>(null);
  const [colTitle, setColTitle] = useState('');
  const [colSlug, setColSlug] = useState('');
  const [colSubtitle, setColSubtitle] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colImage, setColImage] = useState('');
  const [colProductIds, setColProductIds] = useState<string[]>([]);
  const [colFeatured, setColFeatured] = useState(true);
  const [colStatus, setColStatus] = useState<CmsStatus>('published');

  // Offer Form Modal
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<CmsOffer | null>(null);
  const [oTitle, setOTitle] = useState('');
  const [oSubtitle, setOSubtitle] = useState('');
  const [oDesc, setODesc] = useState('');
  const [oBadge, setOBadge] = useState('LIMITED OFFER');
  const [oDiscountType, setODiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [oDiscountValue, setODiscountValue] = useState(10);
  const [oTargetType, setOTargetType] = useState<CmsOffer['targetType']>('products');
  const [oTargetIds, setOTargetIds] = useState<string[]>([]);
  const [oStartDate, setOStartDate] = useState(getTodayIso);
  const [oEndDate, setOEndDate] = useState(getNextMonthIso);
  const [oShowHome, setOShowHome] = useState(true);
  const [oActive, setOActive] = useState(true);
  const [oStatus, setOStatus] = useState<CmsStatus>('published');

  const canCreate = hasPermission(mode, 'create');
  const canEdit = hasPermission(mode, 'edit');
  const canDelete = hasPermission(mode, 'delete');
  const canExport = hasPermission('products', 'export');
  const canViewCost = role === 'owner' || hasPermission('finance', 'view');
  const canEditCost = role === 'owner';

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.mainCategory !== categoryFilter) return false;
      if (brandFilter !== 'all' && p.brandSlug !== brandFilter) return false;
      if (statusFilter !== 'all' && (p.status || 'published') !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.mainCategoryLabel.toLowerCase().includes(q)
      );
    });
  }, [brandFilter, categoryFilter, products, searchQuery, statusFilter]);

  const openMediaSelector = (
    mediaType: MediaItem['mediaType'],
    onPick: (url: string) => void
  ) => {
    setMediaTargetType(mediaType);
    setMediaCallback(() => onPick);
    setMediaPickerOpen(true);
  };

  // --- Product Handlers ---
  const openProductModal = (p?: Product) => {
    setEditingProd(p || null);
    setPName(p?.name || '');
    setPSku(p?.sku || '');
    setPSlug(p?.slug || '');
    setPBrand(p?.brand || brands[0]?.name || 'HI OPPA');
    setPCategory(p?.mainCategory || categories[0]?.slug || 'k-beauty');
    setPSubcategory(p?.subcategory || 'Skincare');
    setPPrice(p?.priceLkr ?? 3500);
    setPOriginalPrice(p?.originalPriceLkr ?? 0);
    setPStock(p?.stockQuantity ?? 20);
    setPAvail(p?.availabilityStatus || 'in_stock');
    setPStatus(p?.status || 'published');
    setPPackSummary(p?.packSummary || 'Standard Pack');
    setPLotCode(p?.lotCode || 'KR-BATCH-01');
    setPImage(p?.image || '');
    setPShortDesc(p?.shortDescription || '');
    setPDesc(p?.description || '');
    setPHowToUse(p?.howToUse || '');
    setPKeyIngredientsText(p?.keyIngredientsText || '');
    setPIngredientScience(p?.ingredientScience || '');
    setPImportedIngredients(p?.importedIngredients || '');
    setPShippingInfo(p?.shippingInformation || '');
    setPImportantInfo(p?.importantInformation || '');
    setPVariationsEnabled(Boolean(p?.variationsEnabled));
    setPVariants(Array.isArray(p?.variants) ? p.variants : []);
    setPVariantCosts({});
    if (canViewCost && p?.id) {
      void getProductVariantCosts(p.id).then((costs) => {
        setPVariantCosts(costs);
      });
    }
    setError(null);
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || saving) return;
    if (editingProd ? !canEdit : !canCreate) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const cleanName = pName.trim();
      const resolvedSlug = toSlug(pSlug || cleanName) || createSlugId('prod', cleanName);
      const prodId = editingProd?.id || resolvedSlug;
      const catMeta = categories.find((c) => c.slug === pCategory);
      const brandMeta = brands.find(
        (b) => b.name.toLowerCase() === pBrand.trim().toLowerCase() || b.slug === toSlug(pBrand)
      );
      const resolvedBrandName = brandMeta?.name || pBrand.trim() || 'HI OPPA';
      const resolvedBrandSlug = brandMeta?.slug || toSlug(resolvedBrandName) || 'hi-oppa';
      const resolvedSku = pSku.trim().toUpperCase() || editingProd?.sku || prodId.toUpperCase();
      const cleanedVariants = sanitizeProductVariants(pVariants, resolvedSku);

      if (pVariationsEnabled) {
        const validation = validateProductVariations(cleanedVariants, resolvedSku);
        if (!validation.valid) {
          setError(validation.errors[0] || 'Please review variation configuration.');
          setSaving(false);
          return;
        }
      }

      const nextStock = pVariationsEnabled
        ? computeAggregateStockFromVariants(cleanedVariants)
        : Math.max(0, Math.round(pStock));
      const nextPrice = pVariationsEnabled
        ? computeBaseSellingPriceFromVariants(cleanedVariants, pPrice)
        : Math.max(1, Math.round(pPrice));
      const cleanShort =
        pShortDesc.trim() || `${cleanName} imported directly from Seoul for HI OPPA Sri Lanka.`;
      const cleanDesc = pDesc.trim() || cleanShort;

      const updated: Product = {
        ...(editingProd || {
          id: prodId,
          slug: resolvedSlug,
          sku: resolvedSku,
          name: cleanName,
          brand: resolvedBrandName,
          brandSlug: resolvedBrandSlug,
          mainCategory: pCategory,
          mainCategoryLabel: catMeta?.name || pCategory.toUpperCase(),
          subcategory: pSubcategory.trim() || 'General',
          shortDescription: cleanShort,
          description: cleanDesc,
          howToUse: pHowToUse.trim() || undefined,
          keyIngredientsText: pKeyIngredientsText.trim() || undefined,
          ingredientScience: pIngredientScience.trim() || undefined,
          importedIngredients: pImportedIngredients.trim() || undefined,
          shippingInformation: pShippingInfo.trim() || undefined,
          importantInformation: pImportantInfo.trim() || undefined,
          benefits: [],
          usageSteps: [],
          keyIngredients: [],
          priceLkr: nextPrice,
          originTag: 'Direct Seoul Import',
          stockQuantity: nextStock,
          availabilityStatus: pAvail,
          rating: 5,
          reviewCount: 0,
          isSampleData: false,
          lotCode: pLotCode.trim() || 'KR-BATCH-01',
          packSummary: pPackSummary.trim() || 'Standard Pack',
          variants: [
            {
              id: `${prodId}-std`,
              label: pPackSummary.trim() || 'Standard Pack',
              priceLkr: nextPrice,
              ...(pOriginalPrice > nextPrice ? { originalPriceLkr: pOriginalPrice } : {}),
              stockQuantity: nextStock,
            },
          ],
          sampleReviews: [],
        }),
        id: prodId,
        slug: resolvedSlug,
        sku: resolvedSku,
        name: cleanName,
        brand: resolvedBrandName,
        brandSlug: resolvedBrandSlug,
        mainCategory: pCategory,
        mainCategoryLabel: catMeta?.name || editingProd?.mainCategoryLabel || pCategory.toUpperCase(),
        subcategory: pSubcategory.trim() || 'General',
        shortDescription: cleanShort,
        description: cleanDesc,
        howToUse: pHowToUse.trim() || undefined,
        keyIngredientsText: pKeyIngredientsText.trim() || undefined,
        ingredientScience: pIngredientScience.trim() || undefined,
        importedIngredients: pImportedIngredients.trim() || undefined,
        shippingInformation: pShippingInfo.trim() || undefined,
        importantInformation: pImportantInfo.trim() || undefined,
        priceLkr: nextPrice,
        ...(pOriginalPrice > nextPrice ? { originalPriceLkr: Math.round(pOriginalPrice) } : { originalPriceLkr: undefined }),
        stockQuantity: nextStock,
        availabilityStatus: pAvail,
        status: pStatus,
        packSummary: pPackSummary.trim() || 'Standard Pack',
        lotCode: pLotCode.trim() || 'KR-BATCH-01',
        variationsEnabled: pVariationsEnabled,
        ...(pImage.trim() ? { image: pImage.trim() } : {}),
        variants: pVariationsEnabled
          ? cleanedVariants
          : editingProd?.variants && editingProd.variants.length > 0
          ? editingProd.variants.map((v, idx) =>
              idx === 0
                ? {
                    ...v,
                    priceLkr: nextPrice,
                    stockQuantity: nextStock,
                    label: pPackSummary.trim() || v.label,
                  }
                : v
            )
          : [
              {
                id: `${prodId}-std`,
                label: pPackSummary.trim() || 'Standard Pack',
                priceLkr: nextPrice,
                stockQuantity: nextStock,
              },
            ],
      };

      await saveProduct(updated, {
        uid: user.uid,
        email: user.email || 'staff',
        action: editingProd ? 'update' : 'create',
        summary: `${editingProd ? 'Updated' : 'Created'} product "${cleanName}" (Rs. ${nextPrice.toLocaleString()}, stock ${nextStock}).`,
      });

      if (canEditCost && (pVariationsEnabled || Object.keys(pVariantCosts).length > 0)) {
        await saveProductVariantCosts(updated, pVariantCosts, {
          uid: user.uid,
          email: user.email || 'staff',
          role: 'owner',
        });
      }

      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'products',
        action: editingProd ? 'update' : 'create',
        entityType: 'products',
        entityId: prodId,
        summary: `${editingProd ? 'Updated' : 'Created'} catalog product ${updated.sku}: Rs. ${nextPrice.toLocaleString()}, ${nextStock} units, status=${pStatus}${pVariationsEnabled ? ` (${cleanedVariants.length} variations)` : ''}.`,
        previousValues: editingProd
          ? `price=${editingProd.priceLkr}, stock=${editingProd.stockQuantity}, status=${editingProd.status || 'published'}`
          : undefined,
        updatedValues: `price=${nextPrice}, stock=${nextStock}, status=${pStatus}`,
      });

      setNotice(`${editingProd ? 'Updated' : 'Created'} "${cleanName}" in shared storefront catalog.`);
      setProdModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save product.'));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleProductStatus = async (p: Product) => {
    if (!user || !role || !canEdit) return;
    const prev = p.status || 'published';
    const next: CmsStatus = prev === 'published' ? 'draft' : 'published';
    setError(null);
    try {
      await saveProduct(
        { ...p, status: next },
        {
          uid: user.uid,
          email: user.email || 'staff',
          action: 'update',
          summary: `Changed product "${p.name}" visibility from ${prev} to ${next}.`,
        }
      );
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'products',
        action: 'update',
        entityType: 'products',
        entityId: p.id,
        summary: `Toggled "${p.name}" catalog status to ${next}.`,
        previousValues: `status=${prev}`,
        updatedValues: `status=${next}`,
      });
      setNotice(`"${p.name}" is now ${next}.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to toggle product status.'));
    }
  };

  // --- Category Handlers ---
  const openCategoryModal = (cat?: CategoryMeta) => {
    setEditingCat(cat || null);
    setCName(cat?.name || '');
    setCSlug(cat?.slug || '');
    setCSubtitle(cat?.subtitle || '');
    setCDesc(cat?.description || '');
    setCImage(cat?.image || '');
    setCShowHome(cat?.showOnHomepage ?? true);
    setCStatus(cat?.status || 'published');
    setError(null);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || saving) return;
    if (editingCat ? !canEdit : !canCreate) return;
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(cSlug || cName) || createSlugId('cat', cName);
      const payload: CategoryMeta = {
        ...(editingCat || {}),
        id: editingCat?.id || slug,
        slug,
        name: cName.trim(),
        subtitle: cSubtitle.trim() || 'Korean Curated Range',
        description: cDesc.trim() || `Curated ${cName.trim()} products sourced from Seoul.`,
        itemCountLabel: editingCat?.itemCountLabel || 'Curated Selection',
        ctaLabel: editingCat?.ctaLabel || `Explore ${cName.trim()}`,
        displayOrder: editingCat?.displayOrder ?? categories.length + 1,
        enabled: cStatus === 'published',
        showOnHomepage: cShowHome,
        status: cStatus,
        ...(cImage.trim() ? { image: cImage.trim() } : {}),
      };
      await saveCategory(payload, {
        uid: user.uid,
        email: user.email || 'staff',
        action: editingCat ? 'update' : 'create',
        summary: `${editingCat ? 'Updated' : 'Created'} category "${payload.name}".`,
      });
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'categories',
        action: editingCat ? 'update' : 'create',
        entityType: 'categories',
        entityId: slug,
        summary: `${editingCat ? 'Updated' : 'Created'} category "${payload.name}" (${cStatus}).`,
      });
      setNotice(`${editingCat ? 'Updated' : 'Created'} category "${payload.name}".`);
      setCatModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save category.'));
    } finally {
      setSaving(false);
    }
  };

  // --- Brand Handlers ---
  const openBrandModal = (b?: BrandMeta) => {
    setEditingBrand(b || null);
    setBName(b?.name || '');
    setBSlug(b?.slug || '');
    setBTagline(b?.tagline || '');
    setBSpecialty(b?.specialty || '');
    setBOrigin(b?.countryOrigin || 'Seoul, South Korea');
    setBPrimaryCat(b?.primaryCategory || categories[0]?.slug || 'k-beauty');
    setBDesc(b?.description || '');
    setBLogo(b?.logoImage || '');
    setBFeatured(b?.featured ?? true);
    setBStatus(b?.status || 'published');
    setError(null);
    setBrandModalOpen(true);
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || saving) return;
    if (editingBrand ? !canEdit : !canCreate) return;
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(bSlug || bName) || createSlugId('brand', bName);
      const payload: BrandMeta = {
        ...(editingBrand || {}),
        id: editingBrand?.id || slug,
        slug,
        name: bName.trim(),
        tagline: bTagline.trim() || 'Authentic Korean Brand',
        specialty: bSpecialty.trim() || 'Direct Korea Import',
        description: bDesc.trim() || `${bName.trim()} official authorized products at HI OPPA.`,
        countryOrigin: bOrigin.trim() || 'South Korea',
        primaryCategory: bPrimaryCat,
        featured: bFeatured,
        enabled: bStatus === 'published',
        displayOrder: editingBrand?.displayOrder ?? brands.length + 1,
        status: bStatus,
        ...(bLogo.trim() ? { logoImage: bLogo.trim() } : {}),
      };
      await saveBrand(payload, {
        uid: user.uid,
        email: user.email || 'staff',
        action: editingBrand ? 'update' : 'create',
        summary: `${editingBrand ? 'Updated' : 'Created'} brand "${payload.name}".`,
      });
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'brands',
        action: editingBrand ? 'update' : 'create',
        entityType: 'brands',
        entityId: slug,
        summary: `${editingBrand ? 'Updated' : 'Created'} brand "${payload.name}" (${bStatus}).`,
      });
      setNotice(`${editingBrand ? 'Updated' : 'Created'} brand "${payload.name}".`);
      setBrandModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save brand.'));
    } finally {
      setSaving(false);
    }
  };

  // --- Collection Handlers ---
  const openCollectionModal = (col?: CmsCollection) => {
    setEditingCol(col || null);
    setColTitle(col?.title || '');
    setColSlug(col?.slug || '');
    setColSubtitle(col?.subtitle || '');
    setColDesc(col?.description || '');
    setColImage(col?.image || col?.coverImage || '');
    setColProductIds(col?.productIds || []);
    setColFeatured(col?.featured ?? true);
    setColStatus(col?.status || 'published');
    setError(null);
    setColModalOpen(true);
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || saving) return;
    if (editingCol ? !canEdit : !canCreate) return;
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(colSlug || colTitle) || createSlugId('col', colTitle);
      const id = editingCol?.id || slug;
      const payload: CmsCollection = {
        ...(editingCol || {}),
        id,
        slug,
        title: colTitle.trim(),
        subtitle: colSubtitle.trim() || undefined,
        description: colDesc.trim() || `Curated HI OPPA collection: ${colTitle.trim()}.`,
        ...(colImage.trim() ? { image: colImage.trim(), coverImage: colImage.trim() } : {}),
        productIds: colProductIds,
        featured: colFeatured,
        displayOrder: editingCol?.displayOrder ?? collections.length + 1,
        status: colStatus,
      };
      await saveCollection(payload, {
        uid: user.uid,
        email: user.email || 'staff',
        action: editingCol ? 'update' : 'create',
        summary: `${editingCol ? 'Updated' : 'Created'} collection "${payload.title}" (${colProductIds.length} products).`,
      });
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'collections',
        action: editingCol ? 'update' : 'create',
        entityType: 'collections',
        entityId: id,
        summary: `${editingCol ? 'Updated' : 'Created'} collection "${payload.title}" with ${colProductIds.length} products.`,
      });
      setNotice(`${editingCol ? 'Updated' : 'Created'} collection "${payload.title}".`);
      setColModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save collection.'));
    } finally {
      setSaving(false);
    }
  };

  // --- Offer Handlers ---
  const openOfferModal = (o?: CmsOffer) => {
    setEditingOffer(o || null);
    setOTitle(o?.title || '');
    setOSubtitle(o?.subtitle || '');
    setODesc(o?.description || '');
    setOBadge(o?.badgeText || 'FLASH DEAL');
    setODiscountType(o?.discountType || 'percentage');
    setODiscountValue(o?.discountValue ?? 10);
    setOTargetType(o?.targetType || 'products');
    setOTargetIds(o?.targetIds || []);
    setOStartDate(o?.startDate || getTodayIso());
    setOEndDate(o?.endDate || getNextMonthIso());
    setOShowHome(o?.showOnHomepage ?? true);
    setOActive(o?.active ?? true);
    setOStatus(o?.status || 'published');
    setError(null);
    setOfferModalOpen(true);
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !role || saving) return;
    if (editingOffer ? !canEdit : !canCreate) return;
    setSaving(true);
    setError(null);
    try {
      const slug = editingOffer?.slug || toSlug(oTitle) || createSlugId('offer', oTitle);
      const id = editingOffer?.id || slug;
      const payload: CmsOffer = {
        ...(editingOffer || {}),
        id,
        slug,
        title: oTitle.trim(),
        subtitle: oSubtitle.trim() || undefined,
        description: oDesc.trim() || undefined,
        badgeText: oBadge.trim() || undefined,
        discountType: oDiscountType,
        discountValue: Math.max(1, Math.round(oDiscountValue)),
        targetType: oTargetType,
        targetIds: oTargetIds,
        startDate: oStartDate,
        endDate: oEndDate,
        showOnHomepage: oShowHome,
        active: oActive,
        status: oStatus,
      };
      await saveOffer(payload, {
        uid: user.uid,
        email: user.email || 'staff',
        action: editingOffer ? 'update' : 'create',
        summary: `${editingOffer ? 'Updated' : 'Created'} promotion "${payload.title}".`,
      });
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'offers',
        action: editingOffer ? 'update' : 'create',
        entityType: 'offers',
        entityId: id,
        summary: `${editingOffer ? 'Updated' : 'Created'} offer "${payload.title}" (${oDiscountValue}${oDiscountType === 'percentage' ? '%' : ' LKR'}).`,
      });
      setNotice(`${editingOffer ? 'Updated' : 'Created'} offer "${payload.title}".`);
      setOfferModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save promotion.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOfferActive = async (offer: CmsOffer) => {
    if (!user || !role || !canEdit) return;
    setError(null);
    try {
      await saveOffer(
        { ...offer, active: !offer.active },
        {
          uid: user.uid,
          email: user.email || 'staff',
          action: 'update',
          summary: `${!offer.active ? 'Activated' : 'Paused'} offer "${offer.title}".`,
        }
      );
      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: 'offers',
        action: 'update',
        entityType: 'offers',
        entityId: offer.id,
        summary: `${!offer.active ? 'Activated' : 'Paused'} storefront offer "${offer.title}".`,
        previousValues: `active=${offer.active}`,
        updatedValues: `active=${!offer.active}`,
      });
      setNotice(`${!offer.active ? 'Activated' : 'Paused'} "${offer.title}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update offer state.'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || !user || !role || !canDelete || saving) return;
    setSaving(true);
    setError(null);
    try {
      const actorInfo = {
        uid: user.uid,
        email: user.email || 'staff',
        summary: `Deleted ${confirmDelete.kind} item "${confirmDelete.label}".`,
      };
      if (confirmDelete.kind === 'products') await deleteProduct(confirmDelete.id, actorInfo);
      else if (confirmDelete.kind === 'categories') await deleteCategory(confirmDelete.id, actorInfo);
      else if (confirmDelete.kind === 'brands') await deleteBrand(confirmDelete.id, actorInfo);
      else if (confirmDelete.kind === 'collections') await deleteCollection(confirmDelete.id, actorInfo);
      else if (confirmDelete.kind === 'offers') await deleteOffer(confirmDelete.id, actorInfo);

      await writeAuditLog({
        actor: { uid: user.uid, email: user.email || 'staff', role },
        module: confirmDelete.kind,
        action: 'delete',
        entityType: confirmDelete.kind,
        entityId: confirmDelete.id,
        summary: `Deleted ${confirmDelete.kind} entry "${confirmDelete.label}".`,
      });
      setNotice(`Deleted "${confirmDelete.label}".`);
      setConfirmDelete(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete record.'));
    } finally {
      setSaving(false);
    }
  };

  const offerTargetPool = useMemo(() => {
    if (oTargetType === 'categories') {
      return categories.map((c) => ({ id: c.slug, label: c.name }));
    }
    if (oTargetType === 'brands') {
      return brands.map((b) => ({ id: b.slug, label: b.name }));
    }
    return products.map((p) => ({ id: p.id, label: `${p.name} (${p.sku})` }));
  }, [brands, categories, oTargetType, products]);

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

      {/* Header Action Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Shared Storefront Catalog Source
          </div>
          <p className="text-xs text-[#4a554a]">
            Connected live to Firestore <code className="font-mono">{mode}</code> collection (synchronized with public website &amp; Website CMS).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'products' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, name, brand..."
                  className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-48"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | CmsStatus)}
                className="h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
              {canExport && (
                <button
                  type="button"
                  onClick={() =>
                    exportToSafeCsv(
                      `hioppa-catalog-${getTodayIso()}.csv`,
                      ['ID', 'SKU', 'Name', 'Brand', 'Category', 'Price (LKR)', 'Stock', 'Availability', 'Catalog Status'],
                      filteredProducts.map((p) => [
                        p.id,
                        p.sku,
                        p.name,
                        p.brand,
                        p.mainCategoryLabel,
                        p.priceLkr,
                        p.stockQuantity,
                        p.availabilityStatus,
                        p.status || 'published',
                      ])
                    )
                  }
                  className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Export CSV</span>
                </button>
              )}
            </>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                if (mode === 'products') openProductModal();
                else if (mode === 'categories') openCategoryModal();
                else if (mode === 'brands') openBrandModal();
                else if (mode === 'collections') openCollectionModal();
                else if (mode === 'offers') openOfferModal();
              }}
              className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>
                Add{' '}
                {mode === 'products'
                  ? 'Product'
                  : mode === 'categories'
                  ? 'Category'
                  : mode === 'brands'
                  ? 'Brand'
                  : mode === 'collections'
                  ? 'Collection'
                  : 'Offer'}
              </span>
            </button>
          )}

          {role === 'owner' && (
            <Link
              href={`/admin/${mode}`}
              className="h-9 px-3.5 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#a5d6a7]/40 text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Website CMS</span>
            </Link>
          )}
        </div>
      </div>

      {/* PRODUCTS TABLE */}
      {mode === 'products' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Product</th>
                  <th className="py-3 px-4 font-extrabold">SKU</th>
                  <th className="py-3 px-4 font-extrabold">Brand / Category</th>
                  <th className="py-3 px-4 font-extrabold">Price</th>
                  <th className="py-3 px-4 font-extrabold">Stock</th>
                  <th className="py-3 px-4 font-extrabold">Visibility</th>
                  <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-[#4a554a]">
                      No products match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#f5f7f5]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] overflow-hidden shrink-0">
                            {p.image ? (
                              <StoreImage
                                src={p.image}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-[#81c784] m-2.5" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-[#171c18]">{p.name}</div>
                            <div className="text-[10px] text-[#717a6d]">{p.packSummary}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#1b5e20]">{p.sku}</td>
                      <td className="py-3 px-4 text-[#4a554a]">
                        {p.brand} &bull; {p.mainCategoryLabel}
                      </td>
                      <td className="py-3 px-4 font-extrabold tabular-nums">
                        {(() => {
                          const summary = getProductListingPriceSummary(p);
                          return (
                            <>
                              <div>
                                {summary.hasPriceRange
                                  ? `${currency} ${summary.minPriceLkr.toLocaleString()} – ${currency} ${summary.maxPriceLkr.toLocaleString()}`
                                  : `${currency} ${p.priceLkr.toLocaleString()}`}
                              </div>
                              {hasVariationsEnabled(p) && (
                                <div className="text-[10px] font-bold text-[#388e3c]">
                                  {summary.activeVariantsCount} variations
                                </div>
                              )}
                              {!summary.hasPriceRange && p.originalPriceLkr && p.originalPriceLkr > p.priceLkr && (
                                <div className="text-[10px] line-through text-[#717a6d]">
                                  {currency} {p.originalPriceLkr.toLocaleString()}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold tabular-nums">{p.stockQuantity}</div>
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            p.availabilityStatus === 'out_of_stock'
                              ? 'bg-[#ffdad6]/70 text-[#93000a]'
                              : 'bg-[#e8f5e9] text-[#1b5e20]'
                          }`}
                        >
                          {p.availabilityStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => void handleQuickToggleProductStatus(p)}
                            className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase ${
                              (p.status || 'published') === 'published'
                                ? 'bg-[#1b5e20] text-white'
                                : 'bg-[#f5f7f5] border border-[#e6ebe6] text-[#4a554a]'
                            }`}
                          >
                            {p.status || 'published'}
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                            {p.status || 'published'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openProductModal(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-xs font-bold"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ id: p.id, label: p.name, kind: 'products' })
                            }
                            className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40 inline-flex"
                            title="Delete product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CATEGORIES */}
      {mode === 'categories' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {categories.map((c) => (
            <div key={c.slug} className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <FolderTree className="w-4 h-4 text-[#1b5e20]" />
                  <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                    {c.status || 'published'}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#171c18]">{c.name}</h3>
                <p className="text-xs text-[#388e3c] font-semibold">{c.subtitle}</p>
                <p className="text-xs text-[#4a554a] line-clamp-2">{c.description}</p>
              </div>
              {(canEdit || canDelete) && (
                <div className="flex items-center justify-between pt-3 border-t border-[#e6ebe6]">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openCategoryModal(c)}
                      className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20] inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ id: c.id || c.slug, label: c.name, kind: 'categories' })
                      }
                      className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* BRANDS */}
      {mode === 'brands' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {brands.map((b) => (
            <div key={b.slug} className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Award className="w-4 h-4 text-[#1b5e20]" />
                  <span className="text-[10px] font-bold uppercase text-[#388e3c]">
                    {b.countryOrigin} &bull; {b.status || 'published'}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#171c18]">{b.name}</h3>
                <p className="text-xs font-semibold text-[#1b5e20]">{b.specialty}</p>
                <p className="text-xs text-[#4a554a] line-clamp-2">{b.description}</p>
              </div>
              {(canEdit || canDelete) && (
                <div className="flex items-center justify-between pt-3 border-t border-[#e6ebe6]">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openBrandModal(b)}
                      className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20] inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ id: b.id || b.slug, label: b.name, kind: 'brands' })
                      }
                      className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* COLLECTIONS */}
      {mode === 'collections' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {collections.map((col) => (
            <div key={col.id} className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Layers className="w-4 h-4 text-[#1b5e20]" />
                  <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold">
                    {col.productIds.length} Products &bull; {col.status}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#171c18]">{col.title}</h3>
                <p className="text-xs text-[#4a554a]">{col.description}</p>
              </div>
              {(canEdit || canDelete) && (
                <div className="flex items-center justify-between pt-3 border-t border-[#e6ebe6]">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openCollectionModal(col)}
                      className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20] inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ id: col.id, label: col.title, kind: 'collections' })
                      }
                      className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* OFFERS */}
      {mode === 'offers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {offers.map((o) => (
            <div
              key={o.id}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                    <Tag className="w-3 h-3" />
                    {o.badgeText || `${o.discountValue}${o.discountType === 'percentage' ? '%' : ' LKR'} OFF`}
                  </span>
                  <span className="text-[11px] font-bold text-[#4a554a]">
                    {o.active ? 'Active on Storefront' : 'Paused'}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#171c18]">{o.title}</h3>
                <p className="text-xs text-[#4a554a]">{o.description}</p>
                <p className="text-[11px] text-[#717a6d]">
                  Window: {o.startDate} to {o.endDate} &bull; Targets {o.targetIds.length} {o.targetType}
                </p>
              </div>
              {(canEdit || canDelete) && (
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#e6ebe6]">
                  <div className="flex items-center gap-2">
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleOfferActive(o)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                            o.active
                              ? 'border border-[#e6ebe6] bg-[#f5f7f5] text-[#171c18]'
                              : 'bg-[#1b5e20] hover:bg-[#388e3c] text-white'
                          }`}
                        >
                          {o.active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openOfferModal(o)}
                          className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20] inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </>
                    )}
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ id: o.id, label: o.title, kind: 'offers' })
                      }
                      className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* PRODUCT CREATE / EDIT MODAL */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setProdModalOpen(false)} />
          <form
            onSubmit={handleSaveProduct}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {editingProd ? 'Edit Catalog Product' : 'Add New Catalog Product'}
                </h3>
                <p className="text-xs text-[#4a554a]">
                  Writes directly to the shared storefront products collection.
                </p>
              </div>
              <button type="button" onClick={() => setProdModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Product Name *</label>
                <input
                  required
                  value={pName}
                  onChange={(e) => {
                    setPName(e.target.value);
                    if (!editingProd) setPSlug(toSlug(e.target.value));
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">SKU *</label>
                <input
                  required
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value.toUpperCase())}
                  placeholder="HO-KB-001"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">URL Slug *</label>
                <input
                  required
                  value={pSlug}
                  onChange={(e) => setPSlug(toSlug(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Brand *</label>
                <input
                  required
                  list="hioppa-brands-list"
                  value={pBrand}
                  onChange={(e) => setPBrand(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
                <datalist id="hioppa-brands-list">
                  {brands.map((b) => (
                    <option key={b.slug} value={b.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="font-bold block mb-1">Main Category *</label>
                <select
                  value={pCategory}
                  onChange={(e) => setPCategory(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  {categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Subcategory *</label>
                <input
                  required
                  value={pSubcategory}
                  onChange={(e) => setPSubcategory(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Pack Summary *</label>
                <input
                  required
                  value={pPackSummary}
                  onChange={(e) => setPPackSummary(e.target.value)}
                  placeholder="50ml / 1 Pack"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  {pVariationsEnabled ? 'Starting Price (Auto)' : 'Selling Price (LKR) *'}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  disabled={pVariationsEnabled}
                  value={
                    pVariationsEnabled
                      ? computeBaseSellingPriceFromVariants(pVariants, pPrice)
                      : pPrice
                  }
                  onChange={(e) => setPPrice(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Original Price (Optional)</label>
                <input
                  type="number"
                  min={0}
                  disabled={pVariationsEnabled}
                  value={pOriginalPrice}
                  onChange={(e) => setPOriginalPrice(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  {pVariationsEnabled ? 'Total Active Stock (Auto)' : 'Stock Quantity *'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  disabled={pVariationsEnabled}
                  value={
                    pVariationsEnabled
                      ? computeAggregateStockFromVariants(pVariants)
                      : pStock
                  }
                  onChange={(e) => setPStock(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Batch / Lot Code *</label>
                <input
                  required
                  value={pLotCode}
                  onChange={(e) => setPLotCode(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Availability</label>
                <select
                  value={pAvail}
                  onChange={(e) => setPAvail(e.target.value as AvailabilityStatus)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="preorder">Pre-order</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Catalog Visibility</label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as CmsStatus)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Product Image URL</label>
                <div className="flex gap-2">
                  <input
                    value={pImage}
                    onChange={(e) => setPImage(e.target.value)}
                    placeholder="https://... or pick from Media Library"
                    className="flex-1 h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                  <button
                    type="button"
                    onClick={() => openMediaSelector('product', (url) => setPImage(url))}
                    className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] font-bold inline-flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#1b5e20]" />
                    <span>Pick Media</span>
                  </button>
                </div>
              </div>
            </div>

            <ProductContentFieldsEditor
              values={{
                shortDescription: pShortDesc,
                description: pDesc,
                howToUse: pHowToUse,
                keyIngredientsText: pKeyIngredientsText,
                ingredientScience: pIngredientScience,
                importedIngredients: pImportedIngredients,
                shippingInformation: pShippingInfo,
                importantInformation: pImportantInfo,
              }}
              onChange={(field: keyof ProductContentDraftValues, val: string) => {
                if (field === 'shortDescription') setPShortDesc(val);
                else if (field === 'description') setPDesc(val);
                else if (field === 'howToUse') setPHowToUse(val);
                else if (field === 'keyIngredientsText') setPKeyIngredientsText(val);
                else if (field === 'ingredientScience') setPIngredientScience(val);
                else if (field === 'importedIngredients') setPImportedIngredients(val);
                else if (field === 'shippingInformation') setPShippingInfo(val);
                else if (field === 'importantInformation') setPImportantInfo(val);
              }}
            />

            <ProductVariationsEditor
              variationsEnabled={pVariationsEnabled}
              onToggleVariations={setPVariationsEnabled}
              variants={pVariants}
              onChangeVariants={setPVariants}
              parentSku={pSku}
              defaultSellingPriceLkr={pPrice}
              defaultStockQuantity={pStock}
              canViewCost={canViewCost}
              canEditCost={canEditCost}
              variantCosts={pVariantCosts}
              onChangeVariantCosts={setPVariantCosts}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
              >
                {saving ? 'Saving...' : 'Save to Storefront'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CATEGORY MODAL */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setCatModalOpen(false)} />
          <form
            onSubmit={handleSaveCategory}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingCat ? 'Edit Category' : 'Add Category'}
              </h3>
              <button type="button" onClick={() => setCatModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Category Name *</label>
                <input
                  required
                  value={cName}
                  onChange={(e) => {
                    setCName(e.target.value);
                    if (!editingCat) setCSlug(toSlug(e.target.value));
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Slug *</label>
                <input
                  required
                  value={cSlug}
                  onChange={(e) => setCSlug(toSlug(e.target.value))}
                  disabled={Boolean(editingCat)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-60"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Subtitle</label>
                <input
                  value={cSubtitle}
                  onChange={(e) => setCSubtitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Cover Image</label>
                <div className="flex gap-2">
                  <input
                    value={cImage}
                    onChange={(e) => setCImage(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                  <button
                    type="button"
                    onClick={() => openMediaSelector('category', (url) => setCImage(url))}
                    className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] font-bold"
                  >
                    Pick
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Status</label>
                  <select
                    value={cStatus}
                    onChange={(e) => setCStatus(e.target.value as CmsStatus)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 font-semibold">
                  <input
                    type="checkbox"
                    checked={cShowHome}
                    onChange={(e) => setCShowHome(e.target.checked)}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span>Show on Homepage</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BRAND MODAL */}
      {brandModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setBrandModalOpen(false)} />
          <form
            onSubmit={handleSaveBrand}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingBrand ? 'Edit Brand' : 'Add Authorized Brand'}
              </h3>
              <button type="button" onClick={() => setBrandModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Brand Name *</label>
                <input
                  required
                  value={bName}
                  onChange={(e) => {
                    setBName(e.target.value);
                    if (!editingBrand) setBSlug(toSlug(e.target.value));
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Slug *</label>
                <input
                  required
                  value={bSlug}
                  onChange={(e) => setBSlug(toSlug(e.target.value))}
                  disabled={Boolean(editingBrand)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono disabled:opacity-60"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Origin</label>
                  <input
                    value={bOrigin}
                    onChange={(e) => setBOrigin(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Primary Category</label>
                  <select
                    value={bPrimaryCat}
                    onChange={(e) => setBPrimaryCat(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Specialty</label>
                <input
                  value={bSpecialty}
                  onChange={(e) => setBSpecialty(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Tagline</label>
                <input
                  value={bTagline}
                  onChange={(e) => setBTagline(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={bDesc}
                  onChange={(e) => setBDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Logo Image URL</label>
                <div className="flex gap-2">
                  <input
                    value={bLogo}
                    onChange={(e) => setBLogo(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                  <button
                    type="button"
                    onClick={() => openMediaSelector('brand', (url) => setBLogo(url))}
                    className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] font-bold"
                  >
                    Pick
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Status</label>
                  <select
                    value={bStatus}
                    onChange={(e) => setBStatus(e.target.value as CmsStatus)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 font-semibold">
                  <input
                    type="checkbox"
                    checked={bFeatured}
                    onChange={(e) => setBFeatured(e.target.checked)}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span>Featured Brand</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBrandModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Save Brand'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* COLLECTION MODAL */}
      {colModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setColModalOpen(false)} />
          <form
            onSubmit={handleSaveCollection}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingCol ? 'Edit Collection' : 'Add Merchandising Collection'}
              </h3>
              <button type="button" onClick={() => setColModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Title *</label>
                  <input
                    required
                    value={colTitle}
                    onChange={(e) => {
                      setColTitle(e.target.value);
                      if (!editingCol) setColSlug(toSlug(e.target.value));
                    }}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Slug *</label>
                  <input
                    required
                    value={colSlug}
                    onChange={(e) => setColSlug(toSlug(e.target.value))}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Subtitle</label>
                <input
                  value={colSubtitle}
                  onChange={(e) => setColSubtitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={colDesc}
                  onChange={(e) => setColDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Cover Image</label>
                <div className="flex gap-2">
                  <input
                    value={colImage}
                    onChange={(e) => setColImage(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                  <button
                    type="button"
                    onClick={() => openMediaSelector('collection', (url) => setColImage(url))}
                    className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] font-bold"
                  >
                    Pick
                  </button>
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Assigned Products ({colProductIds.length})
                </label>
                <div className="max-h-36 overflow-y-auto border border-[#e6ebe6] rounded-lg p-2 bg-[#f5f7f5] space-y-1">
                  {products.map((p) => {
                    const checked = colProductIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setColProductIds((prev) =>
                              e.target.checked
                                ? [...prev, p.id]
                                : prev.filter((id) => id !== p.id)
                            )
                          }
                          className="accent-[#1b5e20]"
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Status</label>
                  <select
                    value={colStatus}
                    onChange={(e) => setColStatus(e.target.value as CmsStatus)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 font-semibold">
                  <input
                    type="checkbox"
                    checked={colFeatured}
                    onChange={(e) => setColFeatured(e.target.checked)}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span>Featured Collection</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setColModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Save Collection'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OFFER MODAL */}
      {offerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setOfferModalOpen(false)} />
          <form
            onSubmit={handleSaveOffer}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingOffer ? 'Edit Promotion / Offer' : 'Create Storefront Promotion'}
              </h3>
              <button type="button" onClick={() => setOfferModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-bold block mb-1">Offer Title *</label>
                <input
                  required
                  value={oTitle}
                  onChange={(e) => setOTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Badge Text</label>
                <input
                  value={oBadge}
                  onChange={(e) => setOBadge(e.target.value)}
                  placeholder="15% OFF"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Subtitle</label>
                <input
                  value={oSubtitle}
                  onChange={(e) => setOSubtitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Discount Type</label>
                <select
                  value={oDiscountType}
                  onChange={(e) => setODiscountType(e.target.value as 'percentage' | 'fixed')}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (LKR)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Discount Value *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={oDiscountValue}
                  onChange={(e) => setODiscountValue(Number(e.target.value) || 1)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Start Date *</label>
                <input
                  type="date"
                  required
                  value={oStartDate}
                  onChange={(e) => setOStartDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">End Date *</label>
                <input
                  type="date"
                  required
                  value={oEndDate}
                  onChange={(e) => setOEndDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Target Scope</label>
                <select
                  value={oTargetType}
                  onChange={(e) => {
                    setOTargetType(e.target.value as CmsOffer['targetType']);
                    setOTargetIds([]);
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="products">Specific Products</option>
                  <option value="categories">Categories</option>
                  <option value="brands">Brands</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Status</label>
                <select
                  value={oStatus}
                  onChange={(e) => setOStatus(e.target.value as CmsStatus)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">
                  Selected Targets ({oTargetIds.length})
                </label>
                <div className="max-h-32 overflow-y-auto border border-[#e6ebe6] rounded-lg p-2 bg-[#f5f7f5] space-y-1">
                  {offerTargetPool.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={oTargetIds.includes(item.id)}
                        onChange={(e) =>
                          setOTargetIds((prev) =>
                            e.target.checked
                              ? [...prev, item.id]
                              : prev.filter((x) => x !== item.id)
                          )
                        }
                        className="accent-[#1b5e20]"
                      />
                      <span className="truncate">{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Description</label>
                <input
                  value={oDesc}
                  onChange={(e) => setODesc(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={oActive}
                  onChange={(e) => setOActive(e.target.checked)}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span>Active Discount</span>
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={oShowHome}
                  onChange={(e) => setOShowHome(e.target.checked)}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span>Show on Homepage</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOfferModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Save Offer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setConfirmDelete(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#93000a]">Confirm Deletion</h3>
            <p className="text-xs text-[#4a554a]">
              Remove <strong className="text-[#171c18]">{confirmDelete.label}</strong> from the shared Firestore catalog? This updates the storefront immediately.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        defaultMediaType={mediaTargetType}
        onSelect={(url) => {
          if (mediaCallback) mediaCallback(url);
        }}
      />
    </div>
  );
}
