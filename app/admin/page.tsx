'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  CheckCircle2,
  Database,
  Eye,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Package,
  Plus,
  RefreshCw,
  Tag,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { HolidaySnowControls } from '@/components/admin/HolidaySnowControls';
import { OverviewContentManager } from '@/components/admin/OverviewContentManager';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { subscribeAdminCollection, subscribeActivityLogs, migrateStorefrontToFirestore, saveWebsiteSettings } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  ActivityLogEntry,
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  HomepageSection,
  Product,
} from '@/lib/types';

function OverviewContent() {
  const { user } = useAdminAuth();
  const {
    websiteSettings,
    hasFirestoreProducts,
    rawProducts,
    categories: liveCategories,
    brands: liveBrands,
    collections: liveCollections,
    offers: liveOffers,
    homepageSections: liveSections,
  } = useCms();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [brands, setBrands] = useState<BrandMeta[]>([]);
  const [collections, setCollections] = useState<CmsCollection[]>([]);
  const [offers, setOffers] = useState<CmsOffer[]>([]);
  const [sections, setSections] = useState<HomepageSection[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [migrating, setMigrating] = useState(false);
  const [togglingSite, setTogglingSite] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeAdminCollection<Product>('products', setProducts),
      subscribeAdminCollection<CategoryMeta>('categories', setCategories),
      subscribeAdminCollection<BrandMeta>('brands', setBrands),
      subscribeAdminCollection<CmsCollection>('collections', setCollections),
      subscribeAdminCollection<CmsOffer>('offers', setOffers),
      subscribeAdminCollection<HomepageSection>('homepageSections', setSections),
      subscribeActivityLogs(setLogs, 20),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleMigrate = async () => {
    if (!actor || migrating) return;
    setMigrating(true);
    setStatusMessage(null);
    try {
      const { counts } = await migrateStorefrontToFirestore(actor);
      setStatusMessage(
        `Synced ${counts.products} products, ${counts.categories} categories, ${counts.brands} brands, ${counts.homepageSections} homepage sections, and global settings to Firestore.`
      );
    } catch (err) {
      setStatusMessage(
        toSafeUserMessage(err, 'Unable to sync storefront catalog to Firestore.')
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleToggleSitePublished = async () => {
    if (!actor || togglingSite) return;
    setTogglingSite(true);
    try {
      await saveWebsiteSettings(
        {
          ...websiteSettings,
          sitePublished: !websiteSettings.sitePublished,
        },
        actor
      );
      setStatusMessage(
        `Storefront visibility switched to ${
          !websiteSettings.sitePublished ? 'Live & Public' : 'Maintenance Mode'
        }.`
      );
    } finally {
      setTogglingSite(false);
    }
  };

  const catalogInitialized = Boolean(websiteSettings.catalogInitialized);
  const shownProducts =
    products.length > 0 || catalogInitialized ? products : rawProducts;
  const shownCategories =
    categories.length > 0 || catalogInitialized ? categories : liveCategories;
  const shownBrands = brands.length > 0 || catalogInitialized ? brands : liveBrands;
  const shownCollections =
    collections.length > 0 || catalogInitialized ? collections : liveCollections;
  const shownOffers = offers.length > 0 || catalogInitialized ? offers : liveOffers;
  const shownSections =
    sections.length > 0 || catalogInitialized ? sections : liveSections;

  const publishedCount = shownProducts.filter((p) => (p.status || 'published') === 'published').length;
  const draftCount = shownProducts.filter((p) => p.status === 'draft').length;
  const activeOffersCount = shownOffers.filter(
    (o) => (o.status || 'published') === 'published' && o.active
  ).length;
  const isUsingBuiltInDefaults = !catalogInitialized && products.length === 0;

  const latestUpdateIso =
    logs[0]?.createdAt ||
    websiteSettings.updatedAt ||
    products[0]?.updatedAt ||
    null;

  return (
    <AdminShell
      title="Website Dashboard Overview"
      subtitle="Manage HI OPPA storefront products, collections, homepage layout, and settings in real time."
      actions={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <div className="text-xs text-[#4a554a]">
            {latestUpdateIso
              ? `Last CMS update: ${new Date(latestUpdateIso).toLocaleString()}`
              : 'Ready for storefront content management'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Manage Products</span>
            </Link>
            <Link
              href="/admin/homepage"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#171c18] text-xs font-bold transition-colors"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Homepage Builder</span>
            </Link>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {statusMessage && (
          <div className="p-4 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Initial Firestore Sync Banner when Firestore CMS has not yet been seeded */}
        {(!hasFirestoreProducts && !catalogInitialized && products.length === 0) && (
          <div className="bg-white rounded-2xl border-2 border-[#4caf50] p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] bg-[#e8f5e9] px-2.5 py-1 rounded">
                <Database className="w-3.5 h-3.5" />
                <span>Temporary Storefront Items Detected</span>
              </div>
              <h2 className="text-lg font-extrabold text-[#171c18]">
                Sync Built-In HI OPPA Catalog &amp; Storefront Items to Firestore
              </h2>
              <p className="text-xs text-[#4a554a] leading-relaxed">
                Your storefront currently shows {rawProducts.length} temporary catalog products,{' '}
                {liveCategories.length} categories, {liveBrands.length} brands, and{' '}
                {liveSections.length} homepage sections. You can edit, replace, or remove any item
                directly in the manager below (auto-syncs on first change), or click once to sync
                all records now.
              </p>
            </div>
            <button
              type="button"
              disabled={migrating}
              onClick={handleMigrate}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 shadow-sm"
            >
              <RefreshCw className={`w-4 h-4 ${migrating ? 'animate-spin' : ''}`} />
              <span>{migrating ? 'Syncing Storefront...' : 'Sync Storefront Data to Firestore'}</span>
            </button>
          </div>
        )}

        {/* Live Storefront Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/admin/products"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-5 transition-all shadow-xs"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[#4a554a] uppercase tracking-wider">
                Products
              </span>
              <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-[#171c18] tabular-nums">
              {shownProducts.length}
            </div>
            <div className="text-xs text-[#4a554a] mt-1">
              <span className="font-bold text-[#1b5e20]">{publishedCount} Published</span> &bull;{' '}
              <span>
                {isUsingBuiltInDefaults ? 'Built-in defaults active' : `${draftCount} Draft`}
              </span>
            </div>
          </Link>

          <Link
            href="/admin/categories"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-5 transition-all shadow-xs"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[#4a554a] uppercase tracking-wider">
                Categories &amp; Brands
              </span>
              <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                <FolderTree className="w-5 h-5" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-[#171c18] tabular-nums">
              {shownCategories.length} / {shownBrands.length}
            </div>
            <div className="text-xs text-[#4a554a] mt-1">
              {shownCategories.filter((c) => (c.status || 'published') === 'published').length} Categories &bull;{' '}
              {shownBrands.filter((b) => (b.status || 'published') === 'published').length} Brands Live
            </div>
          </Link>

          <Link
            href="/admin/offers"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-5 transition-all shadow-xs"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[#4a554a] uppercase tracking-wider">
                Collections &amp; Offers
              </span>
              <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                <Tag className="w-5 h-5" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-[#171c18] tabular-nums">
              {shownCollections.length} / {activeOffersCount}
            </div>
            <div className="text-xs text-[#4a554a] mt-1">
              {shownCollections.length} Curated Collections &bull; {activeOffersCount} Active Deals
            </div>
          </Link>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#4a554a] uppercase tracking-wider">
                Website Visibility
              </span>
              <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                <Globe className="w-5 h-5" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 my-1">
              <span
                className={`text-sm font-extrabold ${
                  websiteSettings.sitePublished ? 'text-[#1b5e20]' : 'text-amber-700'
                }`}
              >
                {websiteSettings.sitePublished ? 'Public & Published' : 'Maintenance Mode'}
              </span>
              <button
                type="button"
                disabled={togglingSite}
                onClick={handleToggleSitePublished}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  websiteSettings.sitePublished
                    ? 'bg-[#f5f7f5] hover:bg-amber-50 border border-[#e6ebe6] text-[#171c18]'
                    : 'bg-[#1b5e20] hover:bg-[#388e3c] text-white'
                }`}
              >
                {websiteSettings.sitePublished ? 'Set Maintenance' : 'Publish Site'}
              </button>
            </div>
            <div className="text-[11px] text-[#4a554a]">
              {shownSections.filter((s) => s.enabled && (s.status || 'published') === 'published').length} Homepage
              sections enabled
            </div>
          </div>
        </div>

        {/* Holiday Snow Master On/Off & Adjustments */}
        <HolidaySnowControls compact onNotify={(msg) => setStatusMessage(msg)} />

        {/* Storefront Content & Temporary Items Manager (View, Edit, Replace, Remove) */}
        <OverviewContentManager
          actor={actor}
          firestoreProducts={products}
          firestoreCategories={categories}
          firestoreBrands={brands}
          firestoreCollections={collections}
          firestoreOffers={offers}
          firestoreSections={sections}
          onNotify={(msg) => setStatusMessage(msg)}
        />

        {/* Quick Actions + Real Activity Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Quick CMS Shortcuts
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  href: '/admin/products',
                  label: 'Add / Edit Products',
                  sub: 'Pricing, images, variants',
                  icon: Package,
                },
                {
                  href: '/admin/homepage',
                  label: 'Reorder Homepage',
                  sub: 'Hero video, picks, banners',
                  icon: LayoutTemplate,
                },
                {
                  href: '/admin/collections',
                  label: 'Manage Collections',
                  sub: 'Group curated items',
                  icon: Layers,
                },
                {
                  href: '/admin/brands',
                  label: 'Korean Brands',
                  sub: 'Logos, stories, status',
                  icon: Award,
                },
                {
                  href: '/admin/media',
                  label: 'Media Library',
                  sub: 'Upload images & video',
                  icon: ImageIcon,
                },
                {
                  href: '/?preview=1',
                  label: 'Preview Unlisted Drafts',
                  sub: 'Inspect changes live',
                  icon: Eye,
                },
              ].map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <Link
                    key={shortcut.href}
                    href={shortcut.href}
                    className="p-3.5 rounded-xl bg-[#f5f7f5] hover:bg-[#e8f5e9]/60 border border-[#e6ebe6] hover:border-[#1b5e20] transition-all flex items-start gap-3"
                  >
                    <div className="w-8 h-8 rounded-lg bg-white text-[#1b5e20] border border-[#e6ebe6] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#171c18] truncate">
                        {shortcut.label}
                      </div>
                      <div className="text-[11px] text-[#4a554a] truncate">{shortcut.sub}</div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {products.length > 0 && (
              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#4a554a]">
                  Need to restore default storefront records?
                </span>
                <button
                  type="button"
                  disabled={migrating}
                  onClick={handleMigrate}
                  className="text-[11px] font-bold text-[#1b5e20] hover:underline flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${migrating ? 'animate-spin' : ''}`} />
                  <span>{migrating ? 'Syncing...' : 'Re-sync Defaults'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#1b5e20]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Recent Firestore Activity Log
                </h2>
              </div>
              <span className="text-[11px] text-[#4a554a]">Immutable audit trail</span>
            </div>

            {logs.length === 0 ? (
              <div className="py-12 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6]">
                <p className="text-xs font-semibold text-[#4a554a]">
                  No activity logs recorded yet. Every create, edit, reorder, or publish action
                  appears here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                          {entry.action}
                        </span>
                        <span className="text-[11px] font-bold text-[#388e3c]">
                          {entry.entityType}
                        </span>
                        <span className="text-[11px] text-[#717a6d] truncate">
                          by {entry.actorEmail}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#171c18]">{entry.summary}</p>
                    </div>
                    <span className="text-[10px] text-[#717a6d] shrink-0 tabular-nums">
                      {entry.createdAt
                        ? new Date(entry.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

export default function AdminOverviewPage() {
  return (
    <AdminGuard>
      <OverviewContent />
    </AdminGuard>
  );
}
