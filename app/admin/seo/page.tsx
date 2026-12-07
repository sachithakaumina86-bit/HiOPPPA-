'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ImagePlus,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveSeoSettings } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { SeoSettings } from '@/lib/types';

const PAGE_KEYS = [
  { key: 'home', label: 'Homepage (/)' },
  { key: 'shop', label: 'Shop All Catalog (/shop)' },
  { key: 'about', label: 'About & Policies (/about)' },
  { key: 'contact', label: 'Contact & Inquiry (/contact)' },
];

function SeoSettingsContent() {
  const { user } = useAdminAuth();
  const { seoSettings, products, categories, brands } = useCms();
  const [localDraft, setLocalDraft] = useState<SeoSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form: SeoSettings = localDraft ?? {
    ...seoSettings,
    pageOverrides: seoSettings.pageOverrides || {},
  };
  const dirty = localDraft !== null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateForm = (patch: Partial<SeoSettings>) => {
    setLocalDraft((prev) => ({
      ...(prev ?? { ...seoSettings, pageOverrides: seoSettings.pageOverrides || {} }),
      ...patch,
    }));
  };

  const updatePageOverride = (key: string, field: 'title' | 'description', value: string) => {
    setLocalDraft((prev) => {
      const base = prev ?? { ...seoSettings, pageOverrides: seoSettings.pageOverrides || {} };
      return {
        ...base,
        pageOverrides: {
          ...(base.pageOverrides || {}),
          [key]: {
            title: field === 'title' ? value : base.pageOverrides?.[key]?.title || '',
            description:
              field === 'description' ? value : base.pageOverrides?.[key]?.description || '',
          },
        },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await saveSeoSettings(
        {
          ...form,
          id: 'main',
          defaultMetaTitle: form.defaultMetaTitle.trim(),
          defaultMetaDescription: form.defaultMetaDescription.trim(),
          keywords: form.keywords?.trim() || '',
        },
        actor
      );
      setLocalDraft(null);
      setNotice('SEO metadata and social share configuration saved.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save SEO settings.'));
    } finally {
      setSaving(false);
    }
  };

  const productsMissingSeo = products.filter((p) => !p.seoTitle || !p.seoDescription).length;
  const categoriesMissingSeo = categories.filter((c) => !c.seoTitle || !c.seoDescription).length;
  const brandsMissingSeo = brands.filter((b) => !b.seoTitle || !b.seoDescription).length;

  return (
    <AdminShell
      title="SEO Settings"
      subtitle="Manage default search engine titles, OpenGraph share cards, and per-page meta overrides."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {products.length} indexed products &bull; {categories.length} categories
            {dirty ? ' (Unsaved changes)' : ''}
          </span>
          <button
            type="submit"
            form="seo-settings-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save SEO Config'}</span>
          </button>
        </div>
      }
    >
      <form id="seo-settings-form" onSubmit={handleSubmit} className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#ba1a1a] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Catalog SEO Coverage Summary */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            href="/admin/products"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 shadow-xs transition-all"
          >
            <div className="text-[11px] font-bold uppercase text-[#4a554a]">Product Meta Tags</div>
            <div className="text-xl font-extrabold text-[#171c18] mt-1">
              {products.length - productsMissingSeo} / {products.length} Customized
            </div>
            <div className="text-[11px] text-[#388e3c] font-semibold mt-0.5">
              {productsMissingSeo} using smart fallback titles
            </div>
          </Link>
          <Link
            href="/admin/categories"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 shadow-xs transition-all"
          >
            <div className="text-[11px] font-bold uppercase text-[#4a554a]">Category Meta Tags</div>
            <div className="text-xl font-extrabold text-[#171c18] mt-1">
              {categories.length - categoriesMissingSeo} / {categories.length} Customized
            </div>
            <div className="text-[11px] text-[#388e3c] font-semibold mt-0.5">
              Manage per-category metadata
            </div>
          </Link>
          <Link
            href="/admin/brands"
            className="bg-white rounded-2xl border border-[#e6ebe6] hover:border-[#1b5e20] p-4 shadow-xs transition-all"
          >
            <div className="text-[11px] font-bold uppercase text-[#4a554a]">Brand Meta Tags</div>
            <div className="text-xl font-extrabold text-[#171c18] mt-1">
              {brands.length - brandsMissingSeo} / {brands.length} Customized
            </div>
            <div className="text-[11px] text-[#388e3c] font-semibold mt-0.5">
              Manage per-brand metadata
            </div>
          </Link>
        </section>

        {/* Global Fallback SEO & OG Share Image */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4 text-xs">
          <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
            <Search className="w-4 h-4 text-[#1b5e20]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Default Storefront Metadata &amp; Social Share Preview
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div>
                <label className="font-bold block mb-1">Default Meta Title *</label>
                <input
                  type="text"
                  required
                  value={form.defaultMetaTitle}
                  onChange={(e) => updateForm({ defaultMetaTitle: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Default Meta Description *</label>
                <textarea
                  rows={3}
                  required
                  value={form.defaultMetaDescription}
                  onChange={(e) => updateForm({ defaultMetaDescription: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Global Search Keywords</label>
                <input
                  type="text"
                  value={form.keywords || ''}
                  onChange={(e) => updateForm({ keywords: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                <div className="text-[10px] font-bold uppercase text-[#388e3c] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Google Search Snippet Preview</span>
                </div>
                <div className="text-sm font-bold text-[#1b5e20] line-clamp-1">
                  {form.defaultMetaTitle}
                </div>
                <div className="text-[11px] text-[#388e3c]">https://hioppa.lk</div>
                <p className="text-[11px] text-[#4a554a] line-clamp-2">
                  {form.defaultMetaDescription}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {form.defaultOgImageUrl && (
                    <StoreImage
                      src={form.defaultOgImageUrl}
                      alt="Default OG"
                      className="w-12 h-12 rounded-lg object-contain bg-white border border-[#e6ebe6] p-1"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-[#171c18]">Default Social Share Image</div>
                    <div className="text-[10px] text-[#4a554a] truncate">
                      {form.defaultOgImageUrl || 'Not selected'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] font-bold shrink-0"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Select</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Per-Page SEO Overrides */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4 text-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
            Core Page SEO Overrides
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PAGE_KEYS.map(({ key, label }) => {
              const current = form.pageOverrides?.[key] || { title: '', description: '' };
              return (
                <div
                  key={key}
                  className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2.5"
                >
                  <div className="font-extrabold text-[#1b5e20] uppercase tracking-wider text-[11px]">
                    {label}
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Page Meta Title</label>
                    <input
                      type="text"
                      value={current.title}
                      onChange={(e) => updatePageOverride(key, 'title', e.target.value)}
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Page Meta Description</label>
                    <textarea
                      rows={2}
                      value={current.description}
                      onChange={(e) => updatePageOverride(key, 'description', e.target.value)}
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-1.5"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </form>

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        defaultMediaType="banner"
        accept="image"
        onSelect={(url) => updateForm({ defaultOgImageUrl: url })}
      />
    </AdminShell>
  );
}

export default function AdminSeoPage() {
  return (
    <AdminGuard>
      <SeoSettingsContent />
    </AdminGuard>
  );
}
