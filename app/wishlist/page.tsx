'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, Heart } from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { ProductCard } from '@/components/ProductCard';
import { useStore } from '@/components/StoreContext';

export default function WishlistPage() {
  const { products } = useCms();
  const { wishlistIds } = useStore();

  const savedProducts = useMemo(
    () => products.filter((p) => wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  return (
    <div className="bg-[#f5f7f5] min-h-screen">
      <div className="bg-white border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-4 flex items-center gap-2 text-xs text-[#4a554a]">
          <Link href="/" className="hover:text-[#1b5e20]">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-[#171c18]">Saved Wishlist</span>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
              HI OPPA Saved Favourites
            </span>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-[#171c18] mt-1">
              Your Wishlist ({savedProducts.length})
            </h1>
          </div>
          <Link
            href="/shop"
            className="text-xs font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1 uppercase tracking-wider"
          >
            <span>Browse All Imports</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {savedProducts.length === 0 ? (
          <div className="bg-white border border-[#e2e8e2] rounded-2xl p-12 text-center max-w-xl mx-auto shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto mb-4">
              <Heart className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-extrabold text-[#171c18]">No saved items yet</h2>
            <p className="text-xs text-[#4a554a] mt-2 mb-6 leading-relaxed">
              Tap the heart icon on any Korean skincare serum, spicy ramyun, or lifestyle item to
              keep it handy for your next order.
            </p>
            <Link
              href="/shop"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <span>Explore Korean Catalogue</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {savedProducts.map((product) => (
              <ProductCard key={product.id} product={product} variant="catalog" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
