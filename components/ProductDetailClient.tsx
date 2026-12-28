'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Droplets,
  Flame,
  FlaskConical,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Target,
  Truck,
  X,
  ZoomIn,
  Zap,
} from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import {
  ProductDetailTabId,
  resolveProductDisplayContent,
} from '@/lib/product-content';
import {
  formatVariantAttributesLabel,
  getEffectiveVariantsForStorefront,
  getVariantOriginalPriceLkr,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
} from '@/lib/variations';
import { Product } from '@/lib/types';
import { useCms } from './CmsContext';
import { ProductCard } from './ProductCard';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

export function ProductDetailClient({
  product: initialProduct,
  slug,
}: {
  product?: Product;
  slug?: string;
}) {
  const router = useRouter();
  const {
    loaded,
    products,
    getProductById,
    getProductBySlug,
    footerSettings,
    buildWhatsAppUrl,
  } = useCms();
  const {
    addToCart,
    isWishlisted,
    toggleWishlist,
    trackProductView,
    recentlyViewedIds,
    showToast,
  } = useStore();

  const product = useMemo(() => {
    if (slug) {
      return getProductBySlug(slug) || (initialProduct ? getProductById(initialProduct.id) : undefined) || initialProduct;
    }
    if (initialProduct) {
      return getProductById(initialProduct.id) || getProductBySlug(initialProduct.slug) || initialProduct;
    }
    return undefined;
  }, [getProductById, getProductBySlug, initialProduct, slug]);

  const initialVariants = getEffectiveVariantsForStorefront(product);
  const initialDefaultVariant =
    initialVariants.find((v) => (v.stockQuantity || 0) > 0) || initialVariants[0];

  const [selectedVariantId, setSelectedVariantId] = useState(
    initialDefaultVariant?.id || ''
  );
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<ProductDetailTabId>('details');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  const displayContent = useMemo(
    () => (product ? resolveProductDisplayContent(product) : null),
    [product]
  );

  useEffect(() => {
    if (product?.id) {
      trackProductView(product.id);
    }
  }, [product?.id, trackProductView]);

  if (!product) {
    if (!loaded) {
      return (
        <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
          <div className="max-w-[1440px] mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-12 text-center">
            <div className="w-10 h-10 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-[#4a554a]">Loading Korean product details...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-10 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-[#171c18]">Product Not Found</h1>
          <p className="text-sm text-[#4a554a]">
            This item may have been archived or moved to a new collection. Explore our full Korean
            catalogue below.
          </p>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Korean Catalogue</span>
          </Link>
        </div>
      </div>
    );
  }

  const variationsEnabled = hasVariationsEnabled(product);
  const variants = getEffectiveVariantsForStorefront(product);
  const activeVariant =
    variants.find((v) => v.id === selectedVariantId) ||
    variants.find((v) => (v.stockQuantity || 0) > 0) ||
    variants[0];
  const wishlisted = isWishlisted(product.id);
  const variantOutOfStock =
    variationsEnabled &&
    product.availabilityStatus !== 'preorder' &&
    (!activeVariant || (activeVariant.stockQuantity || 0) <= 0);
  const outOfStock = product.availabilityStatus === 'out_of_stock' || variantOutOfStock;
  const maxSelectableQty =
    product.availabilityStatus === 'preorder'
      ? 50
      : Math.max(
          1,
          Math.min(
            50,
            variationsEnabled
              ? activeVariant?.stockQuantity || 0
              : activeVariant?.stockQuantity || product.stockQuantity || 50
          )
        );
  const effectiveQty = Math.min(quantity, maxSelectableQty);

  const images = (() => {
    if (product.gallery && product.gallery.length > 0) return product.gallery;
    if (product.image) return [product.image];
    return [];
  })();

  const companionProduct = product.companionProductId
    ? getProductById(product.companionProductId)
    : undefined;
  const companionVariants = companionProduct
    ? getEffectiveVariantsForStorefront(companionProduct)
    : [];
  const companionDefaultVariant =
    companionVariants.find((v) => (v.stockQuantity || 0) > 0) || companionVariants[0];
  const companionDisplayPrice = companionProduct
    ? getVariantSellingPriceLkr(companionProduct, companionDefaultVariant)
    : 0;

  const relatedProducts = products
    .filter((p) => p.id !== product.id && p.mainCategory === product.mainCategory)
    .slice(0, 4);

  const recentlyViewedProducts = recentlyViewedIds
    .filter((id) => id !== product.id)
    .map((id) => getProductById(id))
    .filter((p): p is Product => Boolean(p))
    .slice(0, 4);

  const handleAddSingle = async () => {
    if (outOfStock) return;
    await addToCart(product.id, activeVariant?.id, effectiveQty, true);
  };

  const handleBuyNow = async () => {
    if (outOfStock) return;
    await addToCart(product.id, activeVariant?.id, effectiveQty, false);
    router.push('/checkout');
  };

  const handleAddBundle = async () => {
    if (!companionProduct || outOfStock) return;
    await addToCart(product.id, activeVariant?.id, 1, false);
    await addToCart(companionProduct.id, companionDefaultVariant?.id, 1, true);
    showToast('Added Korean duo to your cart.');
  };

  const currentPrice = getVariantSellingPriceLkr(product, activeVariant);
  const currentOriginal = getVariantOriginalPriceLkr(product, activeVariant);
  const discountPct =
    currentOriginal && currentOriginal > currentPrice
      ? Math.round(((currentOriginal - currentPrice) / currentOriginal) * 100)
      : null;

  const activeStockCount = variationsEnabled
    ? activeVariant?.stockQuantity ?? 0
    : product.stockQuantity;
  const activeSku = (variationsEnabled && activeVariant?.sku) || product.sku;

  const availabilityBannerText =
    product.availabilityStatus === 'out_of_stock'
      ? 'Currently Out of Stock'
      : variantOutOfStock
      ? `Selected option (${activeVariant?.label || 'Option'}) is Out of Stock — choose another option below`
      : product.availabilityStatus === 'preorder'
      ? 'Available for Pre-Order — Scheduled Incheon Air Freight Inbound'
      : product.availabilityStatus === 'low_stock' || (activeStockCount > 0 && activeStockCount <= 5)
      ? `Low Stock (${activeStockCount} available) — Ships within 24–48 Hours across Sri Lanka`
      : `In Stock${activeStockCount > 0 ? ` (${activeStockCount} available)` : ''} — Ships within 24–48 Hours across Sri Lanka`;

  const whatsappInquiryUrl = buildWhatsAppUrl(
    `Hello HI OPPA, I would like to inquire about "${product.name}"${activeVariant ? ` (${activeVariant.label})` : ''} (SKU: ${activeSku}).`
  );

  return (
    <div className="w-full bg-[#f5f7f5]">
      {/* Breadcrumb Bar */}
      <div className="w-full bg-[#f0f5ee] border-b border-[#e2e8e2] py-3 px-4 md:px-8">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#4a554a]">
          <Link href="/" className="hover:text-[#1b5e20] transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link
            href={`/category/${product.mainCategory}`}
            className="hover:text-[#1b5e20] transition-colors"
          >
            {product.mainCategoryLabel}
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-[#4a554a]">{product.subcategory}</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-[#1b5e20] font-bold truncate min-w-0 max-w-full">{product.name}</span>
        </div>
      </div>

      {/* Main PDP Hero Container */}
      <section className="max-w-[1440px] mx-auto px-4 md:px-8 py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Gallery & Clinical Highlights */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="relative bg-white rounded-2xl border border-[#e2e8e2] shadow-xs overflow-hidden flex items-center justify-center p-6 md:p-8 group">
              <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5">
                <span className="bg-[#1b5e20] text-white text-[10px] font-bold uppercase px-2.5 py-1 rounded-full shadow-xs flex items-center gap-1">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>100% Genuine Korean Import</span>
                </span>
                <span className="bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]/50 text-[10px] font-bold uppercase px-2 py-0.5 rounded self-start">
                  {product.originTag}
                </span>
              </div>

              {images.length > 0 && (
                <button
                  type="button"
                  aria-label="Zoom image"
                  onClick={() => setZoomOpen(true)}
                  className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] hover:text-[#1b5e20] flex items-center justify-center border border-[#e2e8e2] transition-colors"
                >
                  <ZoomIn className="w-5 h-5" />
                </button>
              )}

              <div className="w-full aspect-square max-h-[460px] flex items-center justify-center overflow-hidden">
                {images.length > 0 ? (
                  <StoreImage
                    src={images[activeImageIndex] || images[0]}
                    alt={
                      product.galleryMeta?.[activeImageIndex]?.altText ||
                      product.name
                    }
                    priority
                    className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#e8f5e9] to-[#f5f7f5] rounded-xl flex flex-col items-center justify-center p-8 text-center">
                    <Sparkles className="w-12 h-12 text-[#1b5e20] mb-3" />
                    <span className="font-hangul text-lg font-bold text-[#1b5e20]">
                      한국 정품 수입원 직송
                    </span>
                    <p className="text-xs text-[#4a554a] mt-2 max-w-xs">{product.name}</p>
                  </div>
                )}
              </div>
            </div>

            {images.length > 1 && (
              <div className="grid grid-cols-4 gap-3">
                {images.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    className={`aspect-square bg-white rounded-xl p-2 border transition-all flex items-center justify-center ${
                      activeImageIndex === idx
                        ? 'border-2 border-[#1b5e20] shadow-xs'
                        : 'border-[#e2e8e2] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <StoreImage
                      src={src}
                      alt={product.galleryMeta?.[idx]?.altText || `${product.name} view ${idx + 1}`}
                      className="w-full h-full object-contain"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* 3 Clinical / Quality Highlight Cards */}
            <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5 sm:gap-3 bg-white p-3 sm:p-4 rounded-xl border border-[#e2e8e2] shadow-xs">
              <div className="flex flex-col items-center text-center gap-1 p-2.5 bg-[#f0f5ee] rounded-lg min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#1b5e20] shrink-0" />
                <span className="text-xs font-bold text-[#1b5e20] break-words w-full">Verified Origin</span>
                <span className="text-[11px] text-[#4a554a] break-words w-full">Seoul Direct</span>
              </div>
              <div className="flex flex-col items-center text-center gap-1 p-2.5 bg-[#f0f5ee] rounded-lg min-w-0">
                <Target className="w-5 h-5 text-[#388e3c] shrink-0" />
                <span className="text-xs font-bold text-[#388e3c] break-words w-full">{product.originTag}</span>
                <span className="text-[11px] text-[#4a554a] break-words w-full">{product.packSummary}</span>
              </div>
              <div className="flex flex-col items-center text-center gap-1 p-2.5 bg-[#f0f5ee] rounded-lg min-w-0">
                <Droplets className="w-5 h-5 text-[#1b5e20] shrink-0" />
                <span className="text-xs font-bold text-[#1b5e20] break-words w-full">Batch Tracked</span>
                <span className="text-[11px] text-[#4a554a] break-words w-full">{product.lotCode}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Commercial Overview & Purchase Flow */}
          <div className="lg:col-span-6 flex flex-col gap-5">
            <div className="bg-white p-4 sm:p-6 md:p-8 rounded-2xl border border-[#e2e8e2] shadow-xs flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/brand/${product.brandSlug}`}
                  className="text-xs uppercase tracking-wider text-[#388e3c] font-extrabold hover:underline flex items-center gap-1.5 min-w-0"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">{product.brand}</span>
                </Link>
                <span className="bg-[#f0f5ee] text-[#4a554a] text-[11px] font-bold px-2.5 py-1 rounded border border-[#e2e8e2] font-mono break-all">
                  SKU: {activeSku}
                </span>
              </div>

              <h1 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight leading-tight">
                {product.name}
              </h1>

              {/* Ratings & Social Proof */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1 text-[#1b5e20]">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} className="w-4 h-4 fill-[#1b5e20]" />
                  ))}
                  <span className="font-extrabold text-[#171c18] ml-1">
                    {product.rating.toFixed(1)} / 5.0
                  </span>
                </div>
                <span className="text-[#717a6d]">•</span>
                <a href="#reviews-section" className="text-[#388e3c] hover:underline font-semibold">
                  {product.reviewCount} Reviews
                </a>
                {product.soldCountLabel && (
                  <>
                    <span className="text-[#717a6d]">•</span>
                    <span className="bg-[#e8f5e9] text-[#1b5e20] px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5" />
                      <span>{product.soldCountLabel}</span>
                    </span>
                  </>
                )}
              </div>

              {/* Price & Discount */}
              <div className="flex flex-wrap items-baseline gap-3 py-1 tabular-nums">
                <span className="text-3xl md:text-4xl font-extrabold text-[#1b5e20]">
                  {formatLkr(currentPrice)}
                </span>
                {currentOriginal && currentOriginal > currentPrice && (
                  <span className="text-lg text-[#717a6d] line-through">
                    {formatLkr(currentOriginal)}
                  </span>
                )}
                {discountPct && (
                  <span className="bg-[#e8f5e9] text-[#1b5e20] text-xs px-2.5 py-1 rounded font-bold uppercase tracking-wider">
                    -{discountPct}% OFF
                  </span>
                )}
              </div>

              {/* Dispatch Badge */}
              <div className="flex items-center gap-2 bg-[#f0f5ee] px-4 py-2.5 rounded-lg text-[#1b5e20] border border-[#e2e8e2]">
                <Truck className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold">{availabilityBannerText}</span>
              </div>

              {displayContent?.topShortDescription && (
                <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                  {displayContent.topShortDescription}
                </p>
              )}

              {/* Specifications summary if present */}
              {product.specifications && product.specifications.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {product.specifications.map((spec, idx) => (
                    <div
                      key={`${spec.label}-${idx}`}
                      className="bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#4a554a]">
                        {spec.label}
                      </div>
                      <div className="text-xs font-bold text-[#171c18] mt-0.5">{spec.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Variant Selector */}
              {variants.length > 0 && (
                <div className="pt-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#171c18] block mb-2">
                    Select Option{variationsEnabled ? ` (${variants.length} Available)` : ''}:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {variants.map((v) => {
                      const active = v.id === activeVariant?.id;
                      const variantPrice = getVariantSellingPriceLkr(product, v);
                      const variantOrig = getVariantOriginalPriceLkr(product, v);
                      const attrText = formatVariantAttributesLabel(v);
                      const varOut =
                        variationsEnabled &&
                        product.availabilityStatus !== 'preorder' &&
                        (v.stockQuantity || 0) <= 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            setQuantity(1);
                          }}
                          className={`p-3 rounded-xl text-left border transition-all ${
                            active
                              ? 'bg-[#f0f5ee] border-2 border-[#1b5e20] shadow-xs'
                              : varOut
                              ? 'bg-[#f5f7f5]/60 border-[#e2e8e2] opacity-65 hover:border-[#388e3c]'
                              : 'bg-[#f5f7f5] border-[#e2e8e2] hover:border-[#388e3c]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span
                              className={`text-xs font-bold ${
                                active ? 'text-[#1b5e20]' : 'text-[#171c18]'
                              }`}
                            >
                              {v.label}
                            </span>
                            {active ? (
                              <CheckCircle2 className="w-4 h-4 text-[#1b5e20] shrink-0" />
                            ) : v.badgeText ? (
                              <span className="text-[10px] font-bold bg-white px-1.5 py-0.5 rounded border border-[#e2e8e2] shrink-0">
                                {v.badgeText}
                              </span>
                            ) : null}
                          </div>
                          {attrText && (
                            <div className="text-[10px] text-[#4a554a] mb-0.5">{attrText}</div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#4a554a] tabular-nums">
                            <span className="text-[#1b5e20] font-bold">{formatLkr(variantPrice)}</span>
                            {variantOrig && variantOrig > variantPrice && (
                              <span className="text-[10px] line-through text-[#717a6d]">
                                {formatLkr(variantOrig)}
                              </span>
                            )}
                            <span className="text-[11px] font-medium">
                              {product.availabilityStatus === 'preorder'
                                ? '(Pre-order)'
                                : v.stockQuantity > 0
                                ? `(${v.stockQuantity} in stock)`
                                : variationsEnabled
                                ? '(Out of stock)'
                                : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity & Action CTAs */}
              <div className="flex flex-col gap-3 pt-2">
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3">
                  <div className="flex items-center bg-[#f0f5ee] border border-[#e2e8e2] rounded-lg p-1 shrink-0">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-9 h-9 flex items-center justify-center rounded text-[#171c18] hover:bg-white transition-colors"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-bold tabular-nums">
                      {effectiveQty}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={effectiveQty >= maxSelectableQty}
                      onClick={() =>
                        setQuantity((q) => Math.min(maxSelectableQty, q + 1))
                      }
                      className="w-9 h-9 flex items-center justify-center rounded text-[#171c18] hover:bg-white transition-colors disabled:opacity-40"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleAddSingle}
                    className="flex-1 min-w-[140px] h-12 bg-[#388e3c] hover:bg-[#1b5e20] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
                  >
                    <ShoppingCart className="w-4 h-4 shrink-0" />
                    <span>{outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Toggle wishlist"
                    onClick={() => toggleWishlist(product.id)}
                    className={`w-12 h-12 shrink-0 rounded-lg border flex items-center justify-center transition-colors ${
                      wishlisted
                        ? 'bg-[#e8f5e9] border-[#1b5e20] text-[#1b5e20]'
                        : 'bg-[#f5f7f5] border-[#e2e8e2] text-[#4a554a] hover:text-[#1b5e20]'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${wishlisted ? 'fill-[#1b5e20]' : ''}`} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleBuyNow}
                    className="h-12 bg-[#1b5e20] hover:bg-[#388e3c] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
                  >
                    <Zap className="w-4 h-4" />
                    <span>Buy Now</span>
                  </button>
                  <a
                    href={whatsappInquiryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-12 bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] border border-[#81c784]/60 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Ask on WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Hanguk Eco Trade Assurance Guarantee */}
              <div className="bg-[#f0f5ee] rounded-xl p-4 border border-[#e2e8e2] space-y-2.5 mt-1">
                <div className="flex items-center gap-2 text-[#1b5e20] font-bold text-xs uppercase tracking-wider">
                  <BadgeCheck className="w-4 h-4" />
                  <span>Hanguk Eco Trade Assurance Guarantee</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-[#4a554a]">
                  <div className="flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-[#388e3c] shrink-0" />
                    <span>Islandwide Courier Dispatch</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#388e3c] shrink-0" />
                    <span>Cash on Delivery &amp; Bank Transfer</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#388e3c] shrink-0" />
                    <span>Direct Import ({footerSettings.registrationNo})</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <RefreshCw className="w-4 h-4 text-[#388e3c] shrink-0" />
                    <span>7-Day Unopened Returns Eligible</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Frequently Bought Together Duo */}
      {companionProduct && (
        <section className="w-full bg-[#f0f5ee] border-y border-[#e2e8e2] py-10">
          <div className="max-w-[1440px] mx-auto px-4 md:px-8">
            <div className="bg-white p-6 md:p-8 rounded-2xl border border-[#e2e8e2] shadow-sm flex flex-col gap-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#388e3c] font-bold">
                    Smart Korean Routine Duo
                  </span>
                  <h2 className="text-xl md:text-2xl font-extrabold text-[#171c18]">
                    Frequently Bought Together
                  </h2>
                </div>
                <span className="bg-[#e8f5e9] text-[#1b5e20] text-xs px-3 py-1 rounded-full font-bold self-start">
                  Curated Pairing
                </span>
              </div>

              <div className="flex flex-col lg:flex-row items-center justify-between gap-6">
                <div className="flex flex-col sm:flex-row items-center gap-4 flex-1 w-full">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2] w-full sm:w-auto flex-1">
                    <div className="w-16 h-16 bg-white rounded-lg p-1 flex items-center justify-center shrink-0">
                      {product.image ? (
                        <StoreImage
                          src={product.image}
                          alt={product.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Sparkles className="w-6 h-6 text-[#1b5e20]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] uppercase font-bold text-[#717a6d]">
                        This Item
                      </span>
                      <div className="text-sm font-bold text-[#171c18] line-clamp-1">
                        {product.name}
                      </div>
                      <div className="text-xs font-extrabold text-[#1b5e20] tabular-nums">
                        {formatLkr(currentPrice)}
                      </div>
                    </div>
                  </div>

                  <div className="w-8 h-8 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4" />
                  </div>

                  <Link
                    href={`/product/${companionProduct.slug}`}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2] hover:border-[#1b5e20] w-full sm:w-auto flex-1 min-w-0 transition-colors"
                  >
                    <div className="w-16 h-16 bg-white rounded-lg p-1 flex items-center justify-center shrink-0">
                      {companionProduct.image ? (
                        <StoreImage
                          src={companionProduct.image}
                          alt={companionProduct.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Sparkles className="w-6 h-6 text-[#1b5e20]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] uppercase font-bold text-[#388e3c]">
                        Recommended Companion
                      </span>
                      <div className="text-sm font-bold text-[#171c18] line-clamp-1">
                        {companionProduct.name}
                      </div>
                      <div className="text-xs font-extrabold text-[#1b5e20] tabular-nums">
                        {formatLkr(companionDisplayPrice)}
                      </div>
                    </div>
                  </Link>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-center lg:items-end justify-between w-full lg:w-72 p-4 bg-[#f0f5ee] rounded-xl border border-[#e2e8e2] gap-3">
                  <div className="text-left lg:text-right">
                    <div className="text-xs text-[#4a554a]">Combined Duo Total:</div>
                    <div className="text-2xl font-extrabold text-[#1b5e20] tabular-nums">
                      {formatLkr(currentPrice + companionDisplayPrice)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleAddBundle}
                    className="w-full h-11 bg-[#1b5e20] hover:bg-[#388e3c] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Add Both to Cart</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Detailed Product Information Tabs (empty sections hidden automatically) */}
      {displayContent && displayContent.tabs.length > 0 && (() => {
        const currentTab: ProductDetailTabId = displayContent.tabs.some((t) => t.id === activeTab)
          ? activeTab
          : displayContent.tabs[0].id;

        return (
          <section className="max-w-[1440px] mx-auto px-4 md:px-8 py-12">
            <div className="bg-white rounded-2xl border border-[#e2e8e2] shadow-xs overflow-hidden">
              <div className="flex flex-nowrap overflow-x-auto scrollbar-none sm:flex-wrap bg-[#f0f5ee] px-3 sm:px-4 pt-2 gap-1 border-b border-[#e2e8e2]">
                {displayContent.tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`whitespace-nowrap shrink-0 px-3.5 sm:px-5 py-3 sm:py-3.5 text-xs uppercase tracking-wider font-bold rounded-t-lg transition-all ${
                      currentTab === tab.id
                        ? 'bg-white text-[#1b5e20] shadow-xs'
                        : 'text-[#4a554a] hover:text-[#171c18]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-6 md:p-10">
                {currentTab === 'details' && (
                  <div className="space-y-5 max-w-4xl">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-[#388e3c] font-bold">
                        Authentic Korean Specification
                      </span>
                      <h3 className="text-2xl font-extrabold text-[#171c18] mt-1">
                        {product.name}
                      </h3>
                    </div>
                    {displayContent.detailsText && (
                      <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                        {displayContent.detailsText}
                      </p>
                    )}
                    {displayContent.benefits.length > 0 && (
                      <div className="space-y-2.5 text-sm text-[#171c18] pt-1">
                        {displayContent.benefits.map((benefit, idx) => (
                          <div key={idx} className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-[#388e3c] shrink-0 mt-1" />
                            <span>{benefit}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {currentTab === 'usage' && (
                  <div className="space-y-5">
                    <h3 className="text-xl font-bold text-[#171c18]">How to Use</h3>
                    {displayContent.howToUseText && (
                      <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line max-w-4xl">
                        {displayContent.howToUseText}
                      </p>
                    )}
                    {displayContent.usageSteps.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {displayContent.usageSteps.map((step) => (
                          <div
                            key={step.step}
                            className="p-5 bg-[#f0f5ee] rounded-xl border border-[#e2e8e2] space-y-2"
                          >
                            <span className="w-8 h-8 rounded-full bg-[#1b5e20] text-white flex items-center justify-center text-sm font-bold">
                              {step.step}
                            </span>
                            <h4 className="text-sm font-bold text-[#171c18]">{step.title}</h4>
                            <p className="text-xs text-[#4a554a] leading-relaxed">{step.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {currentTab === 'ingredients' && (
                  <div className="space-y-5">
                    <h3 className="text-xl font-bold text-[#171c18]">Key Ingredients</h3>
                    {displayContent.keyIngredientsText && (
                      <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line max-w-4xl">
                        {displayContent.keyIngredientsText}
                      </p>
                    )}
                    {displayContent.keyIngredients.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {displayContent.keyIngredients.map((ing) => (
                          <div
                            key={ing.name}
                            className="p-5 bg-[#f0f5ee] rounded-xl border border-[#e2e8e2] space-y-2"
                          >
                            <div className="flex items-center gap-2 text-[#1b5e20] font-bold text-sm">
                              <FlaskConical className="w-4 h-4" />
                              <span>{ing.name}</span>
                            </div>
                            <p className="text-xs text-[#4a554a] leading-relaxed">{ing.role}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {displayContent.inciFormula && (
                      <div className="p-4 bg-[#f5f7f5] rounded-lg border border-[#e2e8e2] text-xs text-[#4a554a]">
                        <strong className="text-[#171c18]">INCI / Ingredients List: </strong>
                        {displayContent.inciFormula}
                      </div>
                    )}
                  </div>
                )}

                {currentTab === 'science' && (
                  <div className="space-y-5 max-w-4xl">
                    <h3 className="text-xl font-bold text-[#171c18]">
                      Science &amp; Ingredient Science
                    </h3>
                    {displayContent.ingredientScienceText && (
                      <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                        {displayContent.ingredientScienceText}
                      </p>
                    )}
                    {displayContent.clinicalMetrics.length > 0 && (
                      <div className="bg-[#f0f5ee] rounded-xl p-6 border border-[#e2e8e2] space-y-4">
                        <h4 className="text-sm font-bold text-[#171c18]">
                          Clinical &amp; Formulation Highlights
                        </h4>
                        <div className="space-y-4">
                          {displayContent.clinicalMetrics.map((metric) => (
                            <div key={metric.label}>
                              <div className="flex justify-between text-xs font-semibold mb-1">
                                <span>{metric.label}</span>
                                <span className="font-bold text-[#1b5e20] tabular-nums">
                                  {metric.value}
                                </span>
                              </div>
                              <div className="w-full bg-[#dfe4dd] h-2.5 rounded-full overflow-hidden">
                                <div
                                  className="bg-[#388e3c] h-full rounded-full"
                                  style={{ width: `${metric.percent}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {displayContent.clinicalNote && (
                      <p className="text-xs text-[#4a554a] italic leading-relaxed">
                        {displayContent.clinicalNote}
                      </p>
                    )}
                  </div>
                )}

                {currentTab === 'importedIngredients' && (
                  <div className="space-y-4 max-w-4xl">
                    <h3 className="text-xl font-bold text-[#171c18]">Imported Ingredients</h3>
                    <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                      {displayContent.importedIngredientsText}
                    </p>
                  </div>
                )}

                {currentTab === 'shipping' && (
                  <div className="space-y-4 max-w-4xl">
                    <h3 className="text-xl font-bold text-[#171c18]">Shipping Information</h3>
                    <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                      {displayContent.shippingInformationText}
                    </p>
                  </div>
                )}

                {currentTab === 'important' && (
                  <div className="space-y-4 max-w-4xl">
                    <h3 className="text-xl font-bold text-[#171c18]">
                      Important Information &amp; Warnings
                    </h3>
                    <div className="p-5 bg-[#f5f7f5] rounded-xl border border-[#dfe4dd]">
                      <p className="text-sm text-[#4a554a] leading-relaxed whitespace-pre-line">
                        {displayContent.importantInformationText}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4 md:px-8 pb-12">
          <div className="flex items-center justify-between mb-6">
            <div>
              <span className="text-xs uppercase tracking-wider text-[#388e3c] font-bold">
                Curated Korean Selection
              </span>
              <h2 className="text-2xl font-extrabold text-[#171c18]">You May Also Like</h2>
            </div>
            <Link
              href={`/category/${product.mainCategory}`}
              className="text-xs font-bold text-[#1b5e20] hover:underline uppercase"
            >
              View Category →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {relatedProducts.map((rel) => (
              <ProductCard key={rel.id} product={rel} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewedProducts.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4 md:px-8 pb-12">
          <div className="mb-5">
            <span className="text-xs uppercase tracking-wider text-[#388e3c] font-bold">
              Your Browsing History
            </span>
            <h2 className="text-xl font-extrabold text-[#171c18]">Recently Viewed</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {recentlyViewedProducts.map((item) => (
              <ProductCard key={item.id} product={item} variant="compact" />
            ))}
          </div>
        </section>
      )}

      {/* Customer Reviews Section */}
      <section className="max-w-[1440px] mx-auto px-4 md:px-8 pb-16" id="reviews-section">
        <div className="bg-white rounded-2xl border border-[#e2e8e2] p-6 md:p-8 shadow-xs space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-4 sm:gap-6">
              <div className="flex flex-col items-center">
                <span className="text-4xl font-extrabold text-[#1b5e20] tabular-nums">
                  {product.rating.toFixed(1)}
                </span>
                <div className="flex items-center text-[#1b5e20] mt-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="w-4 h-4 fill-[#1b5e20]" />
                  ))}
                </div>
                <span className="text-xs text-[#4a554a] mt-1">
                  {product.reviewCount} ratings
                </span>
              </div>
              <div className="text-xs text-[#4a554a] max-w-md min-w-0">
                <span className="inline-block bg-[#e8f5e9] text-[#1b5e20] font-bold px-2.5 py-0.5 rounded mb-1">
                  Customer Feedback Overview
                </span>
                <p>
                  Authentic Sri Lankan buyer feedback and product ratings curated for{' '}
                  {product.name}.
                </p>
              </div>
            </div>
          </div>

          {product.sampleReviews && product.sampleReviews.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {product.sampleReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="bg-[#f0f5ee] p-4 sm:p-5 rounded-xl border border-[#e2e8e2] space-y-2"
                >
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#171c18]">{rev.author}</span>
                        <span className="bg-[#94f990]/50 text-[#002204] text-[10px] px-2 py-0.5 rounded font-bold">
                          Verified Buyer
                        </span>
                      </div>
                      <span className="text-xs text-[#4a554a]">{rev.location}</span>
                    </div>
                    <div className="flex text-[#1b5e20]">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-[#1b5e20]" />
                      ))}
                    </div>
                  </div>
                  <h4 className="text-sm font-bold text-[#171c18]">{rev.title}</h4>
                  <p className="text-xs text-[#4a554a] leading-relaxed">{rev.comment}</p>
                  <div className="text-[11px] font-semibold text-[#717a6d]">
                    Variant: {rev.purchasedVariant}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Lightbox Zoom Modal */}
      {zoomOpen && images.length > 0 && (
        <div className="fixed inset-0 z-[85] bg-black/75 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close zoom"
            onClick={() => setZoomOpen(false)}
            className="absolute top-6 right-6 w-10 h-10 rounded-full bg-white text-[#171c18] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full aspect-square flex items-center justify-center">
            <StoreImage
              src={images[activeImageIndex] || images[0]}
              alt={product.name}
              priority
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
