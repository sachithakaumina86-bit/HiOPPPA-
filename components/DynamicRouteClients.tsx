'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMeta, CategoryMeta } from '@/lib/types';
import { CatalogBrowser } from './CatalogBrowser';
import { useCms } from './CmsContext';

export function DynamicCategoryClient({
  slug,
  initialCategory,
}: {
  slug: string;
  initialCategory?: CategoryMeta;
}) {
  const { loaded, getCategoryBySlug } = useCms();
  const category = getCategoryBySlug(slug) || initialCategory;

  if (!category) {
    if (!loaded) {
      return (
        <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
          <div className="max-w-[1440px] mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-12 text-center">
            <div className="w-10 h-10 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-[#4a554a]">Loading Korean category...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-10 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-[#171c18]">Category Not Found</h1>
          <p className="text-sm text-[#4a554a]">
            This category is currently unavailable or unpublished. Browse all Korean products below.
          </p>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Explore Full Catalogue</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CatalogBrowser
      title={category.subtitle ? `${category.name} — ${category.subtitle}` : category.name}
      subtitle={category.description}
      breadcrumbLabel={category.name}
      lockedCategory={category.slug}
    />
  );
}

export function DynamicBrandClient({
  slug,
  initialBrand,
}: {
  slug: string;
  initialBrand?: BrandMeta;
}) {
  const { loaded, getBrandBySlug } = useCms();
  const brand = getBrandBySlug(slug) || initialBrand;

  if (!brand) {
    if (!loaded) {
      return (
        <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
          <div className="max-w-[1440px] mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-12 text-center">
            <div className="w-10 h-10 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-[#4a554a]">Loading Korean brand...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="w-full bg-[#f5f7f5] py-16 px-4 md:px-8">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#e2e8e2] p-10 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-[#171c18]">Brand Not Found</h1>
          <p className="text-sm text-[#4a554a]">
            This brand page is currently unavailable or unpublished. Explore all Korean imports
            below.
          </p>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Explore Full Catalogue</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CatalogBrowser
      title={brand.tagline ? `${brand.name} — ${brand.tagline}` : brand.name}
      subtitle={`${brand.description}${brand.countryOrigin ? ` (${brand.countryOrigin})` : ''}`}
      breadcrumbLabel={brand.name}
      lockedBrandSlug={brand.slug}
    />
  );
}
