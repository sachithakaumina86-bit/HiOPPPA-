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
  Star,
  Trash2,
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
  const [newPrimary, setNewPrimary] = useState(false);

  const form = useMemo(
    () => localDraft ?? contactSettings,
    [contactSettings, localDraft]
  );
  const contactNumbers = useMemo(
    () => getResolvedContactNumbers(form),
    [form]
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
      setError(err instanceof Error ? err.message : 'Unable to save contact settings.');
    } finally {
      setSaving(false);
    }
  };

  const applyNumbersUpdate = (
    nextNumbers: ContactNumberEntry[],
    makePrimaryId?: string
  ): ContactSettings => {
    const finalized =
      makePrimaryId
        ? nextNumbers.map((entry) => ({
            ...entry,
            isPrimary: entry.id === makePrimaryId,
          }))
        : nextNumbers.some((n) => n.isPrimary)
        ? nextNumbers
        : nextNumbers.map((entry, idx) => ({ ...entry, isPrimary: idx === 0 }));

    const primaryEntry = finalized.find((n) => n.isPrimary) || finalized[0];
    const whatsappEntry =
      finalized.find((n) => n.isPrimary && (n.type === 'whatsapp' || n.type === 'both')) ||
      finalized.find((n) => n.type === 'whatsapp' || n.type === 'both') ||
      primaryEntry;

    return {
      ...form,
      contactNumbers: finalized,
      primaryPhone: primaryEntry?.number || form.primaryPhone || form.whatsappDisplay,
      whatsappDisplay: whatsappEntry?.number || form.whatsappDisplay,
      whatsappNumber:
        normalizePhoneDigits(whatsappEntry?.number || '') || form.whatsappNumber,
      secondaryPhone: finalized.find((n) => n.id !== primaryEntry?.id)?.number || '',
    };
  };

  const handleAddNumber = async () => {
    const cleanedNum = newNumber.trim();
    if (cleanedNum.length < 5) {
      setError('Please enter a valid phone or WhatsApp number (at least 5 characters).');
      return;
    }
    const id = `${toSafeId(newLabel || 'contact-line', 'contact')}_${Date.now().toString(36).slice(-4)}`;
    const entry: ContactNumberEntry = {
      id,
      label: newLabel.trim() || 'Additional Hotline',
      number: cleanedNum,
      type: newType,
      isPrimary: newPrimary || contactNumbers.length === 0,
    };
    const base = newPrimary
      ? contactNumbers.map((item) => ({ ...item, isPrimary: false }))
      : [...contactNumbers];
    const nextDraft = applyNumbersUpdate([...base, entry], newPrimary ? id : undefined);
    setNewLabel('');
    setNewNumber('');
    setNewType('both');
    setNewPrimary(false);
    await persistContact(
      nextDraft,
      `Added & synced "${entry.label}" (${entry.number}) live across the website.`
    );
  };

  const handleUpdateNumber = (
    id: string,
    patch: Partial<ContactNumberEntry>
  ) => {
    const nextNumbers = contactNumbers.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    updateForm(applyNumbersUpdate(nextNumbers));
  };

  const handleSetPrimary = async (id: string) => {
    const nextDraft = applyNumbersUpdate(contactNumbers, id);
    await persistContact(
      nextDraft,
      'Updated primary owner hotline and WhatsApp routing live.'
    );
  };

  const handleDeleteNumber = async (id: string) => {
    if (contactNumbers.length <= 1) {
      setError('At least one official contact number must remain active for the storefront.');
      return;
    }
    const remaining = contactNumbers.filter((item) => item.id !== id);
    const nextDraft = applyNumbersUpdate(remaining);
    await persistContact(nextDraft, 'Removed contact number and updated storefront live.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedNumbers = contactNumbers
      .map((item) => ({
        ...item,
        label: item.label.trim() || 'Hotline',
        number: item.number.trim(),
      }))
      .filter((item) => item.number.length >= 5);

    if (cleanedNumbers.length === 0) {
      setError('Please provide at least one active phone or WhatsApp contact number.');
      return;
    }

    const synced = applyNumbersUpdate(cleanedNumbers);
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
      'Contact numbers, Matara Headquarters details, and bank accounts synced live.'
    );
  };

  return (
    <AdminShell
      title="Contact Management"
      subtitle="Manage owner phone & WhatsApp hotlines, real-time contact displays, Matara Headquarters details, and bank transfer accounts."
      actions={
        <div className="flex items-center justify-between w-full gap-3">
          <span className="text-xs text-[#4a554a]">
            Active WhatsApp Checkout: {form.whatsappDisplay} ({form.whatsappNumber})
            {dirty ? ' (Unsaved edits)' : ''}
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

        {/* Owner & Storefront Contact Numbers Manager */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#1b5e20]" />
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                  Owner &amp; Storefront Contact Numbers
                </h2>
                <p className="text-[11px] text-[#4a554a]">
                  Displayed in real time on Homepage Matara Headquarters, Contacts page, Footer, Top Bar, and Order Tracking.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded bg-[#e8f5e9] text-[#1b5e20] w-fit">
              {contactNumbers.length} Active Line{contactNumbers.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-3">
            {contactNumbers.map((entry) => (
              <div
                key={entry.id}
                className={`p-4 rounded-xl border grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs ${
                  entry.isPrimary
                    ? 'bg-[#f0f5ee] border-[#a5d6a7]'
                    : 'bg-[#f5f7f5] border-[#e6ebe6]'
                }`}
              >
                <div className="md:col-span-4">
                  <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                    Department / Label
                  </label>
                  <input
                    type="text"
                    value={entry.label}
                    onChange={(e) => handleUpdateNumber(entry.id, { label: e.target.value })}
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-semibold"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={entry.number}
                    onChange={(e) => handleUpdateNumber(entry.id, { number: e.target.value })}
                    className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                    Channel Type
                  </label>
                  <select
                    value={entry.type}
                    onChange={(e) =>
                      handleUpdateNumber(entry.id, {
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
                <div className="md:col-span-3 flex items-center justify-end gap-2 pt-4 md:pt-0">
                  {entry.isPrimary ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] text-white text-[10px] font-extrabold uppercase tracking-wider">
                      <Star className="w-3 h-3 fill-current" />
                      <span>Primary</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSetPrimary(entry.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-[#171c18] text-[10px] font-bold uppercase tracking-wider"
                    >
                      <Star className="w-3 h-3 text-[#388e3c]" />
                      <span>Set Primary</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving || contactNumbers.length <= 1}
                    onClick={() => void handleDeleteNumber(entry.id)}
                    title="Remove number"
                    className="p-2 rounded-lg bg-white border border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Add New Contact Number */}
          <div className="p-4 rounded-xl bg-[#fafcfb] border border-dashed border-[#a5d6a7] space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Add Owner / Support Contact Number
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
              <div className="md:col-span-4">
                <label className="font-bold block mb-1">Label</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Owner Mobile / Dispatch Desk"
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
              <div className="md:col-span-2">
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
              <div className="md:col-span-3 flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#171c18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPrimary}
                    onChange={(e) => setNewPrimary(e.target.checked)}
                    className="w-4 h-4 accent-[#1b5e20]"
                  />
                  <span>Primary</span>
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddNumber()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add &amp; Sync</span>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#e6ebe6] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold block mb-1">Active WhatsApp Routing (E.164)</label>
              <input
                type="text"
                value={form.whatsappNumber}
                onChange={(e) => updateForm({ whatsappNumber: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Formatted WhatsApp Display</label>
              <input
                type="text"
                value={form.whatsappDisplay}
                onChange={(e) => updateForm({ whatsappDisplay: e.target.value })}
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
                  All edits immediately sync to Matara Headquarters cards, Footer, Header, and Contact page.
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
