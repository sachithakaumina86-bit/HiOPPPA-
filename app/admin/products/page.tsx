'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { useCms } from '@/components/CmsContext';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import { formatLkr } from '@/lib/catalog';
import {
  applyActiveOffersToProduct,
  deleteProduct,
  saveProduct,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { normalizeExternalImageUrl } from '@/lib/image-utils';
import { toSafeUserMessage } from '@/lib/security';
import {
  SKIN_CONCERN_OPTIONS,
  SKIN_TYPE_OPTIONS,
  sanitizeSkinConcerns,
  sanitizeSkinTypes,
} from '@/lib/skincare';
import {
  SKIN_CONCERN_OPTIONS,
  SKIN_TYPE_OPTIONS,
  sanitizeSkinConcerns,
  sanitizeSkinTypes,
} from '@/lib/skincare';
import {
  SKIN_CONCERN_OPTIONS,
  SKIN_TYPE_OPTIONS,
  sanitizeSkinConcerns,
  sanitizeSkinTypes,
} from '@/lib/skincare';
import {
  AvailabilityStatus,
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsStatus,
  GalleryImageMeta,
  Product,
  ProductSpecification,
  ProductVariant,
} from '@/lib/types';

function generateShortSuffix(): string {
  return Date.now().toString(36).slice(-4);
}

function generateFallbackSku(): string {
  return `HO-${Date.now().toString().slice(-4)}`;
}

function createEmptyProduct(): Product {
  const uid = `prod-${Date.now().toString(36)}`;
  return {
    id: uid,
    slug: uid,
    sku: `HO-${Math.floor(1000 + Math.random() * 9000)}`,
    name: '',
    brand: 'Medicube',
    brandSlug: 'medicube',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty',
    subcategory: 'Clinical Skincare',
    shortDescription: '',
    description: '',
    benefits: ['100% Genuine South Korean Import'],
    specifications: [
      { label: 'Pack Size', value: 'Standard' },
      { label: 'Origin Lot', value: 'SEOUL-2026' },
    ],
    usageSteps: [],
    keyIngredients: [],
    priceLkr: 3500,
    originalPriceLkr: undefined,
    badge: '',
    originTag: 'Seoul Direct',
    stockQuantity: 10,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 0,
    isFeatured: false,
    isBestSeller: false,
    isSpecialOffer: false,
    isNewArrival: true,
    isSampleData: false,
    image: '',
    gallery: [],
    galleryMeta: [],
    lotCode: 'SEOUL-DIRECT-2026',
    packSummary: 'Standard Pack',
    collectionSlugs: [],
    skinTypes: [],
    skinConcerns: [],
    variants: [
      {
        id: 'default-pack',
        label: 'Standard Pack',
        priceLkr: 3500,
        stockQuantity: 10,
      },
    ],
    sampleReviews: [],
    seoTitle: '',
    seoDescription: '',
    status: 'draft',
    displayOrder: 100,
  };
}

function ProductsManagementContent() {
  const { user } = useAdminAuth();
  const {
    websiteSettings,
    rawProducts: cmsProducts,
    categories: cmsCategories,
    brands: cmsBrands,
    collections: cmsCollections,
    activeOffers,
  } = useCms();
  const [fsProducts, setFsProducts] = useState<Product[]>([]);
  const [fsCategories, setFsCategories] = useState<CategoryMeta[]>([]);
  const [fsBrands, setFsBrands] = useState<BrandMeta[]>([]);
  const [fsCollections, setFsCollections] = useState<CmsCollection[]>([]);

  const catalogInitialized = Boolean(websiteSettings.catalogInitialized);
  const products = fsProducts.length > 0 || catalogInitialized ? fsProducts : cmsProducts;
  const categories = fsCategories.length > 0 || catalogInitialized ? fsCategories : cmsCategories;
  const brands = fsBrands.length > 0 || catalogInitialized ? fsBrands : cmsBrands;
  const collections =
    fsCollections.length > 0 || catalogInitialized ? fsCollections : cmsCollections;

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterBrand, setFilterBrand] = useState('all');
  const [filterCollection, setFilterCollection] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | CmsStatus>('all');
  const [sortBy, setSortBy] = useState<'order' | 'name' | 'price-asc' | 'price-desc'>('order');

  const [editing, setEditing] = useState<Product | null>(null);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [quickImageUrl, setQuickImageUrl] = useState('');

  useEffect(() => {
    const unsubs = [
      subscribeAdminCollection<Product>('products', setFsProducts),
      subscribeAdminCollection<CategoryMeta>('categories', setFsCategories),
      subscribeAdminCollection<BrandMeta>('brands', setFsBrands),
      subscribeAdminCollection<CmsCollection>('collections', setFsCollections),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      if (filterCategory !== 'all' && p.mainCategory !== filterCategory) return false;
      if (filterBrand !== 'all' && p.brandSlug !== filterBrand) return false;
      if (filterStatus !== 'all' && (p.status || 'published') !== filterStatus) return false;
      if (
        filterCollection !== 'all' &&
        !(p.collectionSlugs || []).includes(filterCollection)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'price-asc') return a.priceLkr - b.priceLkr;
      if (sortBy === 'price-desc') return b.priceLkr - a.priceLkr;
      return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
    });
    return list;
  }, [filterBrand, filterCategory, filterCollection, filterStatus, products, searchQuery, sortBy]);

  const openCreate = () => {
    const next = createEmptyProduct();
    if (categories[0]) {
      next.mainCategory = categories[0].slug;
      next.mainCategoryLabel = categories[0].name;
    }
    if (brands[0]) {
      next.brand = brands[0].name;
      next.brandSlug = brands[0].slug;
    }
    setIsNewRecord(true);
    setQuickImageUrl('');
    setEditing(next);
  };

  const openEdit = (p: Product) => {
    const galleryMeta: GalleryImageMeta[] =
      p.galleryMeta && p.galleryMeta.length > 0
        ? p.galleryMeta
        : (p.gallery && p.gallery.length > 0 ? p.gallery : p.image ? [p.image] : []).map(
            (url, idx) => ({ url, altText: p.name, isMain: idx === 0 })
          );
    setIsNewRecord(false);
    setQuickImageUrl('');
    setEditing({
      ...p,
      galleryMeta,
      specifications: p.specifications || [],
      variants: p.variants || [],
      benefits: p.benefits || [],
      usageSteps: p.usageSteps || [],
      keyIngredients: p.keyIngredients || [],
      collectionSlugs: p.collectionSlugs || [],
      skinTypes: p.skinTypes || [],
      skinConcerns: p.skinConcerns || [],
    });
  };

  const syncGalleryDraft = (
    draft: Product,
    nextMeta: GalleryImageMeta[],
    preferredMainUrl?: string
  ): Product => {
    const normalizedMeta = nextMeta.map((item, idx) => ({
      ...item,
      isMain: preferredMainUrl
        ? item.url === preferredMainUrl
        : item.isMain ?? idx === 0,
    }));
    const mainEntry = normalizedMeta.find((m) => m.isMain) || normalizedMeta[0];
    const ensuredMeta = normalizedMeta.map((item, idx) => ({
      ...item,
      isMain: mainEntry ? item.url === mainEntry.url && (item.isMain || idx === normalizedMeta.indexOf(mainEntry)) : idx === 0,
    }));
    return {
      ...draft,
      image: mainEntry?.url || '',
      gallery: ensuredMeta.map((m) => m.url).filter(Boolean),
      galleryMeta: ensuredMeta,
    };
  };

  const handleAddQuickImageUrl = () => {
    if (!editing) return;
    const normalized = normalizeExternalImageUrl(quickImageUrl.trim());
    if (!normalized) return;
    const currentMeta = editing.galleryMeta || [];
    const nextMeta: GalleryImageMeta[] = [
      ...currentMeta,
      {
        url: normalized,
        altText: editing.name || 'Product image',
        isMain: currentMeta.length === 0,
      },
    ];
    setEditing(syncGalleryDraft(editing, nextMeta));
    setQuickImageUrl('');
  };

  const handleDuplicate = async (p: Product) => {
    if (!actor) return;
    const suffix = generateShortSuffix();
    const dupId = toSafeId(`${p.id}-copy-${suffix}`);
    const dup: Product = {
      ...p,
      id: dupId,
      slug: `${p.slug}-copy-${suffix}`,
      sku: `${p.sku}-COPY`,
      name: `${p.name} (Copy)`,
      status: 'draft',
    };
    try {
      await saveProduct(dup, {
        ...actor,
        action: 'duplicate',
        summary: `Duplicated product "${p.name}" as draft`,
      });
      setNotice({ text: `Duplicated "${p.name}" as Draft.`, type: 'ok' });
    } catch (err) {
      setNotice({ text: toSafeUserMessage(err, 'Duplicate failed.'), type: 'err' });
    }
  };

  const handleDelete = async (p: Product) => {
    if (!actor) return;
    try {
      await deleteProduct(p.id, {
        ...actor,
        summary: `Deleted product "${p.name}" (${p.id})`,
      });
      setNotice({ text: `Deleted "${p.name}".`, type: 'ok' });
      if (editing?.id === p.id) setEditing(null);
    } catch (err) {
      setNotice({ text: toSafeUserMessage(err, 'Delete failed.'), type: 'err' });
    }
  };

  const handleQuickStatus = async (p: Product, nextStatus: CmsStatus) => {
    if (!actor) return;
    try {
      await saveProduct(
        { ...p, status: nextStatus },
        {
          ...actor,
          action: nextStatus === 'published' ? 'publish' : nextStatus,
          summary: `Changed "${p.name}" status to ${nextStatus}`,
        }
      );
      setNotice({ text: `"${p.name}" marked as ${nextStatus}.`, type: 'ok' });
    } catch (err) {
      setNotice({ text: toSafeUserMessage(err, 'Update failed.'), type: 'err' });
    }
  };

  const handleSaveEditing = async (targetStatus?: CmsStatus) => {
    if (!editing || !actor || saving) return;
    if (!editing.name.trim()) {
      setNotice({ text: 'Product name is required.', type: 'err' });
      return;
    }
    if (!editing.shortDescription.trim()) {
      setNotice({ text: 'Short description is required.', type: 'err' });
      return;
    }

    setSaving(true);
    try {
      const resolvedSlug = editing.slug.trim() ? toSlug(editing.slug) : toSlug(editing.name);
      const resolvedId = isNewRecord ? toSafeId(resolvedSlug || editing.id) : editing.id;

      const meta = editing.galleryMeta || [];
      const mainImg = meta.find((m) => m.isMain)?.url || meta[0]?.url || '';
      const galleryUrls = meta.map((m) => m.url).filter(Boolean);

      const finalStatus = targetStatus || editing.status || 'draft';
      const finalPrice = Math.max(0, Number(editing.priceLkr) || 0);
      const finalOriginalPrice =
        editing.originalPriceLkr && Number(editing.originalPriceLkr) > 0
          ? Number(editing.originalPriceLkr)
          : undefined;
      const finalStock = Math.max(0, Number(editing.stockQuantity) || 0);

      const payload: Product = {
        ...editing,
        id: resolvedId,
        slug: resolvedSlug || resolvedId,
        sku: editing.sku.trim() || generateFallbackSku(),
        name: editing.name.trim(),
        shortDescription: editing.shortDescription.trim(),
        description: editing.description.trim() || editing.shortDescription.trim(),
        originTag: editing.originTag.trim() || 'Seoul Direct',
        lotCode: editing.lotCode.trim() || 'SEOUL-2026',
        packSummary: editing.packSummary.trim() || 'Standard',
        priceLkr: finalPrice,
        originalPriceLkr: finalOriginalPrice,
        stockQuantity: finalStock,
        rating: Math.min(5, Math.max(0, Number(editing.rating) || 4.9)),
        reviewCount: Math.max(0, Number(editing.reviewCount) || 0),
        image: mainImg,
        gallery: galleryUrls,
        galleryMeta: meta,
        variants:
          editing.variants && editing.variants.length > 0
            ? editing.variants.map((v, idx) =>
                idx === 0
                  ? {
                      ...v,
                      priceLkr: finalPrice,
                      originalPriceLkr: finalOriginalPrice,
                    }
                  : v
              )
            : [
                {
                  id: 'standard',
                  label: editing.packSummary || 'Standard',
                  priceLkr: finalPrice,
                  originalPriceLkr: finalOriginalPrice,
                  stockQuantity: finalStock || 10,
                },
              ],
        skinTypes: sanitizeSkinTypes(editing.skinTypes),
        skinConcerns: sanitizeSkinConcerns(editing.skinConcerns),
        status: finalStatus,
        isSampleData: false,
      };

      await saveProduct(payload, {
        ...actor,
        action: isNewRecord ? 'create' : targetStatus === 'published' ? 'publish' : 'update',
        summary: `${isNewRecord ? 'Created' : 'Saved'} product "${payload.name}" (${finalStatus})`,
      });

      setNotice({
        text: `Saved "${payload.name}" as ${finalStatus}.`,
        type: 'ok',
      });
      setEditing(null);
    } catch (err) {
      setNotice({
        text: toSafeUserMessage(err, 'Could not save product.'),
        type: 'err',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Products Management"
      subtitle="Create, edit, upload images, assign variants, and publish products to the HI OPPA storefront."
      actions={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <div className="text-xs text-[#4a554a]">
            Showing <strong>{filtered.length}</strong> of <strong>{products.length}</strong>{' '}
            Firestore products
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Product</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {notice && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              notice.type === 'err'
                ? 'bg-[#ffdad6]/60 border-[#f5c2c7] text-[#93000a]'
                : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Filters & Search Bar */}
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product name, SKU, or brand..."
              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterBrand}
            onChange={(e) => setFilterBrand(e.target.value)}
            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All Brands</option>
            {brands.map((b) => (
              <option key={b.slug} value={b.slug}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={filterCollection}
            onChange={(e) => setFilterCollection(e.target.value)}
            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All Collections</option>
            {collections.map((col) => (
              <option key={col.id} value={col.slug}>
                {col.title}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | CmsStatus)}
              className="flex-1 bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
            >
              <option value="all">All Status</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'order' | 'name' | 'price-asc' | 'price-desc')
              }
              className="flex-1 bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
            >
              <option value="order">Sort: Order</option>
              <option value="name">Sort: Name</option>
              <option value="price-asc">Price Low</option>
              <option value="price-desc">Price High</option>
            </select>
          </div>
        </div>

        {/* Product List Table */}
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm font-bold text-[#171c18]">No products found</p>
              <p className="text-xs text-[#4a554a]">
                Sync your initial catalog on the Overview page or click &ldquo;Add New Product&rdquo;
                above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[10px] font-extrabold uppercase tracking-wider text-[#4a554a]">
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-3">Category / Brand</th>
                    <th className="py-3 px-3">Price (LKR)</th>
                    <th className="py-3 px-3">Availability</th>
                    <th className="py-3 px-3">CMS Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6] text-xs">
                  {filtered.map((p) => {
                    const st = p.status || 'published';
                    return (
                      <tr key={p.id} className="hover:bg-[#f5f7f5]/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-center shrink-0 overflow-hidden p-1">
                              {p.image ? (
                                <StoreImage
                                  src={p.image}
                                  alt={p.name}
                                  className="max-h-full max-w-full object-contain"
                                />
                              ) : (
                                <Sparkles className="w-4 h-4 text-[#1b5e20]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[#171c18] truncate max-w-[240px]">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-[#717a6d]">SKU: {p.sku}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#171c18]">{p.mainCategoryLabel}</div>
                          <div className="text-[11px] text-[#388e3c]">{p.brand}</div>
                        </td>
                        <td className="py-3 px-3 tabular-nums">
                          {(() => {
                            const effective = applyActiveOffersToProduct(p, activeOffers);
                            const hasOfferOverride = effective.priceLkr !== p.priceLkr;
                            return (
                              <>
                                <div className="font-extrabold text-[#1b5e20]">
                                  {formatLkr(p.priceLkr)}
                                </div>
                                {p.originalPriceLkr && (
                                  <div className="text-[10px] text-[#717a6d] line-through">
                                    {formatLkr(p.originalPriceLkr)}
                                  </div>
                                )}
                                {hasOfferOverride && (
                                  <div className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 inline-block mt-1">
                                    Active Offer Live: {formatLkr(effective.priceLkr)}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              p.availabilityStatus === 'out_of_stock'
                                ? 'bg-[#ffdad6]/70 text-[#ba1a1a]'
                                : p.availabilityStatus === 'low_stock'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : p.availabilityStatus === 'preorder'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-[#e8f5e9] text-[#1b5e20]'
                            }`}
                          >
                            {p.availabilityStatus.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={st}
                            onChange={(e) => handleQuickStatus(p, e.target.value as CmsStatus)}
                            className={`px-2 py-1 rounded text-[11px] font-bold border focus:outline-none ${
                              st === 'published'
                                ? 'bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]'
                                : st === 'draft'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-[#f5f7f5] text-[#4a554a] border-[#e6ebe6]'
                            }`}
                          >
                            <option value="published">Published</option>
                            <option value="draft">Draft</option>
                            <option value="archived">Archived</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={`/product/${p.slug}?preview=1`}
                              title="Preview Product Page"
                              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#4a554a] hover:text-[#1b5e20]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              type="button"
                              title="Edit Product"
                              onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#1b5e20]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate as Draft"
                              onClick={() => handleDuplicate(p)}
                              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#4a554a] hover:text-[#1b5e20]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete Product"
                              onClick={() => handleDelete(p)}
                              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#ba1a1a] text-[#717a6d] hover:text-[#ba1a1a]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      </div>

      {/* Product Create / Edit Drawer Modal */}
      {editing && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#171c18]">
                  {isNewRecord ? 'Create New Korean Product' : `Edit: ${editing.name}`}
                </h2>
                <p className="text-xs text-[#4a554a]">
                  All changes update the HI OPPA storefront immediately when published.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-2 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {/* Basic Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Product Title *</label>
                  <input
                    type="text"
                    value={editing.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditing((prev) =>
                        prev
                          ? {
                              ...prev,
                              name: val,
                              slug: isNewRecord ? toSlug(val) : prev.slug,
                            }
                          : null
                      );
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">URL Slug *</label>
                  <input
                    type="text"
                    value={editing.slug}
                    onChange={(e) => setEditing({ ...editing, slug: toSlug(e.target.value) })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">SKU *</label>
                  <input
                    type="text"
                    value={editing.sku}
                    onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Manual Availability Status
                  </label>
                  <select
                    value={editing.availabilityStatus}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        availabilityStatus: e.target.value as AvailabilityStatus,
                      })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-[#1b5e20]"
                  >
                    <option value="in_stock">In Stock</option>
                    <option value="low_stock">Low Stock</option>
                    <option value="preorder">Pre-Order</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>
              </div>

              {/* Category, Brand, Pricing */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Category</label>
                  <select
                    value={editing.mainCategory}
                    onChange={(e) => {
                      const cat = categories.find((c) => c.slug === e.target.value);
                      setEditing({
                        ...editing,
                        mainCategory: e.target.value,
                        mainCategoryLabel: cat?.name || e.target.value,
                      });
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Subcategory</label>
                  <input
                    type="text"
                    value={editing.subcategory}
                    onChange={(e) => setEditing({ ...editing, subcategory: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Brand</label>
                  <select
                    value={editing.brandSlug}
                    onChange={(e) => {
                      const b = brands.find((item) => item.slug === e.target.value);
                      setEditing({
                        ...editing,
                        brandSlug: e.target.value,
                        brand: b?.name || e.target.value,
                      });
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  >
                    {brands.map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Badge Label</label>
                  <input
                    type="text"
                    value={editing.badge || ''}
                    onChange={(e) => setEditing({ ...editing, badge: e.target.value })}
                    placeholder="e.g. BEST SELLER, NEW"
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Selling Price (LKR) *</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.priceLkr}
                    onChange={(e) => {
                      const nextPrice = Number(e.target.value);
                      setEditing({
                        ...editing,
                        priceLkr: nextPrice,
                        variants:
                          editing.variants && editing.variants.length > 0
                            ? editing.variants.map((v, idx) =>
                                idx === 0 ? { ...v, priceLkr: nextPrice } : v
                              )
                            : editing.variants,
                      });
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-bold tabular-nums focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Original Price (LKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editing.originalPriceLkr || ''}
                    onChange={(e) => {
                      const nextOrig = e.target.value ? Number(e.target.value) : undefined;
                      setEditing({
                        ...editing,
                        originalPriceLkr: nextOrig,
                        variants:
                          editing.variants && editing.variants.length > 0
                            ? editing.variants.map((v, idx) =>
                                idx === 0 ? { ...v, originalPriceLkr: nextOrig } : v
                              )
                            : editing.variants,
                      });
                    }}
                    placeholder="Optional compare price"
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 tabular-nums focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Pack Summary *</label>
                  <input
                    type="text"
                    value={editing.packSummary}
                    onChange={(e) => setEditing({ ...editing, packSummary: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Origin Tag *</label>
                  <input
                    type="text"
                    value={editing.originTag}
                    onChange={(e) => setEditing({ ...editing, originTag: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              {/* Descriptions */}
              <div className="space-y-3">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Short Description *</label>
                  <input
                    type="text"
                    value={editing.shortDescription}
                    onChange={(e) =>
                      setEditing({ ...editing, shortDescription: e.target.value })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Full Description</label>
                  <textarea
                    rows={3}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              {/* Merchandising Labels & Collections */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
                  Storefront Placement Flags &amp; Collections
                </div>
                <div className="flex flex-wrap gap-4">
                  {[
                    { key: 'isFeatured', label: 'Featured' },
                    { key: 'isBestSeller', label: 'Best Seller' },
                    { key: 'isNewArrival', label: 'New Arrival' },
                    { key: 'isSpecialOffer', label: 'Special Offer' },
                  ].map((flag) => (
                    <label key={flag.key} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editing[flag.key as keyof Product])}
                        onChange={(e) =>
                          setEditing({ ...editing, [flag.key]: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#1b5e20]"
                      />
                      <span className="font-semibold text-[#171c18]">{flag.label}</span>
                    </label>
                  ))}
                </div>
                {collections.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {collections.map((col) => {
                      const assigned = (editing.collectionSlugs || []).includes(col.slug);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            const next = assigned
                              ? (editing.collectionSlugs || []).filter((s) => s !== col.slug)
                              : [...(editing.collectionSlugs || []), col.slug];
                            setEditing({ ...editing, collectionSlugs: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            assigned
                              ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                              : 'bg-white text-[#171c18] border-[#e6ebe6]'
                          }`}
                        >
                          {col.title}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Skincare Classification (Optional) */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-4">
                <div>
                  <div className="font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
                    Skincare Classification (Optional)
                  </div>
                  <p className="text-[11px] text-[#4a554a] mt-0.5">
                    Select applicable skin types and concerns for K-Beauty filtering. Leave blank
                    for non-skincare products.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-[#171c18]">Skin Types</div>
                  <div className="flex flex-wrap gap-2">
                    {SKIN_TYPE_OPTIONS.map((option) => {
                      const selected = (editing.skinTypes || []).includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            const current = editing.skinTypes || [];
                            const next = selected
                              ? current.filter((item) => item !== option)
                              : [...current, option];
                            setEditing({ ...editing, skinTypes: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            selected
                              ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                              : 'bg-white text-[#171c18] border-[#e6ebe6] hover:border-[#388e3c]'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-[#171c18]">Skin Concerns</div>
                  <div className="flex flex-wrap gap-2">
                    {SKIN_CONCERN_OPTIONS.map((option) => {
                      const selected = (editing.skinConcerns || []).includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            const current = editing.skinConcerns || [];
                            const next = selected
                              ? current.filter((item) => item !== option)
                              : [...current, option];
                            setEditing({ ...editing, skinConcerns: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            selected
                              ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                              : 'bg-white text-[#171c18] border-[#e6ebe6] hover:border-[#388e3c]'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Skincare Classification (Optional) */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
                      Skincare Classification (Optional)
                    </div>
                    <p className="text-[11px] text-[#4a554a] mt-0.5">
                      Optional tags used by storefront Skin Type and Skin Concern filters. Leave blank
                      for non-skincare goods or untagged products.
                    </p>
                  </div>
                  {((editing.skinTypes && editing.skinTypes.length > 0) ||
                    (editing.skinConcerns && editing.skinConcerns.length > 0)) && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({ ...editing, skinTypes: [], skinConcerns: [] })
                      }
                      className="text-[11px] font-bold text-[#388e3c] hover:text-[#1b5e20]"
                    >
                      Clear Tags
                    </button>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-bold text-[#171c18] mb-1.5">
                    Suitable Skin Types
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SKIN_TYPE_OPTIONS.map((option) => {
                      const assigned = (editing.skinTypes || []).includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            const current = editing.skinTypes || [];
                            const next = assigned
                              ? current.filter((item) => item !== option)
                              : [...current, option];
                            setEditing({ ...editing, skinTypes: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            assigned
                              ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                              : 'bg-white text-[#171c18] border-[#e6ebe6] hover:border-[#388e3c]'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-1">
                  <div className="text-[11px] font-bold text-[#171c18] mb-1.5">
                    Targeted Skin Concerns
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SKIN_CONCERN_OPTIONS.map((option) => {
                      const assigned = (editing.skinConcerns || []).includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            const current = editing.skinConcerns || [];
                            const next = assigned
                              ? current.filter((item) => item !== option)
                              : [...current, option];
                            setEditing({ ...editing, skinConcerns: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            assigned
                              ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                              : 'bg-white text-[#171c18] border-[#e6ebe6] hover:border-[#388e3c]'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Images Manager */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
                    Product Images (Reorder, Set Main, Alt Text)
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] text-white font-bold text-[11px]"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Add / Upload Image</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={quickImageUrl}
                    onChange={(e) => setQuickImageUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddQuickImageUrl();
                      }
                    }}
                    placeholder="Paste external image URL (Google, Facebook, Drive, HTTPS)..."
                    className="flex-1 bg-white border border-[#e6ebe6] rounded-lg px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                  {quickImageUrl.trim() && (
                    <div className="w-8 h-8 rounded bg-white border border-[#e6ebe6] flex items-center justify-center overflow-hidden shrink-0">
                      <StoreImage
                        src={quickImageUrl}
                        alt="URL preview"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!quickImageUrl.trim()}
                    onClick={handleAddQuickImageUrl}
                    className="px-3 py-1.5 rounded-lg bg-[#388e3c] hover:bg-[#1b5e20] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                  >
                    Add Image URL
                  </button>
                </div>

                {(editing.galleryMeta || []).length === 0 ? (
                  <p className="text-[#4a554a]">No images selected yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(editing.galleryMeta || []).map((imgMeta, idx) => (
                      <div
                        key={`${imgMeta.url}-${idx}`}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-3 bg-white p-2.5 rounded-lg border border-[#e6ebe6]"
                      >
                        <StoreImage
                          src={imgMeta.url}
                          alt={imgMeta.altText || editing.name}
                          className="w-12 h-12 object-contain rounded bg-[#f5f7f5] p-1 shrink-0"
                        />
                        <input
                          type="text"
                          value={imgMeta.altText || ''}
                          onChange={(e) => {
                            const next = [...(editing.galleryMeta || [])];
                            next[idx] = { ...next[idx], altText: e.target.value };
                            setEditing({ ...editing, galleryMeta: next });
                          }}
                          placeholder="Image alt text..."
                          className="flex-1 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (editing.galleryMeta || []).map((item, i) => ({
                              ...item,
                              isMain: i === idx,
                            }));
                            setEditing(syncGalleryDraft(editing, next, imgMeta.url));
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${
                            imgMeta.isMain || idx === 0
                              ? 'bg-[#e8f5e9] text-[#1b5e20]'
                              : 'bg-[#f5f7f5] text-[#4a554a]'
                          }`}
                        >
                          {imgMeta.isMain ? 'Main Image' : 'Set Main'}
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...(editing.galleryMeta || [])];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, moved);
                            setEditing(syncGalleryDraft(editing, next));
                          }}
                          className="p-1 text-[#4a554a] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (editing.galleryMeta || []).length - 1}
                          onClick={() => {
                            const next = [...(editing.galleryMeta || [])];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, moved);
                            setEditing(syncGalleryDraft(editing, next));
                          }}
                          className="p-1 text-[#4a554a] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const filteredMeta = (editing.galleryMeta || []).filter(
                              (_, i) => i !== idx
                            );
                            const ensuredMeta =
                              filteredMeta.length > 0 && !filteredMeta.some((m) => m.isMain)
                                ? filteredMeta.map((m, i) => ({ ...m, isMain: i === 0 }))
                                : filteredMeta;
                            setEditing(syncGalleryDraft(editing, ensuredMeta));
                          }}
                          className="p-1 text-[#ba1a1a]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Variants Builder */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
                    Product Variants (Pack / Size Options)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextVar: ProductVariant = {
                        id: `var-${Date.now().toString(36)}`,
                        label: 'Value Bundle',
                        priceLkr: editing.priceLkr,
                        stockQuantity: 10,
                      };
                      setEditing({
                        ...editing,
                        variants: [...(editing.variants || []), nextVar],
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[11px] font-bold text-[#1b5e20]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Variant</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {(editing.variants || []).map((v, idx) => (
                    <div
                      key={v.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-white p-2.5 rounded-lg border border-[#e6ebe6] items-center"
                    >
                      <input
                        type="text"
                        value={v.label}
                        onChange={(e) => {
                          const next = [...editing.variants];
                          next[idx] = { ...v, label: e.target.value };
                          setEditing({ ...editing, variants: next });
                        }}
                        placeholder="Label (e.g. 50ml Bottle)"
                        className="sm:col-span-5 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                      />
                      <input
                        type="number"
                        value={idx === 0 ? editing.priceLkr : v.priceLkr}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          const next = [...editing.variants];
                          next[idx] = { ...v, priceLkr: nextVal };
                          setEditing({
                            ...editing,
                            priceLkr: idx === 0 ? nextVal : editing.priceLkr,
                            variants: next,
                          });
                        }}
                        placeholder="Price LKR"
                        className="sm:col-span-3 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 tabular-nums"
                      />
                      <input
                        type="text"
                        value={v.badgeText || ''}
                        onChange={(e) => {
                          const next = [...editing.variants];
                          next[idx] = { ...v, badgeText: e.target.value };
                          setEditing({ ...editing, variants: next });
                        }}
                        placeholder="Badge (optional)"
                        className="sm:col-span-3 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            variants: editing.variants.filter((_, i) => i !== idx),
                          })
                        }
                        className="sm:col-span-1 text-[#ba1a1a] flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Specifications & Benefits */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#171c18] text-[11px] uppercase">
                      Specifications
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          specifications: [
                            ...(editing.specifications || []),
                            { label: 'Specification', value: 'Details' },
                          ] as ProductSpecification[],
                        })
                      }
                      className="text-[11px] font-bold text-[#1b5e20]"
                    >
                      + Add Spec
                    </button>
                  </div>
                  {(editing.specifications || []).map((spec, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={spec.label}
                        onChange={(e) => {
                          const next = [...(editing.specifications || [])];
                          next[idx] = { ...spec, label: e.target.value };
                          setEditing({ ...editing, specifications: next });
                        }}
                        className="w-1/3 bg-white border border-[#e6ebe6] rounded px-2 py-1"
                      />
                      <input
                        type="text"
                        value={spec.value}
                        onChange={(e) => {
                          const next = [...(editing.specifications || [])];
                          next[idx] = { ...spec, value: e.target.value };
                          setEditing({ ...editing, specifications: next });
                        }}
                        className="flex-1 bg-white border border-[#e6ebe6] rounded px-2 py-1"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            specifications: (editing.specifications || []).filter(
                              (_, i) => i !== idx
                            ),
                          })
                        }
                        className="text-[#ba1a1a]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#171c18] text-[11px] uppercase">
                      Key Benefits (1 per line)
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={(editing.benefits || []).join('\n')}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        benefits: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded px-2.5 py-2"
                  />
                </div>
              </div>

              {/* SEO Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#e6ebe6]">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">SEO Title Override</label>
                  <input
                    type="text"
                    value={editing.seoTitle || ''}
                    onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })}
                    placeholder={`${editing.name} | HI OPPA`}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    SEO Description Override
                  </label>
                  <input
                    type="text"
                    value={editing.seoDescription || ''}
                    onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveEditing('draft')}
                  className="px-4 py-2 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold uppercase tracking-wider"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveEditing('published')}
                  className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
                >
                  {saving ? 'Saving...' : 'Save & Publish'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        defaultMediaType="product"
        accept="image"
        onSelect={(url, item) => {
          if (!editing) return;
          const prevMeta = editing.galleryMeta || [];
          const nextMeta: GalleryImageMeta[] = [
            ...prevMeta,
            {
              url,
              altText: item?.altText || editing.name,
              isMain: prevMeta.length === 0,
            },
          ];
          setEditing(syncGalleryDraft(editing, nextMeta));
        }}
      />
    </AdminShell>
  );
}

export default function AdminProductsPage() {
  return (
    <AdminGuard>
      <ProductsManagementContent />
    </AdminGuard>
  );
}
