'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteOffer,
  isOfferCurrentlyActive,
  saveOffer,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { BrandMeta, CategoryMeta, CmsOffer, CmsStatus, Product } from '@/lib/types';

function emptyOffer(): CmsOffer {
  const id = `offer-${Date.now().toString(36)}`;
  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);
  return {
    id,
    slug: id,
    title: '',
    subtitle: 'Promotional Batch Allowance',
    description: '',
    badgeText: 'FLASH DEAL',
    discountType: 'percentage',
    discountValue: 15,
    targetType: 'products',
    targetIds: [],
    startDate: today,
    endDate: nextMonth,
    bannerImage: '',
    showOnHomepage: true,
    active: true,
    status: 'draft',
  };
}

function OffersContent() {
  const { user } = useAdminAuth();
  const [offers, setOffers] = useState<CmsOffer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [brands, setBrands] = useState<BrandMeta[]>([]);

  const [editing, setEditing] = useState<CmsOffer | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeAdminCollection<CmsOffer>('offers', setOffers),
      subscribeAdminCollection<Product>('products', setProducts),
      subscribeAdminCollection<CategoryMeta>('categories', setCategories),
      subscribeAdminCollection<BrandMeta>('brands', setBrands),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleSave = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor || !editing.title.trim()) {
      setError('Please enter an offer title before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(editing.slug || editing.title);
      const id = isNew ? toSafeId(slug) : editing.id;
      const payload: CmsOffer = {
        ...editing,
        id,
        slug: slug || id,
        title: editing.title.trim(),
        discountValue: Math.max(0, Number(editing.discountValue) || 0),
        status: statusOverride || editing.status || 'draft',
      };
      await saveOffer(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved offer "${payload.title}" (${payload.discountType === 'percentage' ? `${payload.discountValue}%` : `Rs. ${payload.discountValue}`})`,
      });
      setNotice(`Saved offer "${payload.title}".`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save special offer.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (offer: CmsOffer) => {
    if (!actor) return;
    setError(null);
    try {
      await deleteOffer(offer.id, {
        ...actor,
        summary: `Deleted offer "${offer.title}"`,
      });
      setNotice(`Deleted offer "${offer.title}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete special offer.'));
    }
  };

  const targetChoices = editing
    ? editing.targetType === 'categories'
      ? categories.map((c) => ({ id: c.slug, label: c.name }))
      : editing.targetType === 'brands'
      ? brands.map((b) => ({ id: b.slug, label: b.name }))
      : products.map((p) => ({ id: p.id, label: p.name }))
    : [];

  return (
    <AdminShell
      title="Special Offers & Flash Deals"
      subtitle="Configure automatic LKR or percentage promotional discounts with schedule dates and homepage visibility."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {offers.filter((o) => isOfferCurrentlyActive(o)).length} currently active on storefront
          </span>
          <button
            type="button"
            onClick={() => {
              setIsNew(true);
              setEditing(emptyOffer());
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Create Offer</span>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {offers.map((offer) => {
            const liveNow = isOfferCurrentlyActive(offer);
            return (
              <div
                key={offer.id}
                className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-[#1b5e20] text-white text-[10px] font-bold uppercase">
                        {offer.badgeText ||
                          (offer.discountType === 'percentage'
                            ? `-${offer.discountValue}%`
                            : `-Rs. ${offer.discountValue}`)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          liveNow
                            ? 'bg-[#e8f5e9] text-[#1b5e20]'
                            : 'bg-[#f5f7f5] text-[#4a554a]'
                        }`}
                      >
                        {liveNow ? 'Live & Applying' : offer.status}
                      </span>
                    </div>
                    <Tag className="w-4 h-4 text-[#388e3c]" />
                  </div>
                  <h3 className="text-base font-extrabold text-[#171c18]">{offer.title}</h3>
                  <p className="text-xs text-[#4a554a] mt-1">{offer.description}</p>
                  <div className="mt-3 text-[11px] font-semibold text-[#171c18] space-y-1">
                    <div>
                      Discount:{' '}
                      <span className="text-[#1b5e20] font-extrabold">
                        {offer.discountType === 'percentage'
                          ? `${offer.discountValue}% off`
                          : `Rs. ${offer.discountValue} off`}
                      </span>{' '}
                      across {offer.targetIds.length} {offer.targetType}
                    </div>
                    <div className="text-[#717a6d]">
                      Schedule: {offer.startDate} → {offer.endDate}
                    </div>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-between">
                  <span className="text-[11px] text-[#4a554a]">
                    {offer.showOnHomepage ? 'Featured on Homepage' : 'Catalog Discount Only'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsNew(false);
                        setEditing({ ...offer });
                      }}
                      className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(offer)}
                      className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#ba1a1a] text-[#ba1a1a]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#171c18]">
                {isNew ? 'Create Promotional Offer' : `Edit Offer: ${editing.title}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">Offer Title *</label>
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
                  <label className="font-bold block mb-1">Badge Label</label>
                  <input
                    type="text"
                    value={editing.badgeText || ''}
                    onChange={(e) => setEditing({ ...editing, badgeText: e.target.value })}
                    placeholder="e.g. -18% OFF or FLASH DEAL"
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Discount Type</label>
                  <select
                    value={editing.discountType}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        discountType: e.target.value as 'percentage' | 'fixed',
                      })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed LKR Amount (Rs.)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Discount Value</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.discountValue}
                    onChange={(e) =>
                      setEditing({ ...editing, discountValue: Number(e.target.value) })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Start Date</label>
                  <input
                    type="date"
                    value={editing.startDate}
                    onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">End Date</label>
                  <input
                    type="date"
                    value={editing.endDate}
                    onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editing.active}
                      onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span className="font-bold">Offer Active</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editing.showOnHomepage}
                      onChange={(e) =>
                        setEditing({ ...editing, showOnHomepage: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span className="font-bold">Show on Homepage Offers Section</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{editing.bannerImage ? 'Change Banner' : 'Banner Image'}</span>
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase text-[11px]">Apply Discount To:</span>
                  <select
                    value={editing.targetType}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        targetType: e.target.value as 'products' | 'categories' | 'brands',
                        targetIds: [],
                      })
                    }
                    className="bg-white border border-[#e6ebe6] rounded-lg px-3 py-1.5 font-bold"
                  >
                    <option value="products">Specific Products</option>
                    <option value="categories">Categories</option>
                    <option value="brands">Brands</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {targetChoices.map((choice) => {
                    const checked = editing.targetIds.includes(choice.id);
                    return (
                      <label
                        key={choice.id}
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                          checked ? 'bg-[#e8f5e9] border-[#1b5e20]' : 'bg-white border-[#e6ebe6]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? editing.targetIds.filter((i) => i !== choice.id)
                              : [...editing.targetIds, choice.id];
                            setEditing({ ...editing, targetIds: next });
                          }}
                          className="w-4 h-4 accent-[#1b5e20]"
                        />
                        <span className="truncate font-semibold">{choice.label}</span>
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
                {saving ? 'Saving...' : 'Publish Offer'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        defaultMediaType="banner"
        accept="image"
        onSelect={(url) => editing && setEditing({ ...editing, bannerImage: url })}
      />
    </AdminShell>
  );
}

export default function AdminOffersPage() {
  return (
    <AdminGuard>
      <OffersContent />
    </AdminGuard>
  );
}
