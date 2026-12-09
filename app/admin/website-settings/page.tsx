'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Globe,
  ImagePlus,
  Megaphone,
  Save,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveWebsiteSettings } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { WebsiteSettings } from '@/lib/types';

function WebsiteSettingsContent() {
  const { user } = useAdminAuth();
  const { websiteSettings } = useCms();
  const [localDraft, setLocalDraft] = useState<WebsiteSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<
    'logoUrl' | 'hetlLogoUrl' | 'faviconUrl' | null
  >(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = localDraft ?? websiteSettings;
  const dirty = localDraft !== null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateForm = (patch: Partial<WebsiteSettings>) => {
    setLocalDraft((prev) => ({ ...(prev ?? websiteSettings), ...patch }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await saveWebsiteSettings(
        {
          ...form,
          id: 'main',
          websiteName: form.websiteName.trim() || 'HI OPPA',
          logoUrl: form.logoUrl.trim() || '/assets/aistudio/hi-oppa-logo_a658686b.png',
          currencyCode: form.currencyCode.trim() || 'LKR',
          currencySymbol: form.currencySymbol.trim() || 'Rs.',
          standardShippingFeeLkr: 0,
          outstationShippingFeeLkr: 0,
          weightBasedDeliveryNote:
            form.weightBasedDeliveryNote?.trim() ||
            'Islandwide delivery fees are determined based on the weight of the products and confirmed upon parcel weighing & dispatch.',
        },
        actor
      );
      setLocalDraft(null);
      setNotice('Website settings saved and synced globally across storefront & checkout.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save website settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Website Settings"
      subtitle="Control storefront identity, brand logos, top announcement bar, shipping fees, and maintenance mode."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            Status: {form.sitePublished ? 'Public Storefront Active' : 'Maintenance Mode'}
            {dirty ? ' • Unsaved changes' : ''}
          </span>
          <button
            type="submit"
            form="website-settings-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      }
    >
      <form id="website-settings-form" onSubmit={handleSubmit} className="space-y-6">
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

        {/* Storefront Visibility & Branding */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Storefront Identity &amp; Logos
              </h2>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.sitePublished}
                onChange={(e) => updateForm({ sitePublished: e.target.checked })}
                className="w-4 h-4 accent-[#1b5e20]"
              />
              <span className="font-bold text-[#171c18]">Storefront Live (Uncheck for Maintenance)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-bold block mb-1">Website Name *</label>
              <input
                type="text"
                required
                value={form.websiteName}
                onChange={(e) => updateForm({ websiteName: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Currency Code *</label>
              <input
                type="text"
                required
                value={form.currencyCode}
                onChange={(e) => updateForm({ currencyCode: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 uppercase"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Currency Symbol *</label>
              <input
                type="text"
                required
                value={form.currencySymbol}
                onChange={(e) => updateForm({ currencySymbol: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { key: 'logoUrl' as const, label: 'Primary Header Logo', val: form.logoUrl },
              {
                key: 'hetlLogoUrl' as const,
                label: 'HETL Gold Logo',
                val: form.hetlLogoUrl || '',
              },
              {
                key: 'faviconUrl' as const,
                label: 'Favicon / Browser Icon',
                val: form.faviconUrl || '',
              },
            ].map((slot) => (
              <div
                key={slot.key}
                className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-white border border-[#e6ebe6] flex items-center justify-center p-1 shrink-0">
                    {slot.val ? (
                      <StoreImage
                        src={slot.val}
                        alt={slot.label}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <Globe className="w-5 h-5 text-[#717a6d]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#171c18] truncate">{slot.label}</div>
                    <div className="text-[10px] text-[#4a554a] truncate">{slot.val || 'None'}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaTarget(slot.key)}
                  className="p-2 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] shrink-0"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {!form.sitePublished && (
            <div>
              <label className="font-bold block mb-1 text-amber-800">
                Maintenance Notice Banner (Shown to visitors while unpublished)
              </label>
              <textarea
                rows={2}
                value={form.maintenanceMessage || ''}
                onChange={(e) => updateForm({ maintenanceMessage: e.target.value })}
                className="w-full bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
              />
            </div>
          )}
        </section>

        {/* Announcement Bar & Shipping */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#1b5e20]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Top Announcement Bar
                </h2>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.announcementEnabled}
                  onChange={(e) => updateForm({ announcementEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span className="font-bold">Enabled</span>
              </label>
            </div>
            <div>
              <label className="font-bold block mb-1">Announcement Copy</label>
              <input
                type="text"
                value={form.announcementText}
                onChange={(e) => updateForm({ announcementText: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>

            <div className="pt-2 border-t border-[#e6ebe6] space-y-3">
              <div className="font-extrabold uppercase tracking-wider text-[#171c18]">
                Newsletter Section Copy
              </div>
              <div>
                <label className="font-bold block mb-1">Heading</label>
                <input
                  type="text"
                  value={form.newsletterHeading || ''}
                  onChange={(e) => updateForm({ newsletterHeading: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.newsletterDescription || ''}
                  onChange={(e) => updateForm({ newsletterDescription: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#1b5e20]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Islandwide Delivery Fees &amp; Analytics
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] text-[10px] font-extrabold uppercase tracking-wider">
                Weight-Based Pricing
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#f0f5ee] border border-[#a5d6a7]/70 space-y-1.5">
              <p className="text-xs font-extrabold text-[#1b5e20]">
                Delivery charges are determined based on the weight of the products
              </p>
              <p className="text-[11px] text-[#4a554a] leading-relaxed">
                Fixed Colombo/Western Province vs Outstation shipping rates are disabled. Courier charges
                are assessed based on total parcel weight after order placement and parcel packing.
              </p>
            </div>
            <div>
              <label className="font-bold block mb-1">
                Weight-Based Delivery Policy Note (Shown at Cart &amp; Checkout)
              </label>
              <textarea
                rows={2}
                value={
                  form.weightBasedDeliveryNote ||
                  'Islandwide delivery fees are determined based on the weight of the products and confirmed upon parcel weighing & dispatch.'
                }
                onChange={(e) => updateForm({ weightBasedDeliveryNote: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div className="pt-2 border-t border-[#e6ebe6]">
              <label className="font-bold block mb-1">Google Analytics Measurement ID (Optional)</label>
              <input
                type="text"
                value={form.gaMeasurementId || ''}
                onChange={(e) => updateForm({ gaMeasurementId: e.target.value })}
                placeholder="G-XXXXXXXXXX"
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
              />
            </div>
          </section>
        </div>
      </form>

      <MediaPickerModal
        open={Boolean(mediaTarget)}
        onClose={() => setMediaTarget(null)}
        defaultMediaType="logo"
        accept="image"
        onSelect={(url) => {
          if (mediaTarget === 'logoUrl') updateForm({ logoUrl: url });
          if (mediaTarget === 'hetlLogoUrl') updateForm({ hetlLogoUrl: url });
          if (mediaTarget === 'faviconUrl') updateForm({ faviconUrl: url });
        }}
      />
    </AdminShell>
  );
}

export default function AdminWebsiteSettingsPage() {
  return (
    <AdminGuard>
      <WebsiteSettingsContent />
    </AdminGuard>
  );
}
