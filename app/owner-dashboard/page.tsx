'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Award,
  Building2,
  ExternalLink,
  FolderTree,
  Globe,
  Landmark,
  LogOut,
  Package,
  Phone,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { OwnerGuard } from '@/components/admin/AdminGuard';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { subscribeAdminCollection, subscribeActivityLogs } from '@/lib/cms-service';
import { ActivityLogEntry, Product } from '@/lib/types';

function OwnerDashboardContent() {
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const {
    products: publishedProducts,
    categories,
    brands,
    collections,
    activeOffers,
    contactSettings,
    resolvedContactNumbers,
    websiteSettings,
    footerSettings,
  } = useCms();

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [recentLogs, setRecentLogs] = useState<ActivityLogEntry[]>([]);

  useEffect(() => {
    const unsubProducts = subscribeAdminCollection<Product>('products', setAllProducts);
    const unsubLogs = subscribeActivityLogs(setRecentLogs, 6);
    return () => {
      unsubProducts();
      unsubLogs();
    };
  }, []);

  const totalProducts = allProducts.length > 0 ? allProducts.length : publishedProducts.length;
  const draftCount = allProducts.filter((p) => p.status === 'draft').length;
  const outOfStockCount = (allProducts.length > 0 ? allProducts : publishedProducts).filter(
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
                  Owner Dashboard
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase tracking-wider">
                  <ShieldCheck className="w-3 h-3" />
                  Owner Access
                </span>
              </div>
              <p className="text-[11px] text-[#4a554a] truncate hidden sm:block">
                {footerSettings.legalEntity} &bull; {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Website Dashboard</span>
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
              <Building2 className="w-3.5 h-3.5" />
              <span>Executive Owner Workspace</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
              Welcome back, HI OPPA Owner
            </h2>
            <p className="text-xs md:text-sm text-[#4a554a] leading-relaxed">
              Your single Owner account ({user?.email}) has full access to both this Owner Dashboard
              and the Website CMS Dashboard.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <span>Open Website CMS</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-[#388e3c]" />
              <span>View Storefront</span>
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#4a554a]">
              <span>Catalog Products</span>
              <Package className="w-4 h-4 text-[#1b5e20]" />
            </div>
            <div className="text-2xl font-extrabold text-[#171c18]">{totalProducts}</div>
            <p className="text-[11px] text-[#4a554a]">
              {draftCount} drafts &bull; {outOfStockCount} out of stock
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
            <p className="text-[11px] text-[#4a554a]">Promotions live on storefront</p>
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
          <section className="lg:col-span-6 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-[#1b5e20]" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Official Accounts &amp; Order Desk
                </h3>
              </div>
              <Link href="/admin/contact" className="text-xs font-bold text-[#388e3c] hover:underline">
                Edit in CMS
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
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
            </div>

            <div className="p-4 rounded-xl bg-[#e8f5e9]/60 border border-[#a5d6a7] space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#1b5e20]">
                  <Phone className="w-4 h-4" />
                  <span>Official Contact Numbers</span>
                </div>
                <span className="text-[#4a554a] font-semibold">{contactSettings.email}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {resolvedContactNumbers.map((entry) => (
                  <div key={entry.id} className="bg-white/80 rounded-lg px-2.5 py-1.5 border border-[#a5d6a7]/50">
                    <div className="text-[10px] font-bold text-[#4a554a]">{entry.label}</div>
                    <div className="font-mono font-bold text-[#171c18]">{entry.number}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#1b5e20]" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Recent Website Activity
                </h3>
              </div>
              <Link
                href="/admin/activity-logs"
                className="text-xs font-bold text-[#388e3c] hover:underline"
              >
                View All Logs
              </Link>
            </div>

            {recentLogs.length === 0 ? (
              <div className="py-10 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
                No administrative activity recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-[#1b5e20]">
                        {entry.action} &bull; {entry.entityType}
                      </span>
                      <p className="text-xs font-medium text-[#171c18] truncate">{entry.summary}</p>
                    </div>
                    <span className="text-[10px] text-[#717a6d] shrink-0">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default function OwnerDashboardPage() {
  return (
    <OwnerGuard>
      <OwnerDashboardContent />
    </OwnerGuard>
  );
}
