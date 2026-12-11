'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ImagePlus, Layers, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteCollection,
  saveCollection,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { CmsCollection, CmsStatus, Product } from '@/lib/types';

function emptyCollection(): CmsCollection {
  const id = `col-${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    title: '',
    subtitle: '',
    description: '',
    image: '',
    coverImage: '',
    productIds: [],
    featured: true,
    displayOrder: 10,
    seoTitle: '',
    seoDescription: '',
    status: 'draft',
  };
}

function CollectionsContent() {
  const { user } = useAdminAuth();
  const [collections, setCollections] = useState<CmsCollection[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<CmsCollection | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const u1 = subscribeAdminCollection<CmsCollection>('collections', setCollections);
    const u2 = subscribeAdminCollection<Product>('products', setProducts);
    return () => {
      u1();
      u2();
    };
  }, []);

  const sorted = useMemo(
    () => [...collections].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999)),
    [collections]
  );

  const visibleProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q)
    );
  }, [prodSearch, products]);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleSave = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor || !editing.title.trim()) {
      setError('Please enter a collection title before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(editing.slug || editing.title);
      const id = isNew ? toSafeId(slug) : editing.id;
      const payload: CmsCollection = {
        ...editing,
        id,
        slug: slug || id,
        title: editing.title.trim(),
        subtitle: editing.subtitle?.trim() || '',
        description: editing.description.trim() || `${editing.title.trim()} collection.`,
        displayOrder: Number(editing.displayOrder) || 1,
        status: statusOverride || editing.status || 'draft',
      };
      await saveCollection(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved collection "${payload.title}" (${payload.productIds.length} products)`,
      });
      setNotice(`Saved collection "${payload.title}".`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save collection.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (col: CmsCollection) => {
    if (!actor) return;
    setError(null);
    try {
      await deleteCollection(col.id, {
        ...actor,
        summary: `Deleted collection "${col.title}"`,
      });
      setNotice(`Deleted collection "${col.title}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete collection.'));
    }
  };

  return (
    <AdminShell
      title="Collections Management"
      subtitle="Create curated Korean product collections and assign storefront products."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">{sorted.length} collections</span>
          <button
            type="button"
            onClick={() => {
              setIsNew(true);
              setEditing(emptyCollection());
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Add Collection</span>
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
          {sorted.map((col) => (
            <div
              key={col.id}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#171c18]">{col.title}</h3>
                      <span className="text-[11px] font-mono text-[#388e3c]">
                        /shop?collection={col.slug}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      col.status === 'published'
                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {col.status}
                  </span>
                </div>
                <p className="text-xs text-[#4a554a] mt-2 line-clamp-2">{col.description}</p>
              </div>
              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-between">
                <span className="text-xs font-bold text-[#1b5e20]">
                  {col.productIds.length} Assigned Products
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNew(false);
                      setEditing({ ...col });
                    }}
                    className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(col)}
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
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#171c18]">
                {isNew ? 'Create Collection' : `Edit Collection: ${editing.title}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">Collection Title *</label>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditing({
                        ...editing,
                        title: val,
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
                  <label className="font-bold block mb-1">Subtitle</label>
                  <input
                    type="text"
                    value={editing.subtitle || ''}
                    onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Display Order</label>
                  <input
                    type="number"
                    value={editing.displayOrder}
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
                  rows={2}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.featured}
                    onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span className="font-bold">Featured Collection</span>
                </label>
                <button
                  type="button"
                  onClick={() => setMediaOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{editing.image ? 'Change Image' : 'Pick Cover Image'}</span>
                </button>
              </div>

              {/* Multi-Product Selector */}
              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#171c18] uppercase text-[11px]">
                    Assign Products ({editing.productIds.length} selected)
                  </span>
                  <div className="relative w-64">
                    <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      placeholder="Filter products..."
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg pl-8 pr-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {visibleProducts.map((p) => {
                    const checked = editing.productIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer ${
                          checked
                            ? 'bg-[#e8f5e9] border-[#1b5e20]'
                            : 'bg-white border-[#e6ebe6]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const nextIds = checked
                              ? editing.productIds.filter((id) => id !== p.id)
                              : [...editing.productIds, p.id];
                            setEditing({ ...editing, productIds: nextIds });
                          }}
                          className="w-4 h-4 accent-[#1b5e20]"
                        />
                        <span className="truncate font-semibold text-[#171c18]">{p.name}</span>
                      </label>
                    );
                  })}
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
                {saving ? 'Saving...' : 'Publish Collection'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        defaultMediaType="collection"
        accept="image"
        onSelect={(url) => editing && setEditing({ ...editing, image: url, coverImage: url })}
      />
    </AdminShell>
  );
}

export default function AdminCollectionsPage() {
  return (
    <AdminGuard>
      <CollectionsContent />
    </AdminGuard>
  );
}
