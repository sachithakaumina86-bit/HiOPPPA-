'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Minus, Plus, ShoppingBag, Sparkles, Trash2, X } from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import { useCms } from './CmsContext';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

export function CartDrawer() {
  const { websiteSettings } = useCms();
  const {
    cartDrawerOpen,
    setCartDrawerOpen,
    hydratedCart,
    cartCount,
    cartSubtotal,
    updateCartQuantity,
    removeFromCart,
  } = useStore();

  if (!cartDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-[75]">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={() => setCartDrawerOpen(false)}
      />

      <aside
        aria-label="Shopping Cart Drawer"
        className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-white shadow-2xl z-10 flex flex-col"
      >
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#e2e8e2] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#171c18] uppercase tracking-wider truncate">
                Your {websiteSettings.websiteName} Cart ({cartCount})
              </h2>
              <p className="text-[11px] text-[#4a554a] truncate">
                Direct Korean Imports • {websiteSettings.currencyCode || 'LKR'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Cart Drawer"
            onClick={() => setCartDrawerOpen(false)}
            className="p-2 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 sm:space-y-4">
          {hydratedCart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-[#f5f7f5] text-[#388e3c] flex items-center justify-center mb-4">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-[#171c18]">Your cart is empty</h3>
              <p className="text-xs text-[#4a554a] max-w-xs mt-1.5 leading-relaxed">
                Explore authentic Medicube clinical skincare, Nongshim ramyun, and Seoul lifestyle
                goods.
              </p>
              <Link
                href="/shop"
                onClick={() => setCartDrawerOpen(false)}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
              >
                <span>Browse Korean Catalogue</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            hydratedCart.map((line) => (
              <div
                key={line.item.id}
                className="flex gap-2.5 sm:gap-3.5 p-2.5 sm:p-3 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2]"
              >
                <Link
                  href={`/product/${line.product.slug}`}
                  onClick={() => setCartDrawerOpen(false)}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 border border-[#e2e8e2]"
                >
                  {line.product.image ? (
                    <StoreImage
                      src={line.product.image}
                      alt={line.product.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <Sparkles className="w-6 h-6 text-[#1b5e20]" />
                  )}
                </Link>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/product/${line.product.slug}`}
                        onClick={() => setCartDrawerOpen(false)}
                        className="text-xs font-bold text-[#171c18] hover:text-[#1b5e20] line-clamp-2"
                      >
                        {line.product.name}
                      </Link>
                      <button
                        type="button"
                        aria-label={`Remove ${line.product.name}`}
                        onClick={() => removeFromCart(line.item.id)}
                        className="text-[#717a6d] hover:text-[#ba1a1a] p-0.5 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p
                      className={`text-[11px] mt-0.5 break-words ${
                        line.hasInvalidVariant ? 'text-[#93000a] font-semibold' : 'text-[#4a554a]'
                      }`}
                    >
                      {line.variantLabel}
                      {line.variantSku && !line.hasInvalidVariant ? (
                        <span className="ml-1.5 font-mono text-[10px] text-[#717a6d]">
                          ({line.variantSku})
                        </span>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <div className="inline-flex items-center bg-white border border-[#e2e8e2] rounded-lg">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => updateCartQuantity(line.item.id, line.item.quantity - 1)}
                        className="w-7 h-7 flex items-center justify-center text-[#171c18] hover:bg-[#e8f5e9] rounded-l-lg"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-8 text-center text-xs font-bold tabular-nums">
                        {line.item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => updateCartQuantity(line.item.id, line.item.quantity + 1)}
                        disabled={line.item.quantity >= Math.max(1, line.maxStock)}
                        className="w-7 h-7 flex items-center justify-center text-[#171c18] hover:bg-[#e8f5e9] rounded-r-lg disabled:opacity-40"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <span className="text-xs font-extrabold text-[#1b5e20] tabular-nums">
                      {formatLkr(line.lineTotal)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {hydratedCart.length > 0 && (
          <div className="p-4 sm:p-6 border-t border-[#e2e8e2] bg-white space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#4a554a] font-medium">Subtotal</span>
              <span className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
                {formatLkr(cartSubtotal)}
              </span>
            </div>
            <p className="text-[11px] text-[#4a554a]">
              Sri Lankan islandwide shipping calculated by district at checkout. Prices displayed in{' '}
              {websiteSettings.currencyCode || 'LKR'}.
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
              <Link
                href="/cart"
                onClick={() => setCartDrawerOpen(false)}
                className="min-h-[44px] py-3 px-2 text-center rounded-lg border-2 border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center"
              >
                View Cart
              </Link>
              <Link
                href="/checkout"
                onClick={() => setCartDrawerOpen(false)}
                className="min-h-[44px] py-3 px-2 text-center rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Checkout</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
