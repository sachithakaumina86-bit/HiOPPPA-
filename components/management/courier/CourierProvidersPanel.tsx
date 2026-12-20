'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  Plus,
  Power,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { validateSafeHttpUrl } from '@/lib/courier-engine';
import { saveCourierProviderApi, toggleCourierProviderApi } from '@/lib/courier-service';
import { toSafeUserMessage } from '@/lib/security';
import { CourierProvider } from '@/lib/types';

export function CourierProvidersPanel({
  providers,
  canCreate,
  canEdit,
  onSaved,
  onNotice,
  onError,
}: {
  providers: CourierProvider[];
  canCreate: boolean;
  canEdit: boolean;
  onSaved: (provider: CourierProvider) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CourierProvider | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [trackingUrlTemplate, setTrackingUrlTemplate] = useState('');
  const [trackingUrlVerified, setTrackingUrlVerified] = useState(false);
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCode('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setWebsiteUrl('');
    setTrackingUrlTemplate('');
    setTrackingUrlVerified(false);
    setNotes('');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (p: CourierProvider) => {
    setEditing(p);
    setName(p.name);
    setCode(p.code);
    setContactPerson(p.contactPerson || '');
    setPhone(p.phone || '');
    setEmail(p.email || '');
    setWebsiteUrl(p.websiteUrl || '');
    setTrackingUrlTemplate(p.trackingUrlTemplate || '');
    setTrackingUrlVerified(Boolean(p.trackingUrlVerified));
    setNotes(p.notes || '');
    setActive(Boolean(p.active));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    onError('');
    try {
      const res = await saveCourierProviderApi({
        providerId: editing?.id,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        contactPerson: contactPerson.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        websiteUrl: websiteUrl.trim() || undefined,
        trackingUrlTemplate: trackingUrlTemplate.trim() || undefined,
        trackingUrlVerified: Boolean(trackingUrlTemplate.trim() && trackingUrlVerified),
        notes: notes.trim() || undefined,
        active,
      });
      onSaved(res.provider);
      onNotice(
        editing
          ? `Updated courier provider ${res.provider.name}.`
          : `Added courier provider ${res.provider.name}.`
      );
      setModalOpen(false);
    } catch (err) {
      onError(toSafeUserMessage(err, 'Unable to save courier provider.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p: CourierProvider) => {
    if (!canEdit || togglingId) return;
    setTogglingId(p.id);
    onError('');
    try {
      const res = await toggleCourierProviderApi(p.id, !p.active);
      onSaved(res.provider);
      onNotice(
        `${res.provider.name} is now ${res.provider.active ? 'enabled for dispatch' : 'disabled'}.`
      );
    } catch (err) {
      onError(toSafeUserMessage(err, 'Unable to update courier provider status.'));
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#171c18]">Courier Service Providers</h3>
          <p className="text-xs text-[#4a554a]">
            Manage active Sri Lankan &amp; express courier partners and verified tracking URL templates.
            Tracking updates are entered manually unless a courier API integration is connected later.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Courier Provider</span>
          </button>
        )}
      </div>

      {providers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-10 text-center space-y-2">
          <Truck className="w-8 h-8 text-[#a5d6a7] mx-auto" />
          <p className="text-sm font-bold text-[#171c18]">No courier providers configured yet</p>
          <p className="text-xs text-[#4a554a]">
            Add your real courier partners (name, phone, and optional verified tracking link template) before creating dispatches.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {providers.map((p) => {
            const safeSite = p.websiteUrl && validateSafeHttpUrl(p.websiteUrl).ok ? p.websiteUrl : null;
            return (
              <div
                key={p.id}
                className={`bg-white rounded-2xl border p-4 space-y-3 transition-colors ${
                  p.active ? 'border-[#e6ebe6]' : 'border-[#dce2dc] bg-[#f9faf9] opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm text-[#171c18] truncate">{p.name}</span>
                      <span className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[10px] font-bold text-[#4a554a]">
                        {p.code}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          p.active
                            ? 'bg-[#e8f5e9] text-[#1b5e20]'
                            : 'bg-[#eceff1] text-[#455a64]'
                        }`}
                      >
                        {p.active ? 'Active' : 'Disabled'}
                      </span>
                      {p.trackingUrlVerified && p.trackingUrlTemplate ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#e3f2fd] text-[#0d47a1]">
                          <ShieldCheck className="w-3 h-3" />
                          Verified URL Template
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#717a6d]">Manual tracking link</span>
                      )}
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#4a554a] hover:text-[#1b5e20]"
                        title="Edit provider"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === p.id}
                        onClick={() => void handleToggle(p)}
                        className={`p-1.5 rounded-lg border text-xs transition-colors ${
                          p.active
                            ? 'border-[#ffe082] bg-[#fff8e1] text-[#8d6e00] hover:bg-[#ffecb3]'
                            : 'border-[#a5d6a7] bg-[#e8f5e9] text-[#1b5e20] hover:bg-[#c8e6c9]'
                        }`}
                        title={p.active ? 'Disable provider' : 'Enable provider'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="text-xs space-y-1 text-[#4a554a]">
                  {p.contactPerson && (
                    <div>
                      <span className="font-semibold text-[#171c18]">Contact:</span> {p.contactPerson}
                    </div>
                  )}
                  {p.phone && (
                    <div>
                      <span className="font-semibold text-[#171c18]">Phone:</span> {p.phone}
                    </div>
                  )}
                  {p.email && (
                    <div className="truncate">
                      <span className="font-semibold text-[#171c18]">Email:</span> {p.email}
                    </div>
                  )}
                  {p.trackingUrlTemplate && (
                    <div className="pt-1">
                      <div className="text-[10px] font-bold uppercase text-[#717a6d]">
                        Tracking URL Template
                      </div>
                      <div className="font-mono text-[10px] break-all bg-[#f5f7f5] border border-[#e6ebe6] rounded p-1.5 mt-0.5">
                        {p.trackingUrlTemplate}
                      </div>
                    </div>
                  )}
                  {p.notes && <p className="text-[11px] text-[#717a6d] pt-1">{p.notes}</p>}
                </div>

                {safeSite && (
                  <div className="pt-2 border-t border-[#e6ebe6]">
                    <a
                      href={safeSite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1b5e20] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open Courier Website</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setModalOpen(false)} />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editing ? 'Edit Courier Provider' : 'Add Courier Provider'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Provider Name *</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Prompt Express"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Short Code *</label>
                <input
                  required
                  minLength={2}
                  maxLength={30}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. PROMPT_EXP"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono uppercase"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Contact Person</label>
                <input
                  maxLength={100}
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone Number</label>
                <input
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+94 ..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Contact Email</label>
                <input
                  type="email"
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Website URL (http/https)</label>
                <input
                  type="url"
                  maxLength={300}
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">
                  Tracking URL Template (optional)
                </label>
                <input
                  maxLength={400}
                  value={trackingUrlTemplate}
                  onChange={(e) => {
                    setTrackingUrlTemplate(e.target.value);
                    if (!e.target.value.trim()) setTrackingUrlVerified(false);
                  }}
                  placeholder="https://courier.example/track?id={trackingNumber}"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[11px]"
                />
                <p className="text-[10px] text-[#717a6d] mt-1">
                  Include <span className="font-mono font-bold">{'{trackingNumber}'}</span> where the tracking ID should be substituted.
                </p>
              </div>
            </div>

            {trackingUrlTemplate.trim() && (
              <label className="flex items-start gap-2 p-3 rounded-lg bg-[#e8f5e9]/60 border border-[#a5d6a7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={trackingUrlVerified}
                  onChange={(e) => setTrackingUrlVerified(e.target.checked)}
                  className="mt-0.5 accent-[#1b5e20]"
                />
                <span className="text-[11px] text-[#171c18]">
                  <strong>Mark tracking URL template as verified.</strong> Only enable this after confirming this URL works on the courier&apos;s official website.
                </span>
              </label>
            )}

            <div>
              <label className="font-bold block mb-1">Notes</label>
              <textarea
                rows={2}
                maxLength={600}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cutoff times, branch info, COD settlement note..."
                className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-[#1b5e20]"
              />
              <span className="font-semibold text-[#171c18]">Active (selectable for new dispatches)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e6ebe6]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold uppercase tracking-wider disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Provider'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
