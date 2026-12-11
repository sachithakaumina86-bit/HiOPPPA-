'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { RichTextEditor } from '@/components/admin/RichTextEditor';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deletePolicy,
  savePolicy,
  subscribeAdminCollection,
  toSafeId,
  toSlug,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { CmsStatus, WebsitePolicy } from '@/lib/types';

function emptyPolicy(order: number): WebsitePolicy {
  const id = `policy-${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    title: '',
    summary: '',
    content: '',
    displayOrder: order,
    status: 'draft',
  };
}

function PoliciesContent() {
  const { user } = useAdminAuth();
  const [policies, setPolicies] = useState<WebsitePolicy[]>([]);
  const [editing, setEditing] = useState<WebsitePolicy | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminCollection<WebsitePolicy>('websitePolicies', setPolicies);
    return () => unsub();
  }, []);

  const sorted = useMemo(
    () => [...policies].sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99)),
    [policies]
  );

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const openEditor = (policy?: WebsitePolicy) => {
    setError(null);
    if (policy) {
      setIsNew(false);
      setEditing({ ...policy });
    } else {
      setIsNew(true);
      setEditing(emptyPolicy(sorted.length + 1));
    }
  };

  const handleSave = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor || !editing.title.trim()) {
      setError('Please enter a policy or page title.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const slug = toSlug(editing.slug || editing.title);
      const id = isNew ? toSafeId(slug, 'policy') : editing.id || toSafeId(slug, 'policy');
      const payload: WebsitePolicy = {
        ...editing,
        id,
        slug: slug || id,
        title: editing.title.trim(),
        summary: editing.summary?.trim() || '',
        content: editing.content.trim(),
        displayOrder: Number(editing.displayOrder) || 1,
        status: statusOverride || editing.status || 'draft',
      };
      await savePolicy(payload, {
        ...actor,
        action: isNew ? 'create' : 'update',
        summary: `Saved policy "${payload.title}" (${payload.status})`,
      });
      setNotice(`Saved policy "${payload.title}".`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save policy.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (policy: WebsitePolicy) => {
    if (!actor) return;
    setError(null);
    try {
      await deletePolicy(policy.id, {
        ...actor,
        summary: `Deleted policy "${policy.title}"`,
      });
      setNotice(`Deleted policy "${policy.title}".`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to delete policy.'));
    }
  };

  return (
    <AdminShell
      title="Policies & Storefront Pages"
      subtitle="Edit About HI OPPA, Shipping Policy, Returns & Refunds, Privacy Policy, Terms, and Authenticity copy."
      actions={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-[#4a554a]">
            {sorted.length} policy sections configured in Firestore
          </span>
          <button
            type="button"
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>Add Policy / Page</span>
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
          {sorted.map((policy) => (
            <div
              key={policy.id}
              className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                        Order #{policy.displayOrder} &bull; #{policy.slug}
                      </span>
                      <h3 className="text-sm font-extrabold text-[#171c18]">{policy.title}</h3>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      policy.status === 'published'
                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                        : policy.status === 'draft'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-[#f5f7f5] text-[#717a6d]'
                    }`}
                  >
                    {policy.status}
                  </span>
                </div>
                {policy.summary && (
                  <p className="text-xs font-semibold text-[#4a554a]">{policy.summary}</p>
                )}
                <p className="text-xs text-[#717a6d] line-clamp-3 leading-relaxed">
                  {policy.content}
                </p>
              </div>

              <div className="pt-3 border-t border-[#e6ebe6] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEditor(policy)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20] text-xs font-bold"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Content</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(policy)}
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
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#171c18]">
                {isNew ? 'Add New Policy / Page' : `Edit: ${editing.title}`}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {error && (
                <div className="p-3 rounded-lg bg-[#ffdad6]/60 text-[#ba1a1a] font-semibold">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="font-bold block mb-1">Title *</label>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) => {
                      const title = e.target.value;
                      setEditing({
                        ...editing,
                        title,
                        slug: isNew ? toSlug(title) : editing.slug,
                      });
                    }}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="font-bold block mb-1">Slug / Anchor *</label>
                  <input
                    type="text"
                    value={editing.slug}
                    onChange={(e) => setEditing({ ...editing, slug: toSlug(e.target.value) })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Order</label>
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
                <label className="font-bold block mb-1">Short Summary</label>
                <input
                  type="text"
                  value={editing.summary || ''}
                  onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
                  placeholder="One-line highlight displayed under the heading"
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="font-bold block mb-1.5">Formatted Content</label>
                <RichTextEditor
                  value={editing.content}
                  onChange={(val) => setEditing({ ...editing, content: val })}
                  rows={10}
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('draft')}
                className="px-4 py-2 rounded-lg border border-[#1b5e20] bg-white text-[#1b5e20] text-xs font-bold uppercase"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('published')}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Publish Policy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminPoliciesPage() {
  return (
    <AdminGuard>
      <PoliciesContent />
    </AdminGuard>
  );
}
