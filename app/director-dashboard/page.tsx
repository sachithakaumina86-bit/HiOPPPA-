'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FolderTree,
  Landmark,
  LogOut,
  Package,
  Phone,
  Sparkles,
  Tag,
} from 'lucide-react';
import { DirectorGuard } from '@/components/admin/AdminGuard';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';

function DirectorDashboardContent() {
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const {
    products,
    categories,
    brands,
    collections,
    activeOffers,
    contactSettings,
    resolvedContactNumbers,
    websiteSettings,
    footerSettings,
  } = useCms();

  const inStockCount = products.filter(
    (p) => p.availabilityStatus === 'in_stock' && p.stockQuantity > 0
  ).length;
  const lowStockCount = products.filter((p) => p.availabilityStatus === 'low_stock').length;
  const outOfStockCount = products.filter(
    (p) => p.availabilityStatus === 'out_of_stock' || p.stockQuantity <= 0
  ).length;

  const handleLogout = async () => {
    await logout();
    router.replace('/dashboard-selection');
  };

  return (
    <div className="min-h-screen bg-[#f5f7f5] text-[#171c18] flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e6ebe6]">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={websiteSettings.logoUrl || '/assets/aistudio/logo.png'}
              alt={websiteSettings.websiteName || 'HI OPPA'}
              className="h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base md:text-lg font-extrabold text-[#1b5e20] truncate">
                  Director Dashboard
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase tracking-wider">
                  <Briefcase className="w-3 h-3" />
                  Director Workspace
                </span>
              </div>
              <p className="text-[11px] text-[#4a554a] truncate hidden sm:block">
                {footerSettings.legalEntity} &bull; {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Storefront</span>
            </Link>
            <Link
              href="/dashboard-selection"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold text-[#171c18] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Workspaces</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#ffdad6]/40 hover:text-[#ba1a1a] text-xs font-bold text-[#4a554a] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-8 space-y-8">
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 md:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-extrabold uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Director Operations Overview</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
              Welcome, HI OPPA Director
            </h2>
            <p className="text-xs md:text-sm text-[#4a554a] leading-relaxed">
              Signed in as {user?.email}. Review active catalog inventory status, live storefront
              promotions, and official order &amp; payment desk details.
            </p>
          </div>

          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Browse Live Catalog</span>
          </Link>
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#4a554a]">
              <span>Published Products</span>
              <Package className="w-4 h-4 text-[#1b5e20]" />
            </div>
            <div className="text-2xl font-extrabold text-[#171c18]">{products.length}</div>
            <p className="text-[11px] text-[#4a554a]">
              {inStockCount} in stock &bull; {lowStockCount} low &bull; {outOfStockCount} out
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#4a554a]">
              <span>Categories &amp; Brands</span>
              <FolderTree className="w-4 h-4 text-[#1b5e20]" />
            </div>
            <div className="text-2xl font-extrabold text-[#171c18]">
              {categories.length} / {brands.length}
            </div>
            <p className="text-[11px] text-[#4a554a]">{collections.length} curated collections</p>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#4a554a]">
              <span>Active Offers</span>
              <Tag className="w-4 h-4 text-[#1b5e20]" />
            </div>
            <div className="text-2xl font-extrabold text-[#171c18]">{activeOffers.length}</div>
            <p className="text-[11px] text-[#4a554a]">Currently running storefront deals</p>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#4a554a]">
              <span>Storefront Status</span>
              <Award className="w-4 h-4 text-[#1b5e20]" />
            </div>
            <div className="text-2xl font-extrabold text-[#1b5e20]">
              {websiteSettings.sitePublished ? 'Live' : 'Maintenance'}
            </div>
            <p className="text-[11px] text-[#4a554a]">Currency: {websiteSettings.currencyCode}</p>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Active Storefront Catalog Snapshot
              </h3>
              <span className="text-[11px] text-[#4a554a]">Top 8 published items</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e6ebe6] text-[#717a6d] uppercase text-[10px]">
                    <th className="py-2 pr-3 font-bold">Product</th>
                    <th className="py-2 pr-3 font-bold">Brand</th>
                    <th className="py-2 pr-3 font-bold">Price</th>
                    <th className="py-2 font-bold">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {products.slice(0, 8).map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#171c18]">{item.name}</td>
                      <td className="py-2.5 pr-3 text-[#4a554a]">{item.brand}</td>
                      <td className="py-2.5 pr-3 font-bold text-[#1b5e20]">
                        {websiteSettings.currencySymbol} {item.priceLkr.toLocaleString()}
                      </td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                          {item.availabilityStatus.replace('_', ' ')} ({item.stockQuantity})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
              <Landmark className="w-4 h-4 text-[#1b5e20]" />
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Order Desk &amp; Bank Reference
              </h3>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Primary Bank
                </span>
                <p className="font-bold text-[#171c18]">{contactSettings.primaryBank.bankName}</p>
                <p className="text-[#4a554a]">{contactSettings.primaryBank.accountName}</p>
                <p className="font-mono font-bold text-[#171c18]">
                  {contactSettings.primaryBank.accountNumber}
                </p>
                <p className="text-[#4a554a]">Branch: {contactSettings.primaryBank.branch}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Secondary Bank
                </span>
                <p className="font-bold text-[#171c18]">{contactSettings.secondaryBank.bankName}</p>
                <p className="text-[#4a554a]">{contactSettings.secondaryBank.accountHolder}</p>
                <p className="font-mono font-bold text-[#171c18]">
                  {contactSettings.secondaryBank.accountNumber}
                </p>
                <p className="text-[#4a554a]">Branch: {contactSettings.secondaryBank.branch}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#e8f5e9]/60 border border-[#a5d6a7] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#1b5e20]">
                  <Phone className="w-4 h-4" />
                  <span>Official Contact Numbers</span>
                </div>
                <div className="space-y-1">
                  {resolvedContactNumbers.map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#4a554a] font-semibold">{entry.label}</span>
                      <span className="font-mono font-bold text-[#171c18]">{entry.number}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[#4a554a] pt-1 border-t border-[#a5d6a7]/50">{contactSettings.email}</p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

export default function DirectorDashboardPage() {
  return (
    <DirectorGuard>
      <DirectorDashboardContent />
    </DirectorGuard>
  );
}
