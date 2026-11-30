import React from 'react';
import Link from 'next/link';
import { ArrowRight, Home, Search, Sparkles } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="bg-[#f0f5ee] min-h-[70vh] py-16 px-4 flex items-center justify-center">
      <div className="max-w-lg w-full bg-white border border-[#e2e8e2] rounded-2xl p-8 sm:p-10 text-center shadow-sm space-y-5">
        <div className="w-14 h-14 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto">
          <Sparkles className="w-7 h-7" />
        </div>
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
            HI OPPA • Page Not Found (404)
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#171c18] mt-1">
            We couldn&apos;t find that Korean aisle
          </h1>
          <p className="text-xs sm:text-sm text-[#4a554a] mt-2 leading-relaxed">
            The link you opened may have moved or is no longer active. Return to the main HI OPPA
            storefront or browse our curated Korean collections.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="px-5 py-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <Link
            href="/shop"
            className="px-5 py-3 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-2"
          >
            <Search className="w-4 h-4" />
            <span>Browse All Products</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
