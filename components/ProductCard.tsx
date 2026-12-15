'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Eye, Heart, Leaf, ShoppingCart, Sparkles, Star } from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import {
  getEffectiveVariantsForStorefront,
  getProductListingPriceSummary,
  hasVariationsEnabled,
} from '@/lib/variations';
import { Product } from '@/lib/types';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

interface ProductCardProps {
  product: Product;
  variant?: 'default' | 'compact' | 'featured' | 'catalog';
  viewMode?: 'grid' | 'list';
}

export function ProductCard({
  product,
  variant = 'default',
  viewMode = 'grid',
}: ProductCardProps) {
  const { addToCart, isWishlisted, toggleWishlist, openQuickView } = useStore();
  const [justAdded, setJustAdded] = useState(false);

  const wishlisted = isWishlisted(product.id);
  const varMode = hasVariationsEnabled(product);
  const activeVariants = getEffectiveVariantsForStorefront(product);
  const priceSummary = getProductListingPriceSummary(product);
  const hasMultipleOptions = varMode && activeVariants.length > 1;
  const outOfStock =
    product.availabilityStatus === 'out_of_stock' ||
    (varMode && product.availabilityStatus !== 'preorder' && priceSummary.inStockVariantsCount === 0);
  const availabilityLabel =
    outOfStock
      ? 'Out of Stock'
      : product.availabilityStatus === 'low_stock'
      ? 'Low Stock'
      : product.availabilityStatus === 'preorder'
      ? 'Pre-Order'
      : 'In Stock';

  const handleAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (outOfStock) return;
    if (hasMultipleOptions) {
      openQuickView(product);
      return;
    }
    const chosenVariant = activeVariants[0] || product.variants?.[0];
    await addToCart(product.id, chosenVariant?.id, 1, true);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1400);
  };

  const handleWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await toggleWishlist(product.id);
  };

  const handleQuickView = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openQuickView(product);
  };

  const renderVisual = (aspectClass: string) => {
    if (product.image) {
      return (
        <div
          className={`relative w-full ${aspectClass} bg-[#f5f7f5] rounded-lg p-3 flex items-center justify-center overflow-hidden`}
        >
          {product.badge && (
            <span className="absolute top-2.5 left-2.5 z-10 bg-[#1b5e20] text-white font-bold text-[10px] uppercase px-2 py-0.5 rounded shadow-xs tracking-wide">
              {product.badge}
            </span>
          )}
          <span className="absolute bottom-2.5 left-2.5 z-10 bg-white/90 backdrop-blur-xs text-[#388e3c] font-semibold text-[10px] uppercase px-2 py-0.5 rounded border border-[#e2e8e2]">
            {product.originTag}
          </span>
          <button
            type="button"
            aria-label={wishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
            onClick={handleWishlist}
            className={`absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full flex items-center justify-center transition-all border ${
              wishlisted
                ? 'bg-[#e8f5e9] border-[#388e3c] text-[#1b5e20]'
                : 'bg-white/90 border-[#e2e8e2] text-[#4a554a] hover:text-[#1b5e20] hover:border-[#388e3c]'
            }`}
          >
            <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#1b5e20]' : ''}`} />
          </button>

          <StoreImage
            src={product.image}
            alt={product.galleryMeta?.[0]?.altText || product.name}
            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300 ease-out"
          />

          {variant === 'catalog' && (
            <div className="absolute inset-x-3 bottom-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-20 flex gap-2">
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleAdd}
                className="flex-1 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold uppercase tracking-wider py-2 px-3 rounded-lg shadow-md transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {justAdded ? <Check className="w-3.5 h-3.5" /> : <ShoppingCart className="w-3.5 h-3.5" />}
                <span>
                  {outOfStock
                    ? 'Out of Stock'
                    : justAdded
                    ? 'Added'
                    : hasMultipleOptions
                    ? 'Select Option'
                    : 'Quick Add'}
                </span>
              </button>
              <button
                type="button"
                aria-label="Quick View"
                onClick={handleQuickView}
                className="bg-white text-[#171c18] hover:text-[#1b5e20] p-2 rounded-lg shadow-md border border-[#e2e8e2] transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        className={`relative w-full ${aspectClass} bg-gradient-to-br from-[#e8f5e9] via-[#f5f7f5] to-white rounded-lg p-4 flex flex-col justify-between overflow-hidden border border-[#e2e8e2]/80`}
      >
        <div className="flex items-center justify-between">
          <span className="bg-[#1b5e20] text-white font-bold text-[10px] uppercase px-2 py-0.5 rounded">
            {product.originTag}
          </span>
          <button
            type="button"
            aria-label={wishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
            onClick={handleWishlist}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all border ${
              wishlisted
                ? 'bg-[#e8f5e9] border-[#388e3c] text-[#1b5e20]'
                : 'bg-white border-[#e2e8e2] text-[#4a554a] hover:text-[#1b5e20]'
            }`}
          >
            <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#1b5e20]' : ''}`} />
          </button>
        </div>

        <div className="flex flex-col items-center justify-center text-center my-auto px-2">
          <div className="w-12 h-12 rounded-xl bg-white border border-[#a5d6a7]/60 text-[#1b5e20] flex items-center justify-center shadow-xs mb-2.5">
            {product.mainCategory === 'k-beauty' ? (
              <Sparkles className="w-6 h-6" />
            ) : (
              <Leaf className="w-6 h-6" />
            )}
          </div>
          <span className="font-hangul text-xs font-bold text-[#1b5e20] tracking-wide">
            한국 직수입 정품
          </span>
          <span className="text-[11px] font-semibold text-[#4a554a] mt-1 line-clamp-1">
            {product.packSummary}
          </span>
        </div>

        <div className="flex items-center justify-between text-[10px] font-semibold text-[#388e3c]">
          <span>{product.brand}</span>
          <span>{product.lotCode}</span>
        </div>
      </div>
    );
  };

  if (viewMode === 'list') {
    return (
      <article className="group bg-white rounded-xl p-4 border border-[#e2e8e2] shadow-xs hover:shadow-md hover:border-[#1b5e20] transition-all flex flex-col sm:flex-row gap-5">
        <Link href={`/product/${product.slug}`} className="w-full sm:w-48 shrink-0">
          {renderVisual('aspect-square')}
        </Link>
        <div className="flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#388e3c]">
                {product.brand}
              </span>
              <div className="flex items-center gap-1 text-xs text-[#388e3c] font-semibold">
                <Star className="w-3.5 h-3.5 fill-[#388e3c] text-[#388e3c]" />
                <span className="text-[#171c18] font-bold">{product.rating.toFixed(1)}</span>
                <span className="text-[#717a6d]">({product.reviewCount})</span>
              </div>
            </div>
            <Link href={`/product/${product.slug}`}>
              <h3 className="text-base font-bold text-[#171c18] group-hover:text-[#1b5e20] transition-colors">
                {product.name}
              </h3>
            </Link>
            <p className="text-xs text-[#4a554a] mt-1.5 leading-relaxed line-clamp-2">
              {product.shortDescription}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px]">
              <span className="bg-[#e8f5e9] text-[#1b5e20] font-semibold px-2 py-0.5 rounded">
                {varMode ? `${activeVariants.length} Options` : product.packSummary}
              </span>
              <span className="bg-[#f5f7f5] text-[#4a554a] px-2 py-0.5 rounded border border-[#e2e8e2]">
                {availabilityLabel}
              </span>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-[#e2e8e2] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-lg font-extrabold text-[#1b5e20]">
                {priceSummary.hasPriceRange
                  ? `${formatLkr(priceSummary.minPriceLkr)} – ${formatLkr(priceSummary.maxPriceLkr)}`
                  : formatLkr(priceSummary.minPriceLkr)}
              </span>
              {!priceSummary.hasPriceRange &&
                priceSummary.originalPriceLkr &&
                priceSummary.originalPriceLkr > priceSummary.minPriceLkr && (
                  <span className="text-xs text-[#717a6d] line-through">
                    {formatLkr(priceSummary.originalPriceLkr)}
                  </span>
                )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleQuickView}
                className="px-3 py-2 rounded-lg border border-[#e2e8e2] text-xs font-semibold text-[#171c18] hover:border-[#1b5e20] hover:text-[#1b5e20] transition-colors"
              >
                Quick View
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleAdd}
                className="px-4 py-2 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                {justAdded ? <Check className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4" />}
                <span>
                  {outOfStock
                    ? 'Out of Stock'
                    : justAdded
                    ? 'Added'
                    : hasMultipleOptions
                    ? 'Select Option'
                    : 'Add To Cart'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`group bg-white rounded-xl border border-[#e2e8e2] shadow-xs hover:shadow-md hover:border-[#1b5e20] transition-all flex flex-col justify-between ${
        variant === 'featured' ? 'p-6 rounded-2xl' : 'p-4'
      }`}
    >
      <div>
        <Link href={`/product/${product.slug}`} className="block mb-3">
          {renderVisual(variant === 'featured' ? 'aspect-[4/3]' : 'aspect-square')}
        </Link>

        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#388e3c] truncate">
            {product.brand}
          </span>
          <div className="flex items-center gap-1 text-[11px] text-[#388e3c] font-semibold shrink-0">
            <Star className="w-3.5 h-3.5 fill-[#388e3c] text-[#388e3c]" />
            <span className="text-[#171c18] font-bold">{product.rating.toFixed(1)}</span>
            <span className="text-[#717a6d]">({product.reviewCount})</span>
          </div>
        </div>

        <Link href={`/product/${product.slug}`}>
          <h3
            className={`font-bold text-[#171c18] group-hover:text-[#1b5e20] transition-colors leading-snug ${
              variant === 'featured' ? 'text-base' : 'text-xs sm:text-sm line-clamp-2'
            }`}
          >
            {product.name}
          </h3>
        </Link>

        {variant !== 'compact' && (
          <p className="text-[12px] text-[#4a554a] line-clamp-2 mt-1 leading-relaxed">
            {product.shortDescription}
          </p>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-[#e2e8e2]">
        <div className="flex items-baseline justify-between gap-2 mb-2.5 tabular-nums">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-sm sm:text-base font-extrabold text-[#1b5e20]">
              {priceSummary.hasPriceRange
                ? `${formatLkr(priceSummary.minPriceLkr)} – ${formatLkr(priceSummary.maxPriceLkr)}`
                : formatLkr(priceSummary.minPriceLkr)}
            </span>
            {!priceSummary.hasPriceRange &&
              priceSummary.originalPriceLkr &&
              priceSummary.originalPriceLkr > priceSummary.minPriceLkr && (
                <span className="text-[11px] text-[#717a6d] line-through">
                  {formatLkr(priceSummary.originalPriceLkr)}
                </span>
              )}
          </div>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
              outOfStock
                ? 'bg-[#ffdad6]/60 text-[#ba1a1a]'
                : 'text-[#388e3c] bg-[#f0f5ee]'
            }`}
          >
            {hasMultipleOptions ? `${activeVariants.length} Options` : availabilityLabel}
          </span>
        </div>

        <button
          type="button"
          disabled={outOfStock}
          onClick={handleAdd}
          className="w-full py-2 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {justAdded ? <Check className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4" />}
          <span>
            {outOfStock
              ? 'Out of Stock'
              : justAdded
              ? 'Added to Cart'
              : hasMultipleOptions
              ? 'Select Option'
              : variant === 'compact'
              ? 'Add'
              : 'Add To Cart'}
          </span>
        </button>
      </div>
    </article>
  );
}
