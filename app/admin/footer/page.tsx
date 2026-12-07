'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  PanelBottom,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveFooterSettings } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { FooterSettings } from '@/lib/types';

function FooterManagementContent() {
  const { user } = useAdminAuth();
  const { footerSettings } = useCms();
  const [localDraft, setLocalDraft] = useState<FooterSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [badgeInput, setBadgeInput] = useState('');
  const [mediaTarget, setMediaTarget] = useState<'footerLogoUrl' | 'hetlLogoUrl' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = localDraft ?? footerSettings;
  const dirty = localDraft !== null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateForm = (patch: Partial<FooterSettings>) => {
    setLocalDraft((prev) => ({ ...(prev ?? footerSettings), ...patch }));
  };

  const addBadge = () => {
    const val = badgeInput.trim();
    if (!val) return;
    if (form.paymentBadges.includes(val)) {
      setBadgeInput('');
      return;
    }
    updateForm({ paymentBadges: [...form.paymentBadges, val] });
    setBadgeInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await saveFooterSettings(
        {
          ...form,
          id: 'main',
          companyDescription: form.companyDescription.trim(),
          legalEntity: form.legalEntity.trim(),
          registrationNo: form.registrationNo.trim(),
          copyrightText: form.copyrightText.trim(),
          paymentBadges: form.paymentBadges.map((b) => b.trim()).filter(Boolean),
        },
        actor
      );
      setLocalDraft(null);
      setNotice('Footer branding, legal entity info, and visibility toggles saved.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save footer settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Footer Management"
      subtitle="Configure footer logos (HI OPPA & Hanguk Eco Trade Lanka), legal registration, payment badges, and visibility."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {form.paymentBadges.length} trust/payment badges configured
            {dirty ? ' (Unsaved changes)' : ''}
          </span>
          <button
            type="submit"
            form="footer-settings-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Footer Settings'}</span>
          </button>
        </div>
      }
    >
      <form id="footer-settings-form" onSubmit={handleSubmit} className="space-y-6">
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

        {/* Logos & Visual Identity */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
            <PanelBottom className="w-4 h-4 text-[#1b5e20]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Footer Brand &amp; Corporate Logos
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="font-bold text-[#171c18]">HI OPPA Footer Brand Logo</div>
              <div className="flex items-center gap-4">
                <div className="w-28 h-16 rounded-lg bg-[#0d1f0e] border border-[#e6ebe6] flex items-center justify-center p-2 shrink-0">
                  {form.footerLogoUrl ? (
                    <StoreImage
                      src={form.footerLogoUrl}
                      alt="HI OPPA Footer Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-white/60">No Logo</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setMediaTarget('footerLogoUrl')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] font-bold"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Change Logo</span>
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="font-bold text-[#171c18]">
                HANGUK ECO TRADE LANKA (PVT) LIMITED Gold Logo
              </div>
              <div className="flex items-center gap-4">
                <div className="w-28 h-16 rounded-lg bg-[#0d1f0e] border border-[#e6ebe6] flex items-center justify-center p-2 shrink-0">
                  {form.hetlLogoUrl ? (
                    <StoreImage
                      src={form.hetlLogoUrl}
                      alt="HETL Corporate Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-white/60">No Logo</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setMediaTarget('hetlLogoUrl')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] font-bold"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Change Gold Logo</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Corporate Copy & Legal Info */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4 text-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
            Company Description &amp; Legal Notice
          </h2>
          <div>
            <label className="font-bold block mb-1">Footer About Paragraph *</label>
            <textarea
              rows={3}
              required
              value={form.companyDescription}
              onChange={(e) => updateForm({ companyDescription: e.target.value })}
              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="font-bold block mb-1">Legal Entity Name *</label>
              <input
                type="text"
                required
                value={form.legalEntity}
                onChange={(e) => updateForm({ legalEntity: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Registration / Tag *</label>
              <input
                type="text"
                required
                value={form.registrationNo}
                onChange={(e) => updateForm({ registrationNo: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-bold block mb-1">Copyright Line *</label>
            <input
              type="text"
              required
              value={form.copyrightText}
              onChange={(e) => updateForm({ copyrightText: e.target.value })}
              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
            />
          </div>
        </section>

        {/* Payment Badges & Section Toggles */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
              Footer Payment &amp; Authenticity Labels
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={badgeInput}
                onChange={(e) => setBadgeInput(e.target.value)}
                placeholder="e.g. Cash on Delivery (COD)"
                className="flex-1 bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
              <button
                type="button"
                onClick={addBadge}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#1b5e20] text-white font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
            <div className="space-y-2">
              {form.paymentBadges.map((badge, idx) => (
                <div
                  key={`${badge}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <span className="font-semibold text-[#171c18]">{badge}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateForm({
                        paymentBadges: form.paymentBadges.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-[#ba1a1a] hover:opacity-75"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18] pb-2 border-b border-[#e6ebe6]">
              Footer Section Visibility
            </h2>
            <div className="space-y-3">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] cursor-pointer">
                <div>
                  <div className="font-bold text-[#171c18]">Show Company &amp; Corporate Card</div>
                  <div className="text-[11px] text-[#4a554a]">
                    Displays HANGUK ECO TRADE LANKA (PVT) LIMITED registration details
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.showCompanySection}
                  onChange={(e) => updateForm({ showCompanySection: e.target.checked })}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] cursor-pointer">
                <div>
                  <div className="font-bold text-[#171c18]">Show Social Media Icons Row</div>
                  <div className="text-[11px] text-[#4a554a]">
                    Renders active social links from Social Media Manager
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.showSocialSection}
                  onChange={(e) => updateForm({ showSocialSection: e.target.checked })}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] cursor-pointer">
                <div>
                  <div className="font-bold text-[#171c18]">Show Newsletter Prompt</div>
                  <div className="text-[11px] text-[#4a554a]">
                    Includes footer signup invitation for Korean restock alerts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.showNewsletterPrompt}
                  onChange={(e) => updateForm({ showNewsletterPrompt: e.target.checked })}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
              </label>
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
          if (mediaTarget === 'footerLogoUrl') updateForm({ footerLogoUrl: url });
          if (mediaTarget === 'hetlLogoUrl') updateForm({ hetlLogoUrl: url });
        }}
      />
    </AdminShell>
  );
}

export default function AdminFooterPage() {
  return (
    <AdminGuard>
      <FooterManagementContent />
    </AdminGuard>
  );
}
