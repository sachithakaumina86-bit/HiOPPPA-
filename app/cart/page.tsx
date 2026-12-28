'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronRight,
  Leaf,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatLkr, SRI_LANKA_DISTRICTS } from '@/lib/catalog';
import { useCms } from '@/components/CmsContext';
import { ProductCard } from '@/components/ProductCard';
import { StoreImage } from '@/components/StoreImage';
import { useStore } from '@/components/StoreContext';

export default function CartPage() {
  const { products, footerSettings, calculateShipping, websiteSettings } = useCms();
  const {
    hydratedCart,
    cartCount,
    cartSubtotal,
    updateCartQuantity,
    removeFromCart,
    emptyCart,
  } = useStore();

  const [estimateDistrict, setEstimateDistrict] = useState('Colombo');

  const estimatedShipping = calculateShipping(cartSubtotal, estimateDistrict);
  const estimatedTotal = cartSubtotal + estimatedShipping;

  const companionSuggestions = useMemo(() => {
    const inCartIds = new Set(hydratedCart.map((line) => line.product.id));
    return products.filter((p) => !inCartIds.has(p.id)).slice(0, 4);
  }, [hydratedCart, products]);

  return (
    <div className="bg-[#fafcfb] min-h-screen">
      {/* Breadcrumb Bar */}
      <div className="bg-white border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-4 flex items-center gap-2 text-xs text-[#4a554a]">
          <Link href="/" className="hover:text-[#1b5e20]">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-[#171c18]">Shopping Cart</span>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c] block mb-1">
              {websiteSettings.websiteName} • Sri Lanka Direct Bag
            </span>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-[#171c18]">
              Your Shopping Cart ({cartCount})
            </h1>
          </div>

          {hydratedCart.length > 0 && (
            <button
              type="button"
              onClick={() => void emptyCart()}
              className="text-xs font-semibold text-[#ba1a1a] hover:underline inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Cart</span>
            </button>
          )}
        </div>

        {hydratedCart.length === 0 ? (
          <div className="bg-white border border-[#e2e8e2] rounded-2xl p-10 lg:p-16 text-center max-w-2xl mx-auto shadow-xs">
            <div className="w-16 h-16 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto mb-5">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-extrabold text-[#171c18] mb-2">
              Your {websiteSettings.websiteName} cart is empty
            </h2>
            <p className="text-sm text-[#4a554a] max-w-md mx-auto mb-6 leading-relaxed">
              Explore clinical Korean skincare from Medicube, authentic Nongshim &amp; Hotdak ramyun,
              and curated Seoul lifestyle picks.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/shop"
                className="px-6 py-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-2"
              >
                <span>Explore Korean Catalogue</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/category/k-beauty"
                className="px-6 py-3 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Shop K-Beauty
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Cart Items Table / List */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white border border-[#e2e8e2] rounded-2xl divide-y divide-[#e2e8e2] shadow-xs overflow-hidden">
                {hydratedCart.map((line) => (
                  <div
                    key={line.item.id}
                    className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5"
                  >
                    <Link
                      href={`/product/${line.product.slug}`}
                      className="w-24 h-24 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2] shrink-0 flex items-center justify-center p-2 overflow-hidden"
                    >
                      {line.product.image ? (
                        <StoreImage
                          src={line.product.image}
                          alt={line.product.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : line.product.mainCategory === 'k-beauty' ? (
                        <Sparkles className="w-7 h-7 text-[#1b5e20]" />
                      ) : (
                        <Leaf className="w-7 h-7 text-[#1b5e20]" />
                      )}
                    </Link>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                          {line.product.brand}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#f0f5ee] text-[#4a554a] font-mono">
                          SKU: {line.variantSku || line.product.sku}
                        </span>
                      </div>
                      <Link href={`/product/${line.product.slug}`}>
                        <h2 className="text-sm sm:text-base font-bold text-[#171c18] hover:text-[#1b5e20] transition-colors">
                          {line.product.name}
                        </h2>
                      </Link>
                      <p
                        className={`text-xs mt-0.5 break-words ${
                          line.hasInvalidVariant ? 'text-[#93000a] font-semibold' : 'text-[#4a554a]'
                        }`}
                      >
                        Option: <span className="font-semibold">{line.variantLabel}</span>
                        {!line.hasInvalidVariant && (
                          <>
                            {' '}
                            • Unit:{' '}
                            <span className="tabular-nums font-semibold">
                              {formatLkr(line.unitPrice)}
                            </span>
                          </>
                        )}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-4 mt-4">
                        <div className="inline-flex items-center border border-[#e2e8e2] rounded-lg bg-[#fafcfb]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${line.product.name}`}
                            onClick={() =>
                              void updateCartQuantity(line.item.id, line.item.quantity - 1)
                            }
                            className="p-2 text-[#4a554a] hover:text-[#1b5e20]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-3 text-xs font-bold tabular-nums text-[#171c18]">
                            {line.item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${line.product.name}`}
                            onClick={() =>
                              void updateCartQuantity(line.item.id, line.item.quantity + 1)
                            }
                            disabled={line.item.quantity >= line.maxStock}
                            className="p-2 text-[#4a554a] hover:text-[#1b5e20] disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right tabular-nums">
                            <span className="text-[10px] uppercase text-[#717a6d] block">
                              Line Total
                            </span>
                            <span className="text-base font-extrabold text-[#1b5e20]">
                              {formatLkr(line.lineTotal)}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${line.product.name}`}
                            onClick={() => void removeFromCart(line.item.id)}
                            className="p-2 rounded-lg text-[#717a6d] hover:text-[#ba1a1a] hover:bg-[#fff5f5] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Link
                  href="/shop"
                  className="text-xs font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1"
                >
                  <span>&larr; Continue Shopping Korean Catalogue</span>
                </Link>
              </div>
            </div>

            {/* Order Summary Sidebar */}
            <aside className="lg:col-span-4 bg-white border border-[#e2e8e2] rounded-2xl p-4 sm:p-6 shadow-xs lg:sticky lg:top-28 space-y-5">
              <h2 className="text-lg font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                Order Summary
              </h2>

              <div className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2] space-y-2">
                <div>
                  <label
                    htmlFor="cart-district-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#4a554a] mb-1.5"
                  >
                    Delivery Coverage (All 25 Districts)
                  </label>
                  <select
                    id="cart-district-select"
                    value={estimateDistrict}
                    onChange={(e) => setEstimateDistrict(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-xs font-semibold text-[#171c18] focus:outline-none focus:border-[#1b5e20]"
                  >
                    {SRI_LANKA_DISTRICTS.map((district) => (
                      <option key={district} value={district}>
                        {district} District
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-[#4a554a] leading-relaxed">
                  {websiteSettings.weightBasedDeliveryNote ||
                    'Delivery fees are determined based on the weight of the products and confirmed once your parcel is weighed for dispatch.'}
                </p>
              </div>

              <div className="space-y-2.5 text-sm border-t border-b border-[#e2e8e2] py-4 tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-[#4a554a]">Subtotal ({cartCount} items)</span>
                  <span className="font-bold text-[#171c18]">{formatLkr(cartSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#4a554a]">Islandwide Delivery ({estimateDistrict})</span>
                  <span className="font-bold text-xs text-[#1b5e20] text-right">
                    {estimatedShipping === 0 ? 'Based on product weight' : formatLkr(estimatedShipping)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between tabular-nums">
                <div>
                  <span className="text-base font-bold text-[#171c18] block">Items Total</span>
                  <span className="text-[11px] text-[#717a6d]">+ weight-based delivery fee</span>
                </div>
                <span className="text-2xl font-extrabold text-[#1b5e20]">
                  {formatLkr(estimatedTotal)}
                </span>
              </div>

              <Link
                href="/checkout"
                className="w-full py-3.5 bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <div className="bg-[#f0f5ee] rounded-xl p-3.5 flex items-start gap-2.5 text-[11px] text-[#4a554a]">
                <ShieldCheck className="w-4 h-4 text-[#1b5e20] shrink-0 mt-0.5" />
                <span>
                  Operated by <strong>{footerSettings.legalEntity}</strong>. Cash on Delivery (COD)
                  &amp; Bank Transfer accepted islandwide.
                </span>
              </div>
            </aside>
          </div>
        )}

        {/* Companion Picks */}
        {companionSuggestions.length > 0 && (
          <section className="mt-16 pt-12 border-t border-[#e2e8e2]">
            <div className="flex items-end justify-between mb-6">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                  Curated Pairings
                </span>
                <h2 className="text-xl lg:text-2xl font-extrabold text-[#171c18]">
                  Complete Your Korean Haul
                </h2>
              </div>
              <Link
                href="/shop"
                className="text-xs font-bold text-[#1b5e20] hover:underline"
              >
                Browse All &rarr;
              </Link>
            </div>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
              {companionSuggestions.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
