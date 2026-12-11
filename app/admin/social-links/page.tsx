'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteSocialLink,
  saveSocialLink,
  subscribeAdminCollection,
  toSafeId,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { SocialLinkItem } from '@/lib/types';

function emptySocialLink(order: number): SocialLinkItem {
  return {
    id: `social-${Date.now().toString(36)}`,
    platform: 'instagram',
    label: 'Instagram',
    url: 'https://www.instagram.com/',
    enabled: true,
    order,
  };
}

function SocialLinksContent() {
  const { user } = useAdminAuth();
  const [links, setLinks] = useState<SocialLinkItem[]>([]);
  const [editing, setEditing] = useState<SocialLinkItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminCollection<SocialLinkItem>('socialLinks', setLinks);
    return () => unsub();
  }, []);

  const sorted = useMemo(
    () => [...links].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)),
    [links]
  );

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleToggleEnabled = async (item: SocialLinkItem) => {
    if (!actor) return;
    setError(null);
    try {
      await saveSocialLink(
        { ...item, enabled: !item.enabled },
        {
          ...actor,
          action: 'update',
          summary: `${item.enabled ? 'Disabled' : 'Enabled'} social link ${item.label}`,
        }
      );
      setNotice(`${item.label} ${item.enabled ? 'hidden from' : 'shown on'} storefront.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update social media channel.'));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !actor) return;
    const cleanUrl = editing.url.trim();
    if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
      setError('Please enter a full URL starting with https:// or http://.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const safeId = isNew
        ? toSafeId(editing.platform === 'other' ? editing.label : editing.platform, 'social')
        : editing.id;
      const payload: SocialLinkItem = {
        ...editing,
        id: safeId,
        label: editing.label.trim() || editing.platform,
        url: cleanUrl,
        order: Number(editing.order) || 1,
      };
      await saveSocialLink(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved social media link "${payload.label}"`,
      });
      setNotice(`Saved "${payload.label}" social media channel.`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save social media link.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SocialLinkItem) => {
    if (!actor) return;
    setError(null);
    try {
      await deleteSocialLink(item.id, {
        ...actor,
        summary: `Removed social link "${item.label}"`,
      });
      setNotice(`Deleted social link "${item.label}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete social media channel.'));
    }
  };

  return (
    <AdminShell
      title="Social Media Links"
      subtitle="Manage Facebook, Instagram, TikTok, and YouTube links displayed on your footer and contact page."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {sorted.filter((l) => l.enabled).length} of {sorted.length} channels active on
            storefront
          </span>
          <button
            type="button"
            onClick={() => {
              setIsNew(true);
              setError(null);
              setEditing(emptySocialLink(sorted.length + 1));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Add Social Channel</span>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sorted.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] flex items-center justify-center shrink-0">
                    <Share2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                        Order #{item.order} &bull; {item.platform}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#171c18]">{item.label}</h3>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#1b5e20] hover:underline inline-flex items-center gap-1 break-all"
                    >
                      <span className="truncate max-w-[260px]">{item.url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleEnabled(item)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                    item.enabled
                      ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                      : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#717a6d]'
                  }`}
                >
                  {item.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>{item.enabled ? 'Active' : 'Hidden'}</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsNew(false);
                    setError(null);
                    setEditing({ ...item });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] text-xs font-bold"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#ba1a1a] text-[#ba1a1a] text-xs font-bold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <form
            onSubmit={handleSave}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h2 className="text-sm font-extrabold text-[#171c18]">
                {isNew ? 'Add Social Channel' : `Edit ${editing.label}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-4 h-4 text-[#4a554a]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Platform *</label>
                <select
                  value={editing.platform}
                  onChange={(e) => {
                    const platform = e.target.value as SocialLinkItem['platform'];
                    const labelMap: Record<SocialLinkItem['platform'], string> = {
                      facebook: 'Facebook',
                      instagram: 'Instagram',
                      tiktok: 'TikTok',
                      youtube: 'YouTube',
                      other: editing.label || 'Website',
                    };
                    setEditing({
                      ...editing,
                      platform,
                      label: labelMap[platform],
                    });
                  }}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-semibold"
                >
                  <option value="facebook">Facebook</option>
                  <option value="instagram">Instagram</option>
                  <option value="tiktok">TikTok</option>
                  <option value="youtube">YouTube</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Display Order</label>
                <input
                  type="number"
                  value={editing.order}
                  onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="font-bold block mb-1">Label *</label>
              <input
                type="text"
                required
                value={editing.label}
                onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">Platform URL *</label>
              <input
                type="url"
                required
                value={editing.url}
                onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                placeholder="https://www.instagram.com/hioppa.lk/"
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
              />
            </div>

            <label className="inline-flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                checked={editing.enabled}
                onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                className="w-4 h-4 accent-[#1b5e20]"
              />
              <span className="font-semibold">Display on public website &amp; contact page</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Save Channel'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminSocialLinksPage() {
  return (
    <AdminGuard>
      <SocialLinksContent />
    </AdminGuard>
  );
}
