'use client';

import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Landmark,
  Mail,
  MessageCircle,
  Save,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveContactSettings } from '@/lib/cms-service';
import { ContactSettings } from '@/lib/types';

function ContactBanksContent() {
  const { user } = useAdminAuth();
  const { contactSettings } = useCms();
  const [localDraft, setLocalDraft] = useState<ContactSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = localDraft ?? contactSettings;
  const dirty = localDraft !== null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateForm = (patch: Partial<ContactSettings>) => {
    setLocalDraft((prev) => ({ ...(prev ?? contactSettings), ...patch }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const payload: ContactSettings = {
        ...form,
        id: 'main',
        whatsappNumber: form.whatsappNumber.trim(),
        whatsappDisplay: form.whatsappDisplay.trim(),
        secondaryPhone: form.secondaryPhone?.trim() || '',
        email: form.email.trim(),
        supportEmail: form.supportEmail.trim(),
        privacyEmail: form.privacyEmail.trim() || form.email.trim(),
        officeAddress: form.officeAddress.trim(),
        city: form.city.trim(),
        province: form.province.trim(),
        country: form.country.trim(),
        businessHours: form.businessHours.trim(),
        whatsappButtonLabel: form.whatsappButtonLabel.trim() || 'Send Order via WhatsApp',
        contactButtonLabel: form.contactButtonLabel.trim() || 'Send Inquiry',
      };
      await saveContactSettings(payload, actor);
      setLocalDraft(null);
      setNotice('Contact details, WhatsApp checkout number, and bank accounts updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save contact settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Contact & Bank Accounts"
      subtitle="Manage official WhatsApp order routing, email contacts, Sri Lankan office details, and HNB / BOC transfer accounts."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            Active WhatsApp Checkout: {form.whatsappNumber}
            {dirty ? ' (Unsaved changes)' : ''}
          </span>
          <button
            type="submit"
            form="contact-settings-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Contact & Banks'}</span>
          </button>
        </div>
      }
    >
      <form id="contact-settings-form" onSubmit={handleSubmit} className="space-y-6">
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

        {/* WhatsApp & Direct Messaging */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
            <MessageCircle className="w-4 h-4 text-[#1b5e20]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              WhatsApp Order &amp; Concierge Routing
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="font-bold block mb-1">Official WhatsApp Number (E.164) *</label>
              <input
                type="text"
                required
                value={form.whatsappNumber}
                onChange={(e) => updateForm({ whatsappNumber: e.target.value })}
                placeholder="+94770847071"
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Formatted Display Number *</label>
              <input
                type="text"
                required
                value={form.whatsappDisplay}
                onChange={(e) => updateForm({ whatsappDisplay: e.target.value })}
                placeholder="+94 77 084 7071"
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Secondary Phone</label>
              <input
                type="text"
                value={form.secondaryPhone || ''}
                onChange={(e) => updateForm({ secondaryPhone: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Checkout WhatsApp Button Label</label>
              <input
                type="text"
                value={form.whatsappButtonLabel}
                onChange={(e) => updateForm({ whatsappButtonLabel: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
          </div>
        </section>

        {/* Emails & Business Office */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
              <Mail className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Official Email Addresses
              </h2>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Primary Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => updateForm({ email: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Customer Support Email *</label>
                <input
                  type="email"
                  required
                  value={form.supportEmail}
                  onChange={(e) => updateForm({ supportEmail: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Privacy &amp; Legal Email</label>
                <input
                  type="email"
                  value={form.privacyEmail}
                  onChange={(e) => updateForm({ privacyEmail: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Contact Form CTA Label</label>
                <input
                  type="text"
                  value={form.contactButtonLabel}
                  onChange={(e) => updateForm({ contactButtonLabel: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
              <Building2 className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Office Address &amp; Hours
              </h2>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Fulfillment / Office Address *</label>
                <input
                  type="text"
                  required
                  value={form.officeAddress}
                  onChange={(e) => updateForm({ officeAddress: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold block mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => updateForm({ city: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Province *</label>
                  <input
                    type="text"
                    required
                    value={form.province}
                    onChange={(e) => updateForm({ province: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Country *</label>
                  <input
                    type="text"
                    required
                    value={form.country}
                    onChange={(e) => updateForm({ country: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Business Hours *</label>
                <input
                  type="text"
                  required
                  value={form.businessHours}
                  onChange={(e) => updateForm({ businessHours: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Bank Accounts */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
            <Landmark className="w-4 h-4 text-[#1b5e20]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Bank Transfer Accounts Displayed at Checkout
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Primary Corporate Account (HNB)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={form.primaryBank.bankName}
                    onChange={(e) =>
                      updateForm({
                        primaryBank: { ...form.primaryBank, bankName: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Account Type</label>
                  <input
                    type="text"
                    value={form.primaryBank.accountType || ''}
                    onChange={(e) =>
                      updateForm({
                        primaryBank: { ...form.primaryBank, accountType: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Account Name</label>
                  <input
                    type="text"
                    value={form.primaryBank.accountName}
                    onChange={(e) =>
                      updateForm({
                        primaryBank: { ...form.primaryBank, accountName: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Account Number</label>
                  <input
                    type="text"
                    value={form.primaryBank.accountNumber}
                    onChange={(e) =>
                      updateForm({
                        primaryBank: { ...form.primaryBank, accountNumber: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Branch</label>
                  <input
                    type="text"
                    value={form.primaryBank.branch}
                    onChange={(e) =>
                      updateForm({
                        primaryBank: { ...form.primaryBank, branch: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Secondary Account (BOC)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={form.secondaryBank.bankName}
                    onChange={(e) =>
                      updateForm({
                        secondaryBank: { ...form.secondaryBank, bankName: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Branch</label>
                  <input
                    type="text"
                    value={form.secondaryBank.branch}
                    onChange={(e) =>
                      updateForm({
                        secondaryBank: { ...form.secondaryBank, branch: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Account Holder</label>
                  <input
                    type="text"
                    value={form.secondaryBank.accountHolder}
                    onChange={(e) =>
                      updateForm({
                        secondaryBank: { ...form.secondaryBank, accountHolder: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Account Number</label>
                  <input
                    type="text"
                    value={form.secondaryBank.accountNumber}
                    onChange={(e) =>
                      updateForm({
                        secondaryBank: { ...form.secondaryBank, accountNumber: e.target.value },
                      })
                    }
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs">
            <label className="font-bold block mb-1">Bank Transfer Instructions</label>
            <textarea
              rows={2}
              value={form.bankInstructions}
              onChange={(e) => updateForm({ bankInstructions: e.target.value })}
              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
            />
          </div>
        </section>
      </form>
    </AdminShell>
  );
}

export default function AdminContactPage() {
  return (
    <AdminGuard>
      <ContactBanksContent />
    </AdminGuard>
  );
}
