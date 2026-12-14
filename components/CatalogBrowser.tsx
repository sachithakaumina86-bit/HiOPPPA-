'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
  HeartPulse,
  LayoutGrid,
  List,
  MessageCircle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import {
  buildSkincareAdviceWhatsAppUrl,
  matchesSkincareFilters,
  SKIN_CONCERN_OPTIONS,
  SKIN_TYPE_OPTIONS,
} from '@/lib/skincare';
import { MainCategorySlug, Product } from '@/lib/types';
import { useCms } from './CmsContext';
import { ProductCard } from './ProductCard';
import { useStore } from './StoreContext';

interface CatalogBrowserProps {
  title: string;
  subtitle: string;
  breadcrumbLabel: string;
  lockedCategory?: MainCategorySlug;
  lockedBrandSlug?: string;
  initialQuery?: string;
  initialCollection?: string;
}

type SortOption = 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'popularity';

export function CatalogBrowser({
  title,
  subtitle,
  breadcrumbLabel,
  lockedCategory,
  lockedBrandSlug,
  initialQuery = '',
  initialCollection = 'all',
}: CatalogBrowserProps) {
  const { products, categories, brands, collections, contactSettings, websiteSettings } = useCms();
  const { showToast } = useStore();

  const maxCatalogPrice = useMemo(() => {
    const highest = products.reduce((max, p) => Math.max(max, p.priceLkr), 25000);
    return Math.max(25000, Math.ceil(highest / 1000) * 1000);
  }, [products]);

  const [selectedCategories, setSelectedCategories] = useState<MainCategorySlug[]>(
    lockedCategory ? [lockedCategory] : []
  );
  const [selectedBrands, setSelectedBrands] = useState<string[]>(
    lockedBrandSlug ? [lockedBrandSlug] : []
  );
  const [selectedSkinTypes, setSelectedSkinTypes] = useState<string[]>([]);
  const [selectedSkinConcerns, setSelectedSkinConcerns] = useState<string[]>([]);
  const [brandSearch, setBrandSearch] = useState('');
  const [customMinPrice, setCustomMinPrice] = useState<number | null>(null);
  const [customMaxPrice, setCustomMaxPrice] = useState<number | null>(null);
  const [pendingMinInput, setPendingMinInput] = useState<string | null>(null);
  const [pendingMaxInput, setPendingMaxInput] = useState<string | null>(null);
  const [collectionFilter, setCollectionFilter] = useState<string>(initialCollection || 'all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [page, setPage] = useState(1);

  const pageSize = 8;
  const minPrice = customMinPrice ?? 0;
  const maxPrice = customMaxPrice ?? maxCatalogPrice;
  const pendingMin = pendingMinInput ?? String(minPrice);
  const pendingMax = pendingMaxInput ?? String(maxPrice);

  const toggleCategory = (slug: MainCategorySlug) => {
    if (lockedCategory) return;
    setSelectedCategories((prev) =>
      prev.includes(slug) ? prev.filter((c) => c !== slug) : [...prev, slug]
    );
    setPage(1);
  };

  const toggleBrand = (slug: string) => {
    if (lockedBrandSlug) return;
    setSelectedBrands((prev) =>
      prev.includes(slug) ? prev.filter((b) => b !== slug) : [...prev, slug]
    );
    setPage(1);
  };

  const toggleSkinType = (option: string) => {
    setSelectedSkinTypes((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
    setPage(1);
  };

  const toggleSkinConcern = (option: string) => {
    setSelectedSkinConcerns((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
    setPage(1);
  };

  const applyPriceRange = () => {
    const parsedMin = Math.max(0, Number(pendingMin.replace(/[^\d]/g, '')) || 0);
    const parsedMax = Math.max(
      parsedMin,
      Number(pendingMax.replace(/[^\d]/g, '')) || maxCatalogPrice
    );
    setCustomMinPrice(parsedMin);
    setCustomMaxPrice(parsedMax);
    setPendingMinInput(String(parsedMin));
    setPendingMaxInput(String(parsedMax));
    setPage(1);
  };

  const resetAllFilters = () => {
    setSelectedCategories(lockedCategory ? [lockedCategory] : []);
    setSelectedBrands(lockedBrandSlug ? [lockedBrandSlug] : []);
    setSelectedSkinTypes([]);
    setSelectedSkinConcerns([]);
    setCustomMinPrice(null);
    setCustomMaxPrice(null);
    setPendingMinInput(null);
    setPendingMaxInput(null);
    setCollectionFilter('all');
    setInStockOnly(false);
    setSearchTerm(initialQuery || '');
    setPage(1);
  };

  const skincareAdvice = useMemo(
    () =>
      buildSkincareAdviceWhatsAppUrl({
        whatsappNumber: contactSettings.whatsappNumber,
        skinTypes: selectedSkinTypes,
        skinConcerns: selectedSkinConcerns,
      }),
    [contactSettings.whatsappNumber, selectedSkinConcerns, selectedSkinTypes]
  );

  const hasActiveFilters =
    (!lockedCategory && selectedCategories.length > 0) ||
    (!lockedBrandSlug && selectedBrands.length > 0) ||
    selectedSkinTypes.length > 0 ||
    selectedSkinConcerns.length > 0 ||
    customMinPrice !== null ||
    customMaxPrice !== null ||
    collectionFilter !== 'all' ||
    inStockOnly ||
    Boolean(searchTerm.trim());

  const effectiveMaxPrice = Math.max(maxPrice, 0);

  const filteredProducts = useMemo<Product[]>(() => {
    let list = [...products];

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.mainCategoryLabel.toLowerCase().includes(q)
      );
    }

    if (selectedCategories.length > 0) {
      list = list.filter((p) => selectedCategories.includes(p.mainCategory));
    }

    if (selectedBrands.length > 0) {
      list = list.filter((p) => selectedBrands.includes(p.brandSlug));
    }

    list = list.filter((p) => p.priceLkr >= minPrice && p.priceLkr <= effectiveMaxPrice);

    if (collectionFilter && collectionFilter !== 'all') {
      const matchedCol = collections.find(
        (c) => c.slug === collectionFilter || c.id === collectionFilter
      );
      if (matchedCol) {
        list = list.filter(
          (p) =>
            matchedCol.productIds.includes(p.id) ||
            Boolean(p.collectionSlugs?.includes(matchedCol.slug)) ||
            (collectionFilter === 'new' && p.isNewArrival) ||
            (collectionFilter === 'bestsellers' && (p.isBestSeller || p.isFeatured)) ||
            (collectionFilter === 'offers' && (p.isSpecialOffer || Boolean(p.originalPriceLkr)))
        );
      } else if (collectionFilter === 'new') {
        list = list.filter((p) => p.isNewArrival);
      } else if (collectionFilter === 'bestsellers') {
        list = list.filter((p) => p.isBestSeller || p.isFeatured);
      } else if (collectionFilter === 'offers') {
        list = list.filter((p) => p.isSpecialOffer || Boolean(p.originalPriceLkr));
      } else {
        list = list.filter((p) => Boolean(p.collectionSlugs?.includes(collectionFilter)));
      }
    }

    if (inStockOnly) {
      list = list.filter((p) => p.availabilityStatus !== 'out_of_stock');
    }

    if (selectedSkinTypes.length > 0 || selectedSkinConcerns.length > 0) {
      list = list.filter((p) =>
        matchesSkincareFilters(p, selectedSkinTypes, selectedSkinConcerns)
      );
    }

    switch (sortBy) {
      case 'price-asc':
        list.sort((a, b) => a.priceLkr - b.priceLkr);
        break;
      case 'price-desc':
        list.sort((a, b) => b.priceLkr - a.priceLkr);
        break;
      case 'newest':
        list.sort((a, b) => Number(Boolean(b.isNewArrival)) - Number(Boolean(a.isNewArrival)));
        break;
      case 'popularity':
        list.sort((a, b) => b.reviewCount - a.reviewCount);
        break;
      default:
        list.sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
    }

    return list;
  }, [
    collectionFilter,
    collections,
    effectiveMaxPrice,
    inStockOnly,
    minPrice,
    products,
    searchTerm,
    selectedBrands,
    selectedCategories,
    selectedSkinConcerns,
    selectedSkinTypes,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedProducts = filteredProducts.slice((safePage - 1) * pageSize, safePage * pageSize);

  const visibleBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return brands.filter((b) => !q || b.name.toLowerCase().includes(q));
  }, [brandSearch, brands]);

  const collectionChips = useMemo(() => {
    const base = [{ id: 'all', label: 'All Imports' }];
    const dynamic = collections.map((c) => ({ id: c.slug, label: c.title }));
    return [...base, ...dynamic];
  }, [collections]);

  const skincareAdvice = useMemo(
    () =>
      buildSkincareAdviceWhatsAppUrl({
        whatsappNumber: contactSettings.whatsappNumber,
        skinTypes: selectedSkinTypes,
        skinConcerns: selectedSkinConcerns,
      }),
    [contactSettings.whatsappNumber, selectedSkinConcerns, selectedSkinTypes]
  );

  const hasAnyActiveFilter =
    Boolean(searchTerm.trim()) ||
    (!lockedCategory && selectedCategories.length > 0) ||
    (!lockedBrandSlug && selectedBrands.length > 0) ||
    selectedSkinTypes.length > 0 ||
    selectedSkinConcerns.length > 0 ||
    customMinPrice !== null ||
    customMaxPrice !== null ||
    collectionFilter !== 'all' ||
    inStockOnly;

  const filterSidebarContent = (
    <div className="bg-white rounded-xl p-5 border border-[#e2e8e2] shadow-xs flex flex-col gap-6">
      <div className="flex items-center justify-between pb-3 border-b border-[#e2e8e2]">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#1b5e20]" />
          <h2 className="text-base font-bold text-[#171c18]">Filter Goods</h2>
        </div>
        <button
          type="button"
          onClick={resetAllFilters}
          className="text-[11px] font-bold text-[#388e3c] hover:text-[#1b5e20] uppercase tracking-wider"
        >
          Reset All
        </button>
      </div>

      {/* Categories */}
      {!lockedCategory && (
        <div className="flex flex-col gap-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
            Korean Categories
          </span>
          <ul className="space-y-2.5 text-xs text-[#171c18]">
            {categories.map((cat) => {
              const count = products.filter((p) => p.mainCategory === cat.slug).length;
              const checked = selectedCategories.includes(cat.slug);
              return (
                <li key={cat.slug} className="flex items-center justify-between">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategory(cat.slug)}
                      className="w-4 h-4 rounded accent-[#1b5e20] cursor-pointer"
                    />
                    <span className={checked ? 'font-bold text-[#1b5e20]' : 'font-medium'}>
                      {cat.name} {cat.subtitle ? `(${cat.subtitle})` : ''}
                    </span>
                  </label>
                  <span className="text-[11px] font-semibold text-[#4a554a] bg-[#f0f5ee] px-2 py-0.5 rounded-full tabular-nums">
                    {count}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Brands */}
      {!lockedBrandSlug && (
        <div className="flex flex-col gap-3 pt-4 border-t border-[#e2e8e2]">
          <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
            Featured Brands
          </span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={brandSearch}
              onChange={(e) => setBrandSearch(e.target.value)}
              placeholder="Search brand..."
              className="w-full bg-[#f5f7f5] text-xs pl-8 pr-3 py-2 rounded-lg border border-[#e2e8e2] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {visibleBrands.map((brand) => {
              const count = products.filter((p) => p.brandSlug === brand.slug).length;
              const checked = selectedBrands.includes(brand.slug);
              return (
                <label
                  key={brand.slug}
                  className="flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBrand(brand.slug)}
                      className="w-4 h-4 rounded accent-[#1b5e20] cursor-pointer"
                    />
                    <span className={checked ? 'font-bold text-[#1b5e20]' : 'text-[#171c18]'}>
                      {brand.name}
                    </span>
                  </span>
                  <span className="text-[11px] text-[#717a6d] tabular-nums">{count}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div className="flex flex-col gap-3 pt-4 border-t border-[#e2e8e2]">
        <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
          Price Range ({websiteSettings.currencyCode || 'LKR'})
        </span>
        <input
          type="range"
          min={0}
          max={maxCatalogPrice}
          step={100}
          value={Math.min(maxCatalogPrice, Number(pendingMax.replace(/[^\d]/g, '')) || maxCatalogPrice)}
          onChange={(e) => {
            setPendingMaxInput(e.target.value);
            setCustomMaxPrice(Number(e.target.value));
            setPage(1);
          }}
          className="w-full accent-[#1b5e20] cursor-pointer"
        />
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <span className="text-[10px] font-bold uppercase text-[#4a554a]">Min Price</span>
            <div className="relative mt-1">
              <span className="absolute left-2.5 top-2 text-[11px] font-semibold text-[#717a6d]">
                {websiteSettings.currencySymbol || 'Rs.'}
              </span>
              <input
                type="text"
                value={pendingMin}
                onChange={(e) => setPendingMinInput(e.target.value)}
                className="w-full bg-[#f5f7f5] border border-[#e2e8e2] text-xs font-bold pl-9 pr-2 py-1.5 rounded-lg tabular-nums focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-[#4a554a]">Max Price</span>
            <div className="relative mt-1">
              <span className="absolute left-2.5 top-2 text-[11px] font-semibold text-[#717a6d]">
                {websiteSettings.currencySymbol || 'Rs.'}
              </span>
              <input
                type="text"
                value={pendingMax}
                onChange={(e) => setPendingMaxInput(e.target.value)}
                className="w-full bg-[#f5f7f5] border border-[#e2e8e2] text-xs font-bold pl-9 pr-2 py-1.5 rounded-lg tabular-nums focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={applyPriceRange}
          className="w-full bg-[#388e3c] hover:bg-[#1b5e20] text-white text-xs font-bold py-2 rounded-lg transition-colors uppercase tracking-wider"
        >
          Apply Filter
        </button>
      </div>

      {/* Product Collections */}
      <div className="flex flex-col gap-3 pt-4 border-t border-[#e2e8e2]">
        <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
          Product Collections
        </span>
        <div className="flex flex-wrap gap-1.5">
          {collectionChips.map((col) => {
            const active = collectionFilter === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  setCollectionFilter(col.id);
                  setPage(1);
                }}
                className={`text-[11px] font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors border ${
                  active
                    ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                    : 'bg-[#f5f7f5] text-[#171c18] border-[#e2e8e2] hover:bg-[#e8f5e9]'
                }`}
              >
                {col.id === 'bestsellers' && <Flame className="w-3 h-3" />}
                {col.id === 'new' && <Sparkles className="w-3 h-3" />}
                <span>{col.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Skin Type */}
      <div className="flex flex-col gap-3 pt-4 border-t border-[#e2e8e2]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
            Skin Type
          </span>
          {selectedSkinTypes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedSkinTypes([]);
                setPage(1);
              }}
              className="text-[10px] font-bold text-[#388e3c] hover:text-[#1b5e20] uppercase"
            >
              Clear
            </button>
          )}
        </div>
        <ul className="space-y-2 text-xs text-[#171c18]">
          {SKIN_TYPE_OPTIONS.map((option) => {
            const count = products.filter((p) => matchesSkincareFilters(p, [option], [])).length;
            const checked = selectedSkinTypes.includes(option);
            return (
              <li key={option} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSkinType(option)}
                    className="w-4 h-4 rounded accent-[#1b5e20] cursor-pointer shrink-0"
                  />
                  <span className={checked ? 'font-bold text-[#1b5e20]' : 'font-medium'}>
                    {option}
                  </span>
                </label>
                <span className="text-[11px] font-semibold text-[#4a554a] bg-[#f0f5ee] px-2 py-0.5 rounded-full tabular-nums shrink-0">
                  {count}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Skin Concern */}
      <div className="flex flex-col gap-3 pt-4 border-t border-[#e2e8e2]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
            Skin Concern
          </span>
          {selectedSkinConcerns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedSkinConcerns([]);
                setPage(1);
              }}
              className="text-[10px] font-bold text-[#388e3c] hover:text-[#1b5e20] uppercase"
            >
              Clear
            </button>
          )}
        </div>
        <ul className="space-y-2 text-xs text-[#171c18]">
          {SKIN_CONCERN_OPTIONS.map((option) => {
            const count = products.filter((p) => matchesSkincareFilters(p, [], [option])).length;
            const checked = selectedSkinConcerns.includes(option);
            return (
              <li key={option} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSkinConcern(option)}
                    className="w-4 h-4 rounded accent-[#1b5e20] cursor-pointer shrink-0"
                  />
                  <span className={checked ? 'font-bold text-[#1b5e20]' : 'font-medium'}>
                    {option}
                  </span>
                </label>
                <span className="text-[11px] font-semibold text-[#4a554a] bg-[#f0f5ee] px-2 py-0.5 rounded-full tabular-nums shrink-0">
                  {count}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Stock Availability */}
      <div className="flex flex-col gap-2.5 pt-4 border-t border-[#e2e8e2]">
        <span className="text-xs font-bold uppercase tracking-wider text-[#171c18]">
          Availability
        </span>
        <label className="flex items-center gap-2.5 cursor-pointer text-xs">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="w-4 h-4 rounded accent-[#1b5e20]"
          />
          <span>Available / Ready to Order Only</span>
        </label>
      </div>

      {/* Contextual WhatsApp Skincare Advice */}
      <div className="bg-[#e8f5e9] rounded-lg p-4 border border-[#81c784]/50 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[#1b5e20]">
          <MessageCircle className="w-4 h-4" />
          <span className="text-[11px] uppercase font-extrabold tracking-wider">
            Need Skincare Advice?
          </span>
        </div>
        <p className="text-xs text-[#4a554a] leading-relaxed">
          {selectedSkinTypes.length > 0 || selectedSkinConcerns.length > 0
            ? 'Chat with our Korean skincare advisor on WhatsApp with your selected skin preferences pre-filled.'
            : 'Unsure which K-Beauty routine fits your skin? Message our team on WhatsApp for tailored guidance.'}
        </p>
        {skincareAdvice.configured && skincareAdvice.url ? (
          <a
            href={skincareAdvice.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Ask on WhatsApp</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() =>
              showToast(
                'WhatsApp skincare advisor number is not configured yet. Please visit our Contact page.',
                'error'
              )
            }
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#1b5e20]/80 hover:bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Ask on WhatsApp</span>
          </button>
        )}
      </div>

      {/* Official Partner Box */}
      <div className="bg-[#f0f5ee] rounded-lg p-4 border border-[#e2e8e2]">
        <div className="flex items-center gap-1.5 text-[#388e3c] mb-1">
          <ShieldCheck className="w-4 h-4" />
          <span className="text-[11px] uppercase font-bold tracking-wider">Official Partner</span>
        </div>
        <p className="text-xs text-[#4a554a] leading-relaxed">
          All Korean cosmetics and edibles imported under Hanguk Eco Trade Lanka curation with batch
          lot tracking.
        </p>
      </div>
    </div>
  );

  return (
    <div className="w-full bg-[#f5f7f5] min-h-screen">
      {/* Top Category Banner */}
      <section className="w-full bg-[#f0f5ee] border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4a554a]"
            >
              <Link href="/" className="hover:text-[#1b5e20] transition-colors">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-[#717a6d]" />
              <span className="text-[#1b5e20] font-bold">{breadcrumbLabel}</span>
            </nav>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-[#4a554a]">
              <span className="flex items-center gap-1.5 text-[#388e3c]">
                <span className="w-2 h-2 rounded-full bg-[#388e3c] animate-pulse" />
                Direct Air Freight Inbound
              </span>
              <span>/</span>
              <span className="text-[#171c18]">Authentic Korean Catalogue</span>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h1 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
                {title}
              </h1>
              <p className="text-sm text-[#4a554a] mt-1.5 leading-relaxed">{subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-lg border border-[#e2e8e2] shadow-xs">
                <BadgeCheck className="w-5 h-5 text-[#1b5e20]" />
                <div>
                  <div className="text-[10px] text-[#4a554a] uppercase">Customs Cleared</div>
                  <div className="text-xs font-bold text-[#171c18]">Authentic Import</div>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-lg border border-[#e2e8e2] shadow-xs">
                <HeartPulse className="w-5 h-5 text-[#388e3c]" />
                <div>
                  <div className="text-[10px] text-[#4a554a] uppercase">Optimal Freshness</div>
                  <div className="text-xs font-bold text-[#171c18]">Batch Tracked</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Controls Bar */}
      <section className="sticky top-[80px] z-30 bg-white/95 backdrop-blur border-b border-[#e2e8e2] shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e2e8e2] bg-[#f5f7f5] text-xs font-bold text-[#171c18]"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#1b5e20]" />
              <span>Filters</span>
            </button>

            <span className="text-xs font-semibold text-[#171c18]">
              Showing <span className="text-[#1b5e20] font-bold">{filteredProducts.length}</span>{' '}
              Korean imports
            </span>

            {searchTerm && (
              <span className="inline-flex items-center gap-1 bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold px-2.5 py-1 rounded">
                Search: &ldquo;{searchTerm}&rdquo;
                <button
                  type="button"
                  aria-label="Clear search term"
                  onClick={() => setSearchTerm('')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}

            {selectedSkinTypes.map((st) => (
              <span
                key={st}
                className="inline-flex items-center gap-1 bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold px-2.5 py-1 rounded"
              >
                {st}
                <button
                  type="button"
                  aria-label={`Remove ${st} filter`}
                  onClick={() => toggleSkinType(st)}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}

            {selectedSkinConcerns.map((sc) => (
              <span
                key={sc}
                className="inline-flex items-center gap-1 bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold px-2.5 py-1 rounded"
              >
                {sc}
                <button
                  type="button"
                  aria-label={`Remove ${sc} filter`}
                  onClick={() => toggleSkinConcern(sc)}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-[11px] font-bold text-[#388e3c] hover:text-[#1b5e20] underline"
              >
                Clear Filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center bg-[#f5f7f5] p-1 rounded-lg border border-[#e2e8e2]">
              <button
                type="button"
                aria-label="Grid View"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#1b5e20] shadow-xs'
                    : 'text-[#717a6d] hover:text-[#171c18]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="List View"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white text-[#1b5e20] shadow-xs'
                    : 'text-[#717a6d] hover:text-[#171c18]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 bg-[#f5f7f5] border border-[#e2e8e2] px-3 py-1.5 rounded-lg">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4a554a] hidden sm:inline">
                Sort By:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort products"
                className="bg-transparent text-xs font-bold text-[#171c18] focus:outline-none cursor-pointer"
              >
                <option value="featured">Featured Curation</option>
                <option value="newest">New Arrivals</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="popularity">Most Popular</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Main 12-Column Listing Grid */}
      <section className="max-w-[1440px] mx-auto px-4 md:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block lg:col-span-3">{filterSidebarContent}</aside>

          {/* Product Grid */}
          <div className="lg:col-span-9 flex flex-col gap-8">
            {paginatedProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#e2e8e2] p-12 text-center">
                <h3 className="text-lg font-bold text-[#171c18]">
                  No Korean products match your selected filters
                </h3>
                <p className="text-xs text-[#4a554a] mt-1.5 mb-5">
                  Try widening your LKR price range or resetting active category/brand filters.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-6 py-2.5 bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider rounded-lg"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5'
                    : 'grid grid-cols-1 gap-4'
                }
              >
                {paginatedProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    variant="catalog"
                    viewMode={viewMode}
                  />
                ))}
              </div>
            )}

            {/* Editorial Freight Banner */}
            <div className="bg-[#1b5e20] text-white rounded-2xl p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-md">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-1.5 bg-[#388e3c]/60 text-[#94f990] text-[11px] font-bold px-3 py-1 rounded uppercase mb-2">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Direct Seoul-Colombo Air Freight</span>
                </div>
                <h2 className="text-xl md:text-2xl font-extrabold leading-tight">
                  Direct Air Freight Restocks Every Tuesday
                </h2>
                <p className="text-xs md:text-sm text-white/80 mt-1.5 leading-relaxed">
                  Looking for hard-to-find Seoul skincare or bulk ramyun packs? Contact our Matara
                  Headquarters team for restock alerts or personalized routine advice.
                </p>
                <div className="flex flex-wrap items-center gap-4 mt-4">
                  <Link
                    href="/contact"
                    className="bg-[#94f990] text-[#002204] hover:bg-white text-xs font-bold px-5 py-2.5 rounded-lg uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>Order Concierge</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
              <div className="w-28 h-28 rounded-full border border-dashed border-[#94f990]/40 flex items-center justify-center shrink-0">
                <span className="font-hangul text-3xl font-bold text-[#94f990]/70">한국</span>
              </div>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav
                aria-label="Catalog pagination"
                className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-[#e2e8e2]"
              >
                <div className="text-xs text-[#4a554a]">
                  Showing{' '}
                  <strong className="text-[#171c18]">
                    {(safePage - 1) * pageSize + 1} –{' '}
                    {Math.min(safePage * pageSize, filteredProducts.length)}
                  </strong>{' '}
                  of <strong className="text-[#171c18]">{filteredProducts.length}</strong> Korean
                  imports
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-[#e2e8e2] text-xs font-bold text-[#171c18] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPage(n)}
                      className={`w-9 h-9 rounded-lg text-xs font-bold transition-colors ${
                        n === safePage
                          ? 'bg-[#1b5e20] text-white'
                          : 'bg-white border border-[#e2e8e2] text-[#171c18] hover:bg-[#e8f5e9]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-[#e2e8e2] text-xs font-bold text-[#171c18] disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </nav>
            )}
          </div>
        </div>
      </section>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-[75] lg:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileFilterOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-80 max-w-[90vw] bg-[#f5f7f5] z-10 p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Filter Korean Catalogue
              </span>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="p-1.5 rounded-lg bg-white border border-[#e2e8e2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {filterSidebarContent}
          </div>
        </div>
      )}
    </div>
  );
}
