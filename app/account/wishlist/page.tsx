'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, Heart } from 'lucide-react';
import { AccountShell } from '@/components/AccountShell';
import { ProductCard } from '@/components/ProductCard';
import { useStore } from '@/components/StoreContext';
import { PRODUCTS } from '@/lib/catalog';

export default function WishlistPage() {
  const { wishlistIds } = useStore();

  const savedProducts = useMemo(
    () => PRODUCTS.filter((p) => wishlistIds.includes(p.id)),
    [wishlistIds]
  );

  return (
    <AccountShell
      title={`Saved Wishlist (${savedProducts.length})`}
      subtitle="Your favourite Korean skincare, ramyun, and lifestyle items ready to move into your cart."
      allowGuestView
    >
      {savedProducts.length === 0 ? (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-10 text-center space-y-4">
          <Heart className="w-10 h-10 text-[#1b5e20] mx-auto" />
          <div>
            <h2 className="text-base font-extrabold text-[#171c18]">
              No wishlist items saved yet
            </h2>
            <p className="text-xs text-[#4a554a] mt-1">
              Tap the heart icon on any Korean product card to save it here for later.
            </p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
          >
            <span>Explore Storefront</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {savedProducts.map((product) => (
            <ProductCard key={product.id} product={product} variant="catalog" />
          ))}
        </div>
      )}
    </AccountShell>
  );
}
