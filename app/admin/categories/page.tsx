'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteCategory,
  saveCategory,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { CategoryMeta, CmsStatus } from '@/lib/types';

function emptyCategory(): CategoryMeta {
  const id = `cat-${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    name: '',
    subtitle: '',
    description: '',
    itemCountLabel: 'Curated Imports',
    ctaLabel: 'Explore Category',
    image: '',
    subcategories: [],
    displayOrder: 10,
    enabled: true,
    showOnHomepage: true,
    seoTitle: '',
    seoDescription: '',
    status: 'draft',
  };
}

function CategoriesContent() {
  const { user } = useAdminAuth();
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [editing, setEditing] = useState<CategoryMeta | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [subcatInput, setSubcatInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminCollection<CategoryMeta>('categories', setCategories);
    return () => unsub();
  }, []);

  const sorted = useMemo(
    () => [...categories].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999)),
    [categories]
  );

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const openEditor = (cat?: CategoryMeta) => {
    if (cat) {
      setIsNew(false);
      setEditing({ ...cat, subcategories: cat.subcategories || [] });
      setSubcatInput((cat.subcategories || []).join(', '));
    } else {
      const fresh = emptyCategory();
      setIsNew(true);
      setEditing(fresh);
      setSubcatInput('');
    }
  };

  const handleSave = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor || !editing.name.trim()) {
      setError('Please enter a category name before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(editing.slug || editing.name);
      const id = isNew ? toSafeId(slug) : editing.id || toSafeId(slug);
      const payload: CategoryMeta = {
        ...editing,
        id,
        slug: slug || id,
        name: editing.name.trim(),
        subtitle: editing.subtitle.trim() || 'Korean Imports',
        description: editing.description.trim() || `${editing.name} imports from South Korea.`,
        itemCountLabel: editing.itemCountLabel.trim() || 'Curated Items',
        ctaLabel: editing.ctaLabel.trim() || `Explore ${editing.name.trim()}`,
        subcategories: subcatInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        displayOrder: Number(editing.displayOrder) || 1,
        enabled: editing.enabled !== false,
        showOnHomepage: editing.showOnHomepage !== false,
        status: statusOverride || editing.status || 'draft',
      };
      await saveCategory(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved category "${payload.name}" (${payload.status})`,
      });
      setNotice(`Saved category "${payload.name}".`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save category.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: CategoryMeta) => {
    if (!actor) return;
    setError(null);
    try {
      await deleteCategory(cat.id || cat.slug, {
        ...actor,
        summary: `Deleted category "${cat.name}"`,
      });
      setNotice(`Deleted category "${cat.name}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete category.'));
    }
  };

  return (
    <AdminShell
      title="Categories & Subcategories"
      subtitle="Organize HI OPPA store categories, display order, homepage visibility, and subcategories."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {sorted.length} categories configured in Firestore
          </span>
          <button
            type="button"
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Add Category</span>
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sorted.map((cat) => (
            <div
              key={cat.id || cat.slug}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                      Order #{cat.displayOrder ?? 1} &bull; /{cat.slug}
                    </span>
                    <h3 className="text-lg font-extrabold text-[#171c18]">{cat.name}</h3>
                    <p className="text-xs font-semibold text-[#4a554a]">{cat.subtitle}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      cat.status === 'published'
                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {cat.status || 'published'}
                  </span>
                </div>
                <p className="text-xs text-[#4a554a] leading-relaxed line-clamp-2">
                  {cat.description}
                </p>
                {cat.subcategories && cat.subcategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {cat.subcategories.map((sub) => (
                      <span
                        key={sub}
                        className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-semibold text-[#171c18]"
                      >
                        {sub}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-between text-xs">
                <span className="text-[11px] font-semibold text-[#4a554a]">
                  {cat.showOnHomepage ? 'Shown on Homepage' : 'Catalog Only'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditor(cat)}
                    className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(cat)}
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
                {isNew ? 'Add New Category' : `Edit Category: ${editing.name}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">Category Name *</label>
                  <input
                    type="text"
                    value={editing.name}
                    onChange={(e) => {
                      const name = e.target.value;
                      setEditing({
                        ...editing,
                        name,
                        slug: isNew ? toSlug(name) : editing.slug,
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
                  <label className="font-bold block mb-1">Subtitle</label>
                  <input
                    type="text"
                    value={editing.subtitle}
                    onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Display Order</label>
                  <input
                    type="number"
                    value={editing.displayOrder ?? 1}
                    onChange={(e) =>
                      setEditing({ ...editing, displayOrder: Number(e.target.value) })
                    }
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

              <div>
                <label className="font-bold block mb-1">Subcategories (comma-separated)</label>
                <input
                  type="text"
                  value={subcatInput}
                  onChange={(e) => setSubcatInput(e.target.value)}
                  placeholder="e.g. Serums & Ampoules, Pore Care, Sheet Masks"
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">CTA Label</label>
                  <input
                    type="text"
                    value={editing.ctaLabel}
                    onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Item Count Badge Label</label>
                  <input
                    type="text"
                    value={editing.itemCountLabel}
                    onChange={(e) => setEditing({ ...editing, itemCountLabel: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.enabled !== false}
                    onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span className="font-semibold">Enabled on Storefront</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.showOnHomepage !== false}
                    onChange={(e) => setEditing({ ...editing, showOnHomepage: e.target.checked })}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span className="font-semibold">Feature in Homepage Pillars</span>
                </label>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <div className="flex items-center gap-3">
                  {editing.image && (
                    <StoreImage
                      src={editing.image}
                      alt={editing.name}
                      className="w-10 h-10 object-cover rounded border border-[#e6ebe6]"
                    />
                  )}
                  <span className="font-semibold text-[#171c18]">
                    {editing.image ? 'Category image selected' : 'No custom category image'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] font-bold"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Select Image</span>
                </button>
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
                {saving ? 'Saving...' : 'Publish Category'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        defaultMediaType="category"
        accept="image"
        onSelect={(url) => editing && setEditing({ ...editing, image: url })}
      />
    </AdminShell>
  );
}

export default function AdminCategoriesPage() {
  return (
    <AdminGuard>
      <CategoriesContent />
    </AdminGuard>
  );
}
