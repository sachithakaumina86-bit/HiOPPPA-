'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveNavigationConfig } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { FooterNavGroup, HeaderNavItem, NavDropdownItem, NavigationConfig } from '@/lib/types';

function createEmptyHeaderItem(order: number): HeaderNavItem {
  return {
    id: `nav-${Date.now().toString(36)}-${order}`,
    label: 'New Link',
    href: '/shop',
    order,
    visible: true,
    dropdownItems: [],
  };
}

function createEmptyFooterGroup(order: number): FooterNavGroup {
  return {
    id: `footer-group-${Date.now().toString(36)}-${order}`,
    title: 'New Column',
    order,
    visible: true,
    items: [{ id: `link-${Date.now().toString(36)}`, label: 'Shop All', href: '/shop' }],
  };
}

function NavigationContent() {
  const { user } = useAdminAuth();
  const { navigation } = useCms();
  const [localDraft, setLocalDraft] = useState<NavigationConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sortedBase = useMemo<NavigationConfig>(
    () => ({
      id: 'main',
      headerItems: [...(navigation.headerItems || [])].sort((a, b) => a.order - b.order),
      footerGroups: [...(navigation.footerGroups || [])].sort((a, b) => a.order - b.order),
    }),
    [navigation]
  );

  const draft = localDraft ?? sortedBase;
  const dirty = localDraft !== null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const updateHeaderItems = (next: HeaderNavItem[]) => {
    setLocalDraft((prev) => {
      const base = prev ?? sortedBase;
      return {
        ...base,
        headerItems: next.map((item, idx) => ({ ...item, order: idx + 1 })),
      };
    });
  };

  const moveHeaderItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.headerItems.length) return;
    const copy = [...draft.headerItems];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    updateHeaderItems(copy);
  };

  const updateHeaderSubitem = (
    headerIdx: number,
    subIdx: number,
    patch: Partial<NavDropdownItem>
  ) => {
    const copy = [...draft.headerItems];
    const currentSubs = [...(copy[headerIdx].dropdownItems || [])];
    currentSubs[subIdx] = { ...currentSubs[subIdx], ...patch };
    copy[headerIdx] = { ...copy[headerIdx], dropdownItems: currentSubs };
    updateHeaderItems(copy);
  };

  const addHeaderSubitem = (headerIdx: number) => {
    const copy = [...draft.headerItems];
    const currentSubs = [...(copy[headerIdx].dropdownItems || [])];
    currentSubs.push({
      id: `sub-${Date.now().toString(36)}`,
      label: 'Sub-link',
      href: '/shop',
    });
    copy[headerIdx] = { ...copy[headerIdx], dropdownItems: currentSubs };
    updateHeaderItems(copy);
  };

  const removeHeaderSubitem = (headerIdx: number, subIdx: number) => {
    const copy = [...draft.headerItems];
    const currentSubs = [...(copy[headerIdx].dropdownItems || [])];
    currentSubs.splice(subIdx, 1);
    copy[headerIdx] = { ...copy[headerIdx], dropdownItems: currentSubs };
    updateHeaderItems(copy);
  };

  const updateFooterGroups = (next: FooterNavGroup[]) => {
    setLocalDraft((prev) => {
      const base = prev ?? sortedBase;
      return {
        ...base,
        footerGroups: next.map((g, idx) => ({ ...g, order: idx + 1 })),
      };
    });
  };

  const moveFooterGroup = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.footerGroups.length) return;
    const copy = [...draft.footerGroups];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    updateFooterGroups(copy);
  };

  const handleSave = async () => {
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const sanitized: NavigationConfig = {
        id: 'main',
        headerItems: draft.headerItems.map((item, idx) => ({
          id: item.id || `nav-${idx + 1}`,
          label: item.label.trim() || `Link ${idx + 1}`,
          href: item.href.trim() || '/',
          order: idx + 1,
          visible: item.visible !== false,
          dropdownItems: (item.dropdownItems || [])
            .filter((s) => s.label.trim() && s.href.trim())
            .map((s, sIdx) => ({
              id: s.id || `sub-${idx + 1}-${sIdx + 1}`,
              label: s.label.trim(),
              href: s.href.trim(),
            })),
        })),
        footerGroups: draft.footerGroups.map((grp, idx) => ({
          id: grp.id || `group-${idx + 1}`,
          title: grp.title.trim() || `Column ${idx + 1}`,
          order: idx + 1,
          visible: grp.visible !== false,
          items: (grp.items || [])
            .filter((l) => l.label.trim() && l.href.trim())
            .map((l, lIdx) => ({
              id: l.id || `flink-${idx + 1}-${lIdx + 1}`,
              label: l.label.trim(),
              href: l.href.trim(),
            })),
        })),
      };
      await saveNavigationConfig(sanitized, actor);
      setLocalDraft(null);
      setNotice('Navigation menus saved and synced to the live storefront.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save navigation config.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Navigation Menus"
      subtitle="Control the top storefront menu bar, dropdown sub-links, and footer link groups."
      actions={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <span className="text-xs text-[#4a554a]">
            {draft.headerItems.length} header links &bull; {draft.footerGroups.length} footer columns
            {dirty ? ' (Unsaved changes)' : ''}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Navigation'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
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

        {/* Header Menu Editor */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Header Main Navigation Links
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                updateHeaderItems([
                  ...draft.headerItems,
                  createEmptyHeaderItem(draft.headerItems.length + 1),
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#e6ebe6] text-[#1b5e20] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Header Link</span>
            </button>
          </div>

          <div className="space-y-4">
            {draft.headerItems.map((item, idx) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-4">
                    <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                      Label
                    </label>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => {
                        const copy = [...draft.headerItems];
                        copy[idx] = { ...copy[idx], label: e.target.value };
                        updateHeaderItems(copy);
                      }}
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                      Target Path / URL
                    </label>
                    <input
                      type="text"
                      value={item.href}
                      onChange={(e) => {
                        const copy = [...draft.headerItems];
                        copy[idx] = { ...copy[idx], href: e.target.value };
                        updateHeaderItems(copy);
                      }}
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="md:col-span-3 flex items-center justify-end gap-1.5 pt-4 md:pt-0">
                    <button
                      type="button"
                      title={item.visible ? 'Hide link' : 'Show link'}
                      onClick={() => {
                        const copy = [...draft.headerItems];
                        copy[idx] = { ...copy[idx], visible: !copy[idx].visible };
                        updateHeaderItems(copy);
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${
                        item.visible
                          ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                          : 'bg-white border-[#e6ebe6] text-[#717a6d]'
                      }`}
                    >
                      {item.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                      <span>{item.visible ? 'Visible' : 'Hidden'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveHeaderItem(idx, -1)}
                      className="p-2 rounded-lg bg-white border border-[#e6ebe6] disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.headerItems.length - 1}
                      onClick={() => moveHeaderItem(idx, 1)}
                      className="p-2 rounded-lg bg-white border border-[#e6ebe6] disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHeaderItems(draft.headerItems.filter((_, i) => i !== idx))
                      }
                      className="p-2 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#ba1a1a] text-[#ba1a1a]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Dropdown Sub-items */}
                <div className="pl-3 border-l-2 border-[#a5d6a7] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                      Dropdown Sub-Links ({item.dropdownItems?.length || 0})
                    </span>
                    <button
                      type="button"
                      onClick={() => addHeaderSubitem(idx)}
                      className="text-[11px] font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Sub-Link</span>
                    </button>
                  </div>
                  {(item.dropdownItems || []).map((sub, sIdx) => (
                    <div key={sub.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={sub.label}
                        onChange={(e) => updateHeaderSubitem(idx, sIdx, { label: e.target.value })}
                        placeholder="Sub-link label"
                        className="sm:col-span-5 bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={sub.href}
                        onChange={(e) => updateHeaderSubitem(idx, sIdx, { href: e.target.value })}
                        placeholder="/category/k-beauty"
                        className="sm:col-span-6 bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => removeHeaderSubitem(idx, sIdx)}
                        className="sm:col-span-1 p-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#ba1a1a] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Footer Link Groups Editor */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Footer Navigation Link Groups
              </h2>
              <p className="text-xs text-[#4a554a]">
                Organize multi-column link lists displayed in the storefront footer.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateFooterGroups([
                  ...draft.footerGroups,
                  createEmptyFooterGroup(draft.footerGroups.length + 1),
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#e6ebe6] text-[#1b5e20] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Footer Column</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {draft.footerGroups.map((group, gIdx) => (
              <div
                key={group.id}
                className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={group.title}
                    onChange={(e) => {
                      const copy = [...draft.footerGroups];
                      copy[gIdx] = { ...copy[gIdx], title: e.target.value };
                      updateFooterGroups(copy);
                    }}
                    placeholder="Column heading"
                    className="flex-1 bg-white border border-[#e6ebe6] rounded-lg px-3 py-1.5 text-xs font-extrabold text-[#171c18]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const copy = [...draft.footerGroups];
                      copy[gIdx] = { ...copy[gIdx], visible: !copy[gIdx].visible };
                      updateFooterGroups(copy);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold ${
                      group.visible
                        ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                        : 'bg-white border-[#e6ebe6] text-[#717a6d]'
                    }`}
                  >
                    {group.visible ? 'Shown' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    disabled={gIdx === 0}
                    onClick={() => moveFooterGroup(gIdx, -1)}
                    className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={gIdx === draft.footerGroups.length - 1}
                    onClick={() => moveFooterGroup(gIdx, 1)}
                    className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateFooterGroups(draft.footerGroups.filter((_, i) => i !== gIdx))
                    }
                    className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#ba1a1a]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2">
                  {group.items.map((link, lIdx) => (
                    <div key={link.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={link.label}
                        onChange={(e) => {
                          const copy = [...draft.footerGroups];
                          const items = [...copy[gIdx].items];
                          items[lIdx] = { ...items[lIdx], label: e.target.value };
                          copy[gIdx] = { ...copy[gIdx], items };
                          updateFooterGroups(copy);
                        }}
                        placeholder="Label"
                        className="col-span-5 bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={link.href}
                        onChange={(e) => {
                          const copy = [...draft.footerGroups];
                          const items = [...copy[gIdx].items];
                          items[lIdx] = { ...items[lIdx], href: e.target.value };
                          copy[gIdx] = { ...copy[gIdx], items };
                          updateFooterGroups(copy);
                        }}
                        placeholder="/about#shipping"
                        className="col-span-6 bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...draft.footerGroups];
                          const items = copy[gIdx].items.filter((_, i) => i !== lIdx);
                          copy[gIdx] = { ...copy[gIdx], items };
                          updateFooterGroups(copy);
                        }}
                        className="col-span-1 p-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#ba1a1a] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const copy = [...draft.footerGroups];
                      copy[gIdx] = {
                        ...copy[gIdx],
                        items: [
                          ...copy[gIdx].items,
                          {
                            id: `flink-${Date.now().toString(36)}`,
                            label: 'New Page',
                            href: '/shop',
                          },
                        ],
                      };
                      updateFooterGroups(copy);
                    }}
                    className="text-[11px] font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Link</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

export default function AdminNavigationPage() {
  return (
    <AdminGuard>
      <NavigationContent />
    </AdminGuard>
  );
}
