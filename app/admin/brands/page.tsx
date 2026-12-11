'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteBrand,
  saveBrand,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { BrandMeta, CategoryMeta, CmsStatus } from '@/lib/types';

function emptyBrand(): BrandMeta {
  const id = `brand-${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    name: '',
    tagline: '',
    specialty: '',
    description: '',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-beauty',
    logoImage: '',
    coverImage: '',
    featured: true,
    enabled: true,
    displayOrder: 20,
    seoTitle: '',
    seoDescription: '',
    status: 'draft',
  };
}

function BrandsContent() {
  const { user } = useAdminAuth();
  const [brands, setBrands] = useState<BrandMeta[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [editing, setEditing] = useState<BrandMeta | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<'logoImage' | 'coverImage' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const u1 = subscribeAdminCollection<BrandMeta>('brands', setBrands);
    const u2 = subscribeAdminCollection<CategoryMeta>('categories', setCategories);
    return () => {
      u1();
      u2();
    };
  }, []);

  const sorted = useMemo(
    () => [...brands].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999)),
    [brands]
  );

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleSave = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor || !editing.name.trim()) {
      setError('Please enter a brand name before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(editing.slug || editing.name);
      const id = isNew ? toSafeId(slug) : editing.id || toSafeId(slug);
      const payload: BrandMeta = {
        ...editing,
        id,
        slug: slug || id,
        name: editing.name.trim(),
        tagline: editing.tagline.trim() || 'Korean Brand',
        specialty: editing.specialty.trim() || 'Authentic South Korean Formulation',
        description: editing.description.trim() || `${editing.name.trim()} direct Korean import.`,
        countryOrigin: editing.countryOrigin.trim() || 'Seoul, South Korea',
        primaryCategory: editing.primaryCategory || categories[0]?.slug || 'k-beauty',
        featured: editing.featured !== false,
        enabled: editing.enabled !== false,
        displayOrder: Number(editing.displayOrder) || 1,
        status: statusOverride || editing.status || 'draft',
      };
      await saveBrand(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved brand "${payload.name}" (${payload.status})`,
      });
      setNotice(`Saved brand "${payload.name}".`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save brand.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (brand: BrandMeta) => {
    if (!actor) return;
    setError(null);
    try {
      await deleteBrand(brand.id || brand.slug, {
        ...actor,
        summary: `Deleted brand "${brand.name}"`,
      });
      setNotice(`Deleted brand "${brand.name}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete brand.'));
    }
  };

  return (
    <AdminShell
      title="Korean Brands Management"
      subtitle="Add and customize South Korean brands, logos, origin notes, and homepage visibility."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">{sorted.length} brands configured</span>
          <button
            type="button"
            onClick={() => {
              setIsNew(true);
              setEditing(emptyBrand());
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Add Brand</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {sorted.map((b) => (
            <div
              key={b.id || b.slug}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="w-11 h-11 rounded-full bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-center overflow-hidden">
                    {b.logoImage ? (
                      <StoreImage src={b.logoImage} alt={b.name} className="w-8 h-8 object-contain" />
                    ) : (
                      <Award className="w-5 h-5 text-[#1b5e20]" />
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      b.status === 'published'
                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {b.status || 'published'}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-[#171c18]">{b.name}</h3>
                <p className="text-[11px] font-bold text-[#388e3c]">{b.tagline}</p>
                <p className="text-xs text-[#4a554a] mt-2 line-clamp-2">{b.description}</p>
              </div>
              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#717a6d]">
                  {b.countryOrigin}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNew(false);
                      setEditing({ ...b });
                    }}
                    className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(b)}
                    className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#ba1a1a] text-[#ba1a1a]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#171c18]">
                {isNew ? 'Add New Korean Brand' : `Edit Brand: ${editing.name}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">Brand Name *</label>
                  <input
                    type="text"
                    value={editing.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditing({
                        ...editing,
                        name: val,
                        slug: isNew ? toSlug(val) : editing.slug,
                      });
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Slug *</label>
                  <input
                    type="text"
                    value={editing.slug}
                    onChange={(e) => setEditing({ ...editing, slug: toSlug(e.target.value) })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Tagline</label>
                  <input
                    type="text"
                    value={editing.tagline}
                    onChange={(e) => setEditing({ ...editing, tagline: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Primary Category</label>
                  <select
                    value={editing.primaryCategory}
                    onChange={(e) =>
                      setEditing({ ...editing, primaryCategory: e.target.value })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  >
                    {(categories.length > 0
                      ? categories
                      : [
                          { slug: 'k-beauty', name: 'K-Beauty' },
                          { slug: 'k-food', name: 'K-Food' },
                          { slug: 'k-lifestyle', name: 'K-Lifestyle' },
                          { slug: 'k-goods', name: 'K-Goods' },
                        ]
                    ).map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Specialty</label>
                  <input
                    type="text"
                    value={editing.specialty}
                    onChange={(e) => setEditing({ ...editing, specialty: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Country Origin</label>
                  <input
                    type="text"
                    value={editing.countryOrigin}
                    onChange={(e) => setEditing({ ...editing, countryOrigin: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-2">
                  <span className="font-bold truncate">
                    {editing.logoImage ? 'Logo Selected' : 'Brand Logo'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaTarget('logoImage')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Pick Logo</span>
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-2">
                  <span className="font-bold truncate">
                    {editing.coverImage ? 'Cover Selected' : 'Cover Banner'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaTarget('coverImage')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Pick Cover</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.featured !== false}
                    onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span className="font-semibold">Featured on Homepage</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.enabled !== false}
                    onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span className="font-semibold">Enabled</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-bold">Order:</span>
                  <input
                    type="number"
                    value={editing.displayOrder ?? 1}
                    onChange={(e) =>
                      setEditing({ ...editing, displayOrder: Number(e.target.value) })
                    }
                    className="w-20 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2 py-1"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="px-4 py-2 rounded-lg border border-[#1b5e20] bg-white text-[#1b5e20] text-xs font-bold uppercase"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('published')}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Publish Brand'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaTarget !== null}
        onClose={() => setMediaTarget(null)}
        defaultMediaType="brand"
        accept="image"
        onSelect={(url) => {
          if (editing && mediaTarget) {
            setEditing({ ...editing, [mediaTarget]: url });
          }
        }}
      />
    </AdminShell>
  );
}

export default function AdminBrandsPage() {
  return (
    <AdminGuard>
      <BrandsContent />
    </AdminGuard>
  );
}
