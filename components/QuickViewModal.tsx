'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  Heart,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import { Product } from '@/lib/types';
import { useCms } from './CmsContext';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

export function QuickViewModal() {
  const { quickViewProduct, closeQuickView, addToCart, isWishlisted, toggleWishlist } = useStore();
  const { getProductById } = useCms();
  if (!quickViewProduct) return null;

  const liveProduct = getProductById(quickViewProduct.id) || quickViewProduct;

  return (
    <QuickViewModalContent
      key={liveProduct.id}
      quickViewProduct={liveProduct}
      closeQuickView={closeQuickView}
      addToCart={addToCart}
      isWishlisted={isWishlisted}
      toggleWishlist={toggleWishlist}
    />
  );
}

function QuickViewModalContent({
  quickViewProduct,
  closeQuickView,
  addToCart,
  isWishlisted,
  toggleWishlist,
}: {
  quickViewProduct: Product;
  closeQuickView: () => void;
  addToCart: (productId: string, variantId?: string, quantity?: number, openDrawer?: boolean) => Promise<void>;
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => Promise<void>;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState(
    quickViewProduct.variants?.[0]?.id || ''
  );
  const [quantity, setQuantity] = useState(1);

  const variants = quickViewProduct.variants || [];
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || variants[0];
  const wishlisted = isWishlisted(quickViewProduct.id);
  const outOfStock = quickViewProduct.availabilityStatus === 'out_of_stock';

  const handleAdd = async () => {
    if (outOfStock) return;
    await addToCart(quickViewProduct.id, activeVariant?.id, quantity, true);
    closeQuickView();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs"
        onClick={closeQuickView}
      />
      <div className="relative z-10 bg-white rounded-2xl border border-[#e2e8e2] shadow-2xl max-w-3xl w-full overflow-hidden grid grid-cols-1 md:grid-cols-12">
        <button
          type="button"
          aria-label="Close Quick View"
          onClick={closeQuickView}
          className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Visual Left */}
        <div className="md:col-span-5 bg-[#f5f7f5] p-6 flex flex-col items-center justify-center relative">
          {quickViewProduct.badge && (
            <span className="absolute top-4 left-4 bg-[#1b5e20] text-white text-[10px] font-bold uppercase px-2.5 py-1 rounded">
              {quickViewProduct.badge}
            </span>
          )}
          <div className="w-full aspect-square flex items-center justify-center">
            {quickViewProduct.image ? (
              <StoreImage
                src={quickViewProduct.image}
                alt={quickViewProduct.name}
                priority
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center text-center">
                <Sparkles className="w-10 h-10 text-[#1b5e20] mb-2" />
                <span className="font-hangul text-sm font-bold text-[#1b5e20]">
                  한국 정품 수입
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Details Right */}
        <div className="md:col-span-7 p-6 md:p-8 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#388e3c] uppercase tracking-wider">
              <BadgeCheck className="w-4 h-4" />
              <span>{quickViewProduct.brand}</span>
              <span className="text-[#c0c9bb]">•</span>
              <span className="text-[#4a554a]">SKU: {quickViewProduct.sku}</span>
            </div>

            <h3 className="text-xl font-extrabold text-[#171c18] mt-1.5 leading-snug">
              {quickViewProduct.name}
            </h3>

            <div className="flex items-center gap-2 mt-2 text-xs">
              <div className="flex items-center gap-0.5 text-[#1b5e20]">
                <Star className="w-4 h-4 fill-[#1b5e20]" />
                <span className="font-bold">{quickViewProduct.rating.toFixed(1)}</span>
              </div>
              <span className="text-[#717a6d]">({quickViewProduct.reviewCount} reviews)</span>
              <span className="bg-[#e8f5e9] text-[#1b5e20] px-2 py-0.5 rounded font-semibold">
                {quickViewProduct.originTag}
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 mt-4 tabular-nums">
              <span className="text-2xl font-extrabold text-[#1b5e20]">
                {formatLkr(
                  !activeVariant || activeVariant.id === variants[0]?.id
                    ? quickViewProduct.priceLkr
                    : activeVariant.priceLkr
                )}
              </span>
              {((!activeVariant || activeVariant.id === variants[0]?.id
                ? quickViewProduct.originalPriceLkr
                : activeVariant?.originalPriceLkr) || 0) >
                (!activeVariant || activeVariant.id === variants[0]?.id
                  ? quickViewProduct.priceLkr
                  : activeVariant.priceLkr) && (
                <span className="text-sm text-[#717a6d] line-through">
                  {formatLkr(
                    (!activeVariant || activeVariant.id === variants[0]?.id
                      ? quickViewProduct.originalPriceLkr
                      : activeVariant?.originalPriceLkr) || 0
                  )}
                </span>
              )}
            </div>

            <p className="text-xs text-[#4a554a] mt-3 leading-relaxed">
              {quickViewProduct.description}
            </p>

            {/* Variants */}
            {variants.length > 0 && (
              <div className="mt-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#171c18] block mb-1.5">
                  Select Pack / Size:
                </span>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v, idx) => {
                    const selected = v.id === activeVariant?.id;
                    const variantPrice = idx === 0 ? quickViewProduct.priceLkr : v.priceLkr;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`px-3 py-2 rounded-lg text-xs text-left border transition-all ${
                          selected
                            ? 'border-[#1b5e20] bg-[#e8f5e9]/70 font-bold text-[#1b5e20]'
                            : 'border-[#e2e8e2] bg-[#f5f7f5] text-[#171c18] hover:border-[#388e3c]'
                        }`}
                      >
                        <div>{v.label}</div>
                        <div className="text-[11px] font-semibold tabular-nums">
                          {formatLkr(variantPrice)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-4 border-t border-[#e2e8e2]">
            <div className="flex items-center gap-3">
              <div className="flex items-center bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg p-0.5">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 flex items-center justify-center rounded text-[#171c18] hover:bg-white"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-9 text-center text-xs font-bold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() =>
                    setQuantity((q) => Math.min(Math.max(10, activeVariant?.stockQuantity || 50), q + 1))
                  }
                  className="w-9 h-9 flex items-center justify-center rounded text-[#171c18] hover:bg-white"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={handleAdd}
                className="flex-1 h-11 bg-[#1b5e20] hover:bg-[#388e3c] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
              </button>

              <button
                type="button"
                aria-label="Toggle wishlist"
                onClick={() => toggleWishlist(quickViewProduct.id)}
                className={`w-11 h-11 rounded-lg border flex items-center justify-center transition-colors ${
                  wishlisted
                    ? 'bg-[#e8f5e9] border-[#1b5e20] text-[#1b5e20]'
                    : 'bg-[#f5f7f5] border-[#e2e8e2] text-[#4a554a] hover:text-[#1b5e20]'
                }`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#1b5e20]' : ''}`} />
              </button>
            </div>

            <Link
              href={`/product/${quickViewProduct.slug}`}
              onClick={closeQuickView}
              className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#388e3c] hover:text-[#1b5e20] hover:underline"
            >
              <span>View Full Product Details &amp; Specifications</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
