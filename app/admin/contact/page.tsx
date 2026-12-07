'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Landmark,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  getResolvedContactNumbers,
  normalizeContactSettings,
  normalizePhoneDigits,
  saveContactSettings,
  toSafeId,
} from '@/lib/cms-service';
import { isValidPhone, sanitizePhone, toSafeUserMessage } from '@/lib/security';
import { ContactNumberEntry, ContactSettings } from '@/lib/types';

function ContactBanksContent() {
  const { user } = useAdminAuth();
  const { contactSettings } = useCms();
  const [localDraft, setLocalDraft] = useState<ContactSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newType, setNewType] = useState<ContactNumberEntry['type']>('both');

  const form = useMemo(
    () => localDraft ?? contactSettings,
    [contactSettings, localDraft]
  );
  const contactNumbers = useMemo(
    () => getResolvedContactNumbers(form),
    [form]
  );

  const companyHotlineEntry =
    contactNumbers.find((entry) => entry.id === 'company-hotline') || contactNumbers[0];
  const koreanOwnerEntry =
    contactNumbers.find((entry) => entry.id === 'korean-owner') || contactNumbers[1];
  const whatsappEntry =
    contactNumbers.find((entry) => entry.id === 'whatsapp-line') || contactNumbers[2];
  const extraNumbers = contactNumbers.filter(
    (entry) =>
      entry.id !== 'company-hotline' &&
      entry.id !== 'korean-owner' &&
      entry.id !== 'whatsapp-line'
  );

  const dirty = localDraft !== null;
  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateForm = (patch: Partial<ContactSettings>) => {
    setLocalDraft((prev) => ({ ...(prev ?? contactSettings), ...patch }));
  };

  const persistContact = async (nextDraft: ContactSettings, successMessage: string) => {
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const normalized = normalizeContactSettings(nextDraft);
      await saveContactSettings(normalized, actor);
      setLocalDraft(null);
      setNotice(successMessage);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save contact settings.'));
    } finally {
      setSaving(false);
    }
  };

  const buildSyncedDraft = (
    nextNumbers: ContactNumberEntry[],
    overrides?: Partial<ContactSettings>
  ): ContactSettings => {
    const hotline =
      nextNumbers.find((n) => n.id === 'company-hotline')?.number ||
      form.companyHotline ||
      '+94 77 084 7071';
    const koreanOwner =
      nextNumbers.find((n) => n.id === 'korean-owner')?.number ||
      form.koreanOwnerPhone ||
      '+94 77 084 7071';
    const whatsappDisp =
      nextNumbers.find((n) => n.id === 'whatsapp-line')?.number ||
      form.whatsappDisplay ||
      '+94 77 084 7071';

    const merged: ContactSettings = {
      ...form,
      ...overrides,
      companyHotline: overrides?.companyHotline ?? hotline,
      koreanOwnerPhone: overrides?.koreanOwnerPhone ?? koreanOwner,
      primaryPhone: overrides?.companyHotline ?? hotline,
      secondaryPhone: overrides?.koreanOwnerPhone ?? koreanOwner,
      whatsappDisplay: overrides?.whatsappDisplay ?? whatsappDisp,
      whatsappNumber:
        overrides?.whatsappNumber ??
        (normalizePhoneDigits(overrides?.whatsappDisplay ?? whatsappDisp) ||
          form.whatsappNumber ||
          '94770847071'),
      contactNumbers: nextNumbers,
    };
    return merged;
  };

  const handleCoreNumberChange = (
    roleId: 'company-hotline' | 'korean-owner' | 'whatsapp-line',
    patch: { number?: string; type?: ContactNumberEntry['type'] }
  ) => {
    const nextNumbers = contactNumbers.map((entry) =>
      entry.id === roleId ? { ...entry, ...patch } : entry
    );
    const overrides: Partial<ContactSettings> = {};
    if (patch.number !== undefined) {
      if (roleId === 'company-hotline') {
        overrides.companyHotline = patch.number;
        overrides.primaryPhone = patch.number;
      } else if (roleId === 'korean-owner') {
        overrides.koreanOwnerPhone = patch.number;
        overrides.secondaryPhone = patch.number;
      } else if (roleId === 'whatsapp-line') {
        overrides.whatsappDisplay = patch.number;
        const digits = normalizePhoneDigits(patch.number);
        if (digits) overrides.whatsappNumber = digits;
      }
    }
    updateForm(buildSyncedDraft(nextNumbers, overrides));
  };

  const handleAddExtraNumber = async () => {
    const cleanedNum = sanitizePhone(newNumber);
    if (!isValidPhone(cleanedNum)) {
      setError('Please enter a valid phone or WhatsApp number (7 to 15 digits).');
      return;
    }
    const id = `${toSafeId(newLabel || 'contact-line', 'contact')}_${Date.now().toString(36).slice(-4)}`;
    const entry: ContactNumberEntry = {
      id,
      label: newLabel.trim().replace(/[<>]/g, '') || 'Additional Hotline',
      number: cleanedNum,
      type: newType,
      isPrimary: false,
    };
    const nextDraft = buildSyncedDraft([...contactNumbers, entry]);
    setNewLabel('');
    setNewNumber('');
    setNewType('both');
    await persistContact(
      nextDraft,
      `Added & synced "${entry.label}" (${entry.number}) live across the website.`
    );
  };

  const handleUpdateExtraNumber = (
    id: string,
    patch: Partial<ContactNumberEntry>
  ) => {
    const nextNumbers = contactNumbers.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    updateForm(buildSyncedDraft(nextNumbers));
  };

  const handleDeleteExtraNumber = async (id: string) => {
    const remaining = contactNumbers.filter((item) => item.id !== id);
    const nextDraft = buildSyncedDraft(remaining);
    await persistContact(nextDraft, 'Removed extra contact number and updated storefront live.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hotlineNum = (companyHotlineEntry?.number || '').trim();
    const ownerNum = (koreanOwnerEntry?.number || '').trim();
    const waNum = (whatsappEntry?.number || '').trim();

    if (hotlineNum.length < 5 || ownerNum.length < 5 || waNum.length < 5) {
      setError(
        'Please provide valid numbers (at least 5 characters) for Company Hotline, Korean Owner, and WhatsApp.'
      );
      return;
    }

    const cleanedNumbers = contactNumbers
      .map((item) => ({
        ...item,
        label: item.label.trim() || 'Contact Line',
        number: item.number.trim(),
      }))
      .filter((item) => item.number.length >= 5);

    const synced = buildSyncedDraft(cleanedNumbers, {
      companyHotline: hotlineNum,
      koreanOwnerPhone: ownerNum,
      whatsappDisplay: waNum,
      whatsappNumber:
        normalizePhoneDigits(form.whatsappNumber) ||
        normalizePhoneDigits(waNum) ||
        '94770847071',
    });

    await persistContact(
      {
        ...synced,
        id: 'main',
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
      },
      'Company Hotline, Korean Owner, WhatsApp, Matara Headquarters details, and bank accounts synced live.'
    );
  };

  return (
    <AdminShell
      title="Contact Management"
      subtitle="Manage separate phone numbers for Company Hotline, Korean Owner, and WhatsApp — reflected live across the entire website."
      actions={
        <div className="flex items-center justify-between w-full gap-3">
          <span className="text-xs text-[#4a554a]">
            WhatsApp Orders: {whatsappEntry?.number || form.whatsappDisplay} (
            {normalizePhoneDigits(whatsappEntry?.number || form.whatsappNumber)})
            {dirty ? ' • Unsaved edits' : ''}
          </span>
          <button
            type="submit"
            form="contact-settings-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60 shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save & Sync Live'}</span>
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

        {/* Three Dedicated Official Phone Numbers */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#1b5e20]" />
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Official Storefront Phone &amp; WhatsApp Numbers (3 Primary Lines)
                </h2>
                <p className="text-[11px] text-[#4a554a]">
                  Displayed everywhere contact details appear: Contacts page, Footer, Homepage Matara Headquarters, Header, About, and Order Tracking.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded bg-[#e8f5e9] text-[#1b5e20] w-fit">
              {contactNumbers.length} Active Line{contactNumbers.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Company Hotline */}
            <div className="p-4 rounded-xl bg-[#f0f5ee] border border-[#a5d6a7] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  <Phone className="w-3.5 h-3.5" />
                  <span>1. Company Hotline</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#1b5e20] text-white">
                  HQ Line
                </span>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  Phone Number *
                </label>
                <input
                  type="text"
                  required
                  value={companyHotlineEntry?.number || ''}
                  onChange={(e) =>
                    handleCoreNumberChange('company-hotline', { number: e.target.value })
                  }
                  placeholder="+94 77 084 7071"
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  Call / Channel Action
                </label>
                <select
                  value={companyHotlineEntry?.type || 'phone'}
                  onChange={(e) =>
                    handleCoreNumberChange('company-hotline', {
                      type: e.target.value as ContactNumberEntry['type'],
                    })
                  }
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-2 font-semibold"
                >
                  <option value="phone">Voice Call</option>
                  <option value="both">Voice Call &amp; WhatsApp</option>
                </select>
              </div>
            </div>

            {/* 2. Korean Owner */}
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[#171c18]">
                  <UserCheck className="w-3.5 h-3.5 text-[#1b5e20]" />
                  <span>2. Korean Owner</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#e6ebe6] text-[#1b5e20]">
                  Executive Line
                </span>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  Korean Owner Number *
                </label>
                <input
                  type="text"
                  required
                  value={koreanOwnerEntry?.number || ''}
                  onChange={(e) =>
                    handleCoreNumberChange('korean-owner', { number: e.target.value })
                  }
                  placeholder="+82 10 ... or +94 7X ..."
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  Call / Channel Action
                </label>
                <select
                  value={koreanOwnerEntry?.type || 'phone'}
                  onChange={(e) =>
                    handleCoreNumberChange('korean-owner', {
                      type: e.target.value as ContactNumberEntry['type'],
                    })
                  }
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-2 font-semibold"
                >
                  <option value="phone">Voice Call</option>
                  <option value="both">Voice Call &amp; WhatsApp</option>
                </select>
              </div>
            </div>

            {/* 3. WhatsApp */}
            <div className="p-4 rounded-xl bg-[#e8f5e9]/70 border border-[#81c784] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>3. WhatsApp</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4caf50] text-[#002204]">
                  Orders &amp; Chat
                </span>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  WhatsApp Display Number *
                </label>
                <input
                  type="text"
                  required
                  value={whatsappEntry?.number || ''}
                  onChange={(e) =>
                    handleCoreNumberChange('whatsapp-line', { number: e.target.value })
                  }
                  placeholder="+94 77 084 7071"
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                  WhatsApp Checkout Link Digits (E.164)
                </label>
                <input
                  type="text"
                  value={form.whatsappNumber}
                  onChange={(e) => updateForm({ whatsappNumber: e.target.value })}
                  className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-[#e6ebe6]">
            <div>
              <label className="font-bold block mb-1">Checkout WhatsApp Button Label</label>
              <input
                type="text"
                value={form.whatsappButtonLabel}
                onChange={(e) => updateForm({ whatsappButtonLabel: e.target.value })}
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

          {/* Optional Extra Contact Numbers */}
          <div className="pt-4 border-t border-[#e6ebe6] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
                Additional Department Numbers (Optional)
              </h3>
              <span className="text-[11px] text-[#4a554a]">
                {extraNumbers.length} extra line{extraNumbers.length === 1 ? '' : 's'}
              </span>
            </div>

            {extraNumbers.length > 0 && (
              <div className="space-y-2.5">
                {extraNumbers.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl border bg-[#f5f7f5] border-[#e6ebe6] grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs"
                  >
                    <div className="md:col-span-4">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Label
                      </label>
                      <input
                        type="text"
                        value={entry.label}
                        onChange={(e) =>
                          handleUpdateExtraNumber(entry.id, { label: e.target.value })
                        }
                        className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-semibold"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Number
                      </label>
                      <input
                        type="text"
                        value={entry.number}
                        onChange={(e) =>
                          handleUpdateExtraNumber(entry.id, { number: e.target.value })
                        }
                        className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-bold"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Channel
                      </label>
                      <select
                        value={entry.type}
                        onChange={(e) =>
                          handleUpdateExtraNumber(entry.id, {
                            type: e.target.value as ContactNumberEntry['type'],
                          })
                        }
                        className="w-full bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-2 font-semibold"
                      >
                        <option value="both">Call &amp; WhatsApp</option>
                        <option value="phone">Voice Call Only</option>
                        <option value="whatsapp">WhatsApp Only</option>
                      </select>
                    </div>
                    <div className="md:col-span-1 flex justify-end pt-4 md:pt-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDeleteExtraNumber(entry.id)}
                        title="Remove extra number"
                        className="p-2 rounded-lg bg-white border border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="p-4 rounded-xl bg-[#fafcfb] border border-dashed border-[#a5d6a7] space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Add Extra Contact Number
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
                <div className="md:col-span-4">
                  <label className="font-bold block mb-1">Label</label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g. Wholesale / Courier Desk"
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="font-bold block mb-1">Number</label>
                  <input
                    type="text"
                    value={newNumber}
                    onChange={(e) => setNewNumber(e.target.value)}
                    placeholder="+94 7X XXX XXXX"
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="font-bold block mb-1">Channel Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ContactNumberEntry['type'])}
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-2"
                  >
                    <option value="both">Call &amp; WhatsApp</option>
                    <option value="phone">Voice Call Only</option>
                    <option value="whatsapp">WhatsApp Only</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleAddExtraNumber()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Emails & Headquarters Address */}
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
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#e6ebe6]">
              <Building2 className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Headquarters Address &amp; Hours
              </h2>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Headquarters / Fulfillment Address *</label>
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
              <div className="p-3 rounded-lg bg-[#f0f5ee] text-[11px] text-[#1b5e20] flex items-center gap-2">
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>
                  All edits immediately sync to Matara Headquarters cards, Footer, Header, About, Track Order, and Contacts page.
                </span>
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
