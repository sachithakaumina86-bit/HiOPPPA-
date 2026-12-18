'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  Info,
  Link2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { resolveProductPackagingConfig } from '@/lib/packaging-phase2-validation';
import {
  removeProductPackagingAssignmentApi,
  saveProductPackagingAssignmentApi,
} from '@/lib/packaging-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  Product,
  ProductPackagingAssignmentMode,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';

type AssignmentFilter =
  | 'all'
  | 'unconfigured'
  | 'individual_rule'
  | 'profile'
  | 'warnings';

export function PackagingAssignmentsPanel({
  products,
  materials,
  rules,
  profiles,
  assignments,
  canCreate,
  canEdit,
  canDelete,
  onOpenPreview,
  onOpenRulesTab,
  onActionFeedback,
}: {
  products: Product[];
  materials: PackagingMaterialRecord[];
  rules: ProductPackagingRuleRecord[];
  profiles: PackagingProfileRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onOpenPreview: (productId: string) => void;
  onOpenRulesTab: () => void;
  onActionFeedback: (message: string, isError?: boolean) => void;
}) {
  const [filter, setFilter] = useState<AssignmentFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [draftMode, setDraftMode] = useState<ProductPackagingAssignmentMode>('profile');
  const [draftProfileId, setDraftProfileId] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmRemoveProduct, setConfirmRemoveProduct] = useState<Product | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  const materialsMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );
  const rulesMap = useMemo(() => new Map(rules.map((r) => [r.productId, r])), [rules]);
  const profilesMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const assignmentsMap = useMemo(
    () => new Map(assignments.map((a) => [a.productId, a])),
    [assignments]
  );

  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name)),
    [profiles]
  );

  const rows = useMemo(() => {
    return products.map((product) => {
      const resolved = resolveProductPackagingConfig({
        productId: product.id,
        assignmentsMap,
        rulesMap,
        profilesMap,
        materialsMap,
      });
      return { product, resolved };
    });
  }, [products, assignmentsMap, rulesMap, profilesMap, materialsMap]);

  const counts = useMemo(() => {
    let unconfigured = 0;
    let individualRule = 0;
    let profile = 0;
    let warnings = 0;
    for (const r of rows) {
      if (r.resolved.sourceType === 'none') unconfigured += 1;
      else if (r.resolved.sourceType === 'assigned_profile') profile += 1;
      else individualRule += 1;
      if (r.resolved.warnings.length > 0) warnings += 1;
    }
    return { unconfigured, individualRule, profile, warnings };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter(({ product, resolved }) => {
      if (filter === 'unconfigured' && resolved.sourceType !== 'none') return false;
      if (
        filter === 'individual_rule' &&
        resolved.sourceType !== 'assigned_individual_rule' &&
        resolved.sourceType !== 'fallback_individual_rule'
      ) {
        return false;
      }
      if (filter === 'profile' && resolved.sourceType !== 'assigned_profile') return false;
      if (filter === 'warnings' && resolved.warnings.length === 0) return false;

      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.brand.toLowerCase().includes(q) ||
        (resolved.profile?.name.toLowerCase().includes(q) ?? false) ||
        (resolved.profile?.code.toLowerCase().includes(q) ?? false)
      );
    });
  }, [rows, filter, searchQuery]);

  const openAssignmentModal = (product: Product) => {
    const existingAsg = assignmentsMap.get(product.id);
    const existingRule = rulesMap.get(product.id);
    setEditingProduct(product);
    setModalError(null);

    if (existingAsg?.assignmentMode === 'profile') {
      setDraftMode('profile');
      setDraftProfileId(existingAsg.profileId || activeProfiles[0]?.id || '');
    } else if (existingAsg?.assignmentMode === 'individual_rule' || existingRule) {
      setDraftMode('individual_rule');
      setDraftProfileId(activeProfiles[0]?.id || '');
    } else {
      setDraftMode(activeProfiles.length > 0 ? 'profile' : 'individual_rule');
      setDraftProfileId(activeProfiles[0]?.id || '');
    }
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || saving) return;
    setModalError(null);
    setSaving(true);
    try {
      await saveProductPackagingAssignmentApi({
        productId: editingProduct.id,
        assignmentMode: draftMode,
        profileId: draftMode === 'profile' ? draftProfileId : undefined,
      });
      setEditingProduct(null);
      onActionFeedback(
        draftMode === 'profile'
          ? `Assigned "${editingProduct.name}" to packaging profile.`
          : `Assigned "${editingProduct.name}" to its individual packaging rule.`
      );
    } catch (err) {
      setModalError(toSafeUserMessage(err, 'Unable to save product assignment.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveProduct || busyProductId) return;
    setBusyProductId(confirmRemoveProduct.id);
    try {
      await removeProductPackagingAssignmentApi(confirmRemoveProduct.id);
      onActionFeedback(
        `Removed explicit packaging assignment for "${confirmRemoveProduct.name}".`
      );
      setConfirmRemoveProduct(null);
    } catch (err) {
      onActionFeedback(toSafeUserMessage(err, 'Unable to remove assignment.'), true);
    } finally {
      setBusyProductId(null);
    }
  };

  const filterButtons: Array<{ id: AssignmentFilter; label: string; count: number }> = [
    { id: 'all', label: 'All Products', count: products.length },
    { id: 'unconfigured', label: 'Without Configuration', count: counts.unconfigured },
    { id: 'individual_rule', label: 'Individual Rule', count: counts.individualRule },
    { id: 'profile', label: 'Assigned Profile', count: counts.profile },
    { id: 'warnings', label: 'Warnings & Overrides', count: counts.warnings },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#d6e4d6] bg-[#f4f9f4] px-4 py-3 text-xs text-[#253325] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#1b5e20] shrink-0 mt-0.5" />
        <div>
          <strong className="text-[#1b5e20]">Explicit Single-Source Precedence Rule:</strong>{' '}
          Each product resolves its packaging from exactly one governing source &mdash; either its assigned{' '}
          <strong>Packaging Profile</strong> or its <strong>Individual Product Rule</strong>. Both sources are never silently merged or double-counted.
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111811]">Product &amp; Profile Assignments</h2>
            <p className="text-xs text-[#5c685c] mt-0.5">
              Review coverage across ERP products, switch between profiles and individual rules, or remove assignments safely.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenRulesTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#3f4b3f] hover:bg-[#f5f7f5]"
          >
            Manage Individual Rules
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#edf1ed] pb-3">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#1b5e20] text-white'
                    : 'bg-[#f5f7f5] text-[#4a564a] hover:bg-[#eaf0ea]'
                }`}
              >
                {btn.label}{' '}
                <span className={`tabular-nums ml-1 ${active ? 'text-white/85' : 'text-[#6c786c]'}`}>
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#738073] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search product name, SKU, brand, or profile..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
          <table className="w-full text-xs">
            <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
              <tr>
                <th className="text-left font-semibold px-3.5 py-3">ERP Product</th>
                <th className="text-left font-semibold px-3.5 py-3">Governing Source</th>
                <th className="text-left font-semibold px-3.5 py-3">Materials Count</th>
                <th className="text-left font-semibold px-3.5 py-3">Warnings / Precedence Notes</th>
                <th className="text-right font-semibold px-3.5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ed]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#5c685c]">
                    No products match this assignment filter.
                  </td>
                </tr>
              ) : (
                filtered.map(({ product, resolved }) => {
                  const hasExplicitAssignment = Boolean(resolved.assignment);
                  const canModify = hasExplicitAssignment ? canEdit : canCreate;
                  const isBusy = busyProductId === product.id;

                  return (
                    <tr key={product.id} className="hover:bg-[#fafcfa] align-top">
                      <td className="px-3.5 py-3 min-w-[220px]">
                        <div className="font-semibold text-[#111811]">{product.name}</div>
                        <div className="text-[11px] text-[#5c685c] font-mono mt-0.5">
                          {product.sku} &middot; {product.brand}
                        </div>
                      </td>

                      <td className="px-3.5 py-3 min-w-[210px]">
                        {resolved.sourceType === 'assigned_profile' ? (
                          <div>
                            <div className="font-semibold text-[#1b5e20]">
                              Profile: {resolved.profile?.name || resolved.assignment?.profileNameSnapshot || 'Missing Profile'}
                            </div>
                            <div className="text-[11px] text-[#5c685c] font-mono">
                              {resolved.profile?.code || resolved.assignment?.profileCodeSnapshot || '—'}
                            </div>
                          </div>
                        ) : resolved.sourceType === 'assigned_individual_rule' ||
                          resolved.sourceType === 'fallback_individual_rule' ? (
                          <div>
                            <div className="font-semibold text-[#111811]">Individual Rule</div>
                            <div className="text-[11px] text-[#5c685c]">
                              {resolved.sourceType === 'fallback_individual_rule'
                                ? 'Direct rule (no assignment lock)'
                                : 'Explicitly assigned rule'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#8a968a] font-medium">Unconfigured</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap tabular-nums text-[#111811]">
                        {resolved.effectiveItems.length > 0 ? (
                          <span className="font-semibold">
                            {resolved.effectiveItems.length} material(s)
                          </span>
                        ) : (
                          <span className="text-[#8a968a]">0</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 min-w-[240px]">
                        {resolved.warnings.length > 0 ? (
                          <div className="space-y-1">
                            {resolved.warnings.slice(0, 2).map((w, idx) => (
                              <div
                                key={idx}
                                className="flex items-start gap-1 text-[11px] text-amber-800"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#5c685c]">
                            {resolved.isConfigured
                              ? 'Active & unambiguous'
                              : 'No packaging rule or profile assigned'}
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenPreview(product.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[#3f4b3f] hover:bg-[#f5f7f5]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>

                          {canModify && (
                            <button
                              type="button"
                              onClick={() => openAssignmentModal(product)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#eef5ee]"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              {hasExplicitAssignment ? 'Change' : 'Assign'}
                            </button>
                          )}

                          {hasExplicitAssignment && canDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRemoveProduct(product)}
                              title="Remove explicit assignment"
                              className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAssignment}
            className="w-full max-w-lg rounded-xl border border-[#d6ddd6] bg-white shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between bg-[#f7faf7]">
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Set Product Packaging Source
                </h3>
                <p className="text-xs text-[#5c685c] mt-0.5">
                  {editingProduct.name} &middot;{' '}
                  <span className="font-mono">{editingProduct.sku}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800">
                  {modalError}
                </div>
              )}

              <div className="space-y-2.5">
                <label className="flex items-start gap-2.5 rounded-lg border border-[#d6ddd6] p-3 cursor-pointer hover:bg-[#fafcfa]">
                  <input
                    type="radio"
                    name="assignmentMode"
                    value="profile"
                    checked={draftMode === 'profile'}
                    onChange={() => setDraftMode('profile')}
                    className="mt-0.5 text-[#1b5e20]"
                  />
                  <div className="flex-1">
                    <div className="font-semibold text-[#111811]">Assign Packaging Profile</div>
                    <p className="text-[11px] text-[#5c685c] mt-0.5">
                      Use a reusable template. Overrides any individual rule saved for this product without deleting it.
                    </p>
                    {draftMode === 'profile' && (
                      <select
                        value={draftProfileId}
                        required
                        onChange={(e) => setDraftProfileId(e.target.value)}
                        className="mt-2 w-full px-3 py-2 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#111811]"
                      >
                        <option value="">Select active packaging profile...</option>
                        {activeProfiles.map((prof) => (
                          <option key={prof.id} value={prof.id}>
                            {prof.name} ({prof.code}) · {prof.itemCount} material(s)
                          </option>
                        ))}
                      </select>
                    )}
                    {draftMode === 'profile' && activeProfiles.length === 0 && (
                      <p className="mt-1.5 text-[11px] text-amber-800">
                        No active packaging profiles are available yet. Create or activate a profile first.
                      </p>
                    )}
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-lg border border-[#d6ddd6] p-3 cursor-pointer hover:bg-[#fafcfa]">
                  <input
                    type="radio"
                    name="assignmentMode"
                    value="individual_rule"
                    checked={draftMode === 'individual_rule'}
                    onChange={() => setDraftMode('individual_rule')}
                    className="mt-0.5 text-[#1b5e20]"
                  />
                  <div className="flex-1">
                    <div className="font-semibold text-[#111811]">Use Individual Product Rule</div>
                    {rulesMap.has(editingProduct.id) ? (
                      <p className="text-[11px] text-[#5c685c] mt-0.5">
                        {rulesMap.get(editingProduct.id)?.active
                          ? `Active individual rule with ${rulesMap.get(editingProduct.id)?.itemCount} material(s).`
                          : 'An individual rule exists, but it is currently inactive. Activate it in Product Rules first.'}
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        No individual rule exists for this product yet. Create one in the Product Rules tab first.
                      </p>
                    )}
                  </div>
                </label>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  (draftMode === 'profile' && !draftProfileId) ||
                  (draftMode === 'individual_rule' &&
                    !rulesMap.get(editingProduct.id)?.active)
                }
                className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-40"
              >
                {saving ? 'Saving...' : 'Save Assignment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmRemoveProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#d6ddd6] bg-white p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Remove Packaging Assignment?
                </h3>
                <p className="text-xs text-[#5c685c] mt-1">
                  Removes the explicit assignment record for{' '}
                  <strong>{confirmRemoveProduct.name}</strong>. Saved individual rules and profiles themselves are preserved safely.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveProduct(null)}
                disabled={busyProductId === confirmRemoveProduct.id}
                className="px-3.5 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                disabled={busyProductId === confirmRemoveProduct.id}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {busyProductId === confirmRemoveProduct.id ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
