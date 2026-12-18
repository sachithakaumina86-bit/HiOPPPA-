'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FolderKanban,
  Link2,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { inspectRuleItemsHealth } from '@/lib/packaging-phase2-validation';
import {
  assignProductsToProfileApi,
  createPackagingProfileApi,
  deletePackagingProfileApi,
  togglePackagingProfileStatusApi,
  updatePackagingProfileApi,
} from '@/lib/packaging-service';
import { formatPackagingQuantity } from '@/lib/packaging-validation';
import { toSafeUserMessage } from '@/lib/security';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  Product,
  ProductPackagingAssignmentRecord,
} from '@/lib/types';
import {
  PackagingRuleItemsBuilder,
  RuleItemDraftRow,
} from './PackagingRuleItemsBuilder';

export function PackagingProfilesPanel({
  products,
  materials,
  profiles,
  assignments,
  canCreate,
  canEdit,
  canDelete,
  onActionFeedback,
}: {
  products: Product[];
  materials: PackagingMaterialRecord[];
  profiles: PackagingProfileRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onActionFeedback: (message: string, isError?: boolean) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [formState, setFormState] = useState<{
    mode: 'create' | 'edit';
    profile?: PackagingProfileRecord;
  } | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftActive, setDraftActive] = useState(true);
  const [draftRows, setDraftRows] = useState<RuleItemDraftRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [assignModalProfile, setAssignModalProfile] =
    useState<PackagingProfileRecord | null>(null);
  const [assignProductSearch, setAssignProductSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignSaving, setAssignSaving] = useState(false);

  const [confirmDeleteProfile, setConfirmDeleteProfile] =
    useState<PackagingProfileRecord | null>(null);
  const [viewingProfile, setViewingProfile] =
    useState<PackagingProfileRecord | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);

  const productsMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const materialsMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const assignmentsByProfile = useMemo(() => {
    const map = new Map<string, ProductPackagingAssignmentRecord[]>();
    for (const a of assignments) {
      if (a.assignmentMode === 'profile' && a.profileId) {
        const list = map.get(a.profileId) || [];
        list.push(a);
        map.set(a.profileId, list);
      }
    }
    return map;
  }, [assignments]);

  const assignmentMap = useMemo(
    () => new Map(assignments.map((a) => [a.productId, a])),
    [assignments]
  );

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (statusFilter === 'active' && !p.active) return false;
      if (statusFilter === 'inactive' && p.active) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        p.items.some((item) => {
          const mat = materialsMap.get(item.materialId);
          return (
            mat?.name.toLowerCase().includes(q) || mat?.sku.toLowerCase().includes(q)
          );
        })
      );
    });
  }, [profiles, statusFilter, searchQuery, materialsMap]);

  const openCreateModal = () => {
    const firstActive = materials.find((m) => m.status === 'active');
    setFormState({ mode: 'create' });
    setDraftCode('');
    setDraftName('');
    setDraftDescription('');
    setDraftActive(true);
    setDraftRows(
      firstActive
        ? [
            {
              rowKey: `prof_init_${Date.now()}`,
              materialId: firstActive.id,
              quantityPerUnit: '1',
            },
          ]
        : []
    );
    setFormError(null);
  };

  const openEditModal = (profile: PackagingProfileRecord) => {
    setFormState({ mode: 'edit', profile });
    setDraftCode(profile.code);
    setDraftName(profile.name);
    setDraftDescription(profile.description || '');
    setDraftActive(profile.active);
    setDraftRows(
      profile.items.map((item, idx) => ({
        rowKey: `${item.materialId}_${idx}`,
        materialId: item.materialId,
        quantityPerUnit: String(item.quantityPerUnit),
      }))
    );
    setFormError(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState || saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        code: draftCode,
        name: draftName,
        description: draftDescription,
        active: draftActive,
        items: draftRows.map((r) => ({
          materialId: r.materialId,
          quantityPerUnit: Number(r.quantityPerUnit),
        })),
      };
      if (formState.mode === 'create') {
        const res = await createPackagingProfileApi(payload);
        onActionFeedback(
          `Created packaging profile "${res.profile.name}" (${res.profile.code}).`
        );
      } else if (formState.profile) {
        const res = await updatePackagingProfileApi(formState.profile.id, payload);
        onActionFeedback(
          `Updated packaging profile "${res.profile.name}" (${res.profile.code}).`
        );
      }
      setFormState(null);
    } catch (err) {
      setFormError(toSafeUserMessage(err, 'Unable to save packaging profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (profile: PackagingProfileRecord) => {
    if (busyProfileId) return;
    setBusyProfileId(profile.id);
    try {
      await togglePackagingProfileStatusApi(profile.id, !profile.active);
      onActionFeedback(
        `${!profile.active ? 'Activated' : 'Deactivated'} packaging profile "${profile.name}".`
      );
    } catch (err) {
      onActionFeedback(toSafeUserMessage(err, 'Unable to update profile status.'), true);
    } finally {
      setBusyProfileId(null);
    }
  };

  const handleDeleteProfile = async () => {
    if (!confirmDeleteProfile || busyProfileId) return;
    setBusyProfileId(confirmDeleteProfile.id);
    try {
      await deletePackagingProfileApi(confirmDeleteProfile.id);
      onActionFeedback(`Deleted packaging profile "${confirmDeleteProfile.name}".`);
      setConfirmDeleteProfile(null);
    } catch (err) {
      onActionFeedback(toSafeUserMessage(err, 'Unable to delete packaging profile.'), true);
    } finally {
      setBusyProfileId(null);
    }
  };

  const openAssignProductsModal = (profile: PackagingProfileRecord) => {
    setAssignModalProfile(profile);
    setAssignProductSearch('');
    setSelectedProductIds(new Set());
    setAssignError(null);
  };

  const handleToggleSelectProduct = (productId: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const filteredModalProducts = useMemo(() => {
    const q = assignProductSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, assignProductSearch]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalProfile || assignSaving || selectedProductIds.size === 0) return;
    setAssignError(null);
    setAssignSaving(true);
    try {
      const res = await assignProductsToProfileApi(
        assignModalProfile.id,
        Array.from(selectedProductIds)
      );
      setAssignModalProfile(null);
      onActionFeedback(
        `Assigned ${res.assignedCount} product(s) to profile "${assignModalProfile.name}".`
      );
    } catch (err) {
      setAssignError(toSafeUserMessage(err, 'Unable to assign products to profile.'));
    } finally {
      setAssignSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111811]">Packaging Profiles</h2>
            <p className="text-xs text-[#5c685c] mt-0.5">
              Reusable templates of packaging materials that can be assigned across multiple similar ERP products.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              disabled={materials.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              New Packaging Profile
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#738073] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search profile code, name, or included material..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="px-3 py-2 rounded-lg border border-[#d6ddd6] bg-white text-xs font-medium text-[#111811]"
          >
            <option value="all">All Profiles ({profiles.length})</option>
            <option value="active">
              Active ({profiles.filter((p) => p.active).length})
            </option>
            <option value="inactive">
              Inactive ({profiles.filter((p) => !p.active).length})
            </option>
          </select>
        </div>

        {filteredProfiles.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-12 text-center text-xs text-[#5c685c]">
            {profiles.length === 0
              ? 'No packaging profiles created yet. Create reusable profiles to assign shared packaging templates across products.'
              : 'No packaging profiles match your current search or filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
            <table className="w-full text-xs">
              <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                <tr>
                  <th className="text-left font-semibold px-3.5 py-3">Profile Code &amp; Name</th>
                  <th className="text-left font-semibold px-3.5 py-3">Material Composition</th>
                  <th className="text-right font-semibold px-3.5 py-3">Assigned Products</th>
                  <th className="text-left font-semibold px-3.5 py-3">Status</th>
                  <th className="text-right font-semibold px-3.5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ed]">
                {filteredProfiles.map((profile) => {
                  const assignedList = assignmentsByProfile.get(profile.id) || [];
                  const health = inspectRuleItemsHealth(profile.items, materialsMap);
                  const isBusy = busyProfileId === profile.id;

                  return (
                    <tr key={profile.id} className="hover:bg-[#fafcfa] align-top">
                      <td className="px-3.5 py-3 min-w-[220px]">
                        <div className="font-mono text-[11px] font-semibold text-[#1b5e20]">
                          {profile.code}
                        </div>
                        <div className="font-semibold text-[#111811] mt-0.5">{profile.name}</div>
                        {profile.description && (
                          <p className="text-[11px] text-[#5c685c] mt-0.5 max-w-xs">
                            {profile.description}
                          </p>
                        )}
                      </td>

                      <td className="px-3.5 py-3 min-w-[270px]">
                        <div className="space-y-1">
                          {profile.items.map((item) => {
                            const mat = materialsMap.get(item.materialId);
                            const inactive = mat && mat.status !== 'active';
                            return (
                              <div
                                key={item.materialId}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span
                                  className={
                                    !mat || inactive
                                      ? 'text-amber-800 font-medium'
                                      : 'text-[#111811]'
                                  }
                                >
                                  {mat ? `${mat.name} (${mat.sku})` : `Missing (${item.materialId})`}
                                  {inactive ? ' [Inactive]' : ''}
                                </span>
                                <span className="tabular-nums text-[#5c685c] shrink-0 font-semibold">
                                  {formatPackagingQuantity(
                                    item.quantityPerUnit,
                                    mat?.unit || item.unitSnapshot
                                  )}
                                  /unit
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {health.warnings.length > 0 && (
                          <div className="mt-1.5 text-[11px] text-amber-800 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{health.warnings[0]}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap tabular-nums">
                        <span className="font-bold text-[#111811]">{assignedList.length}</span>
                        <span className="text-[#5c685c] ml-1">product(s)</span>
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-semibold ${
                            profile.active ? 'text-[#1b5e20]' : 'text-[#738073]'
                          }`}
                        >
                          {profile.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingProfile(profile)}
                            title="View profile details"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[#3f4b3f] hover:bg-[#f5f7f5]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>

                          {(canCreate || canEdit) && (
                            <button
                              type="button"
                              disabled={!profile.active}
                              onClick={() => openAssignProductsModal(profile)}
                              title={
                                profile.active
                                  ? 'Assign ERP products to this profile'
                                  : 'Activate profile before assigning products'
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#eef5ee] disabled:opacity-40"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Assign Products
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(profile)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[#3f4b3f] hover:bg-[#f5f7f5]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleStatus(profile)}
                              title={profile.active ? 'Deactivate profile' : 'Activate profile'}
                              className="p-1.5 rounded-lg border border-[#d6ddd6] text-[#4a564a] hover:bg-[#f5f7f5] disabled:opacity-40"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteProfile(profile)}
                              title="Delete profile"
                              className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formState && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-3xl rounded-xl border border-[#d6ddd6] bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f7faf7]">
              <h3 className="text-sm font-bold text-[#111811] flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-[#1b5e20]" />
                {formState.mode === 'create'
                  ? 'Create Packaging Profile'
                  : `Edit Profile · ${formState.profile?.code}`}
              </h3>
              <button
                type="button"
                onClick={() => setFormState(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Profile Code <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={draftCode}
                    onChange={(e) => setDraftCode(e.target.value.toUpperCase())}
                    placeholder="e.g., STD-SKINCARE"
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] font-mono text-xs uppercase text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Profile Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g., Standard Skincare Packaging"
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="When to use this template (e.g., fragile glass serums & toners)..."
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Profile Status
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#374337] py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftActive}
                      onChange={(e) => setDraftActive(e.target.checked)}
                      className="rounded border-[#b7c4b7] text-[#1b5e20]"
                    />
                    <span>Active &amp; Assignable</span>
                  </label>
                </div>
              </div>

              <PackagingRuleItemsBuilder
                rows={draftRows}
                materials={materials}
                onChange={setDraftRows}
              />
            </div>

            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormState(null)}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || draftRows.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving
                  ? 'Saving...'
                  : formState.mode === 'create'
                    ? 'Create Profile'
                    : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {assignModalProfile && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignSubmit}
            className="w-full max-w-2xl rounded-xl border border-[#d6ddd6] bg-white shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f7faf7]">
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Assign Products to Profile: {assignModalProfile.name}
                </h3>
                <p className="text-xs text-[#5c685c] mt-0.5">
                  Profile Code <span className="font-mono">{assignModalProfile.code}</span> &middot;
                  Selected products will exclusively use this profile (no duplicate rule merging).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalProfile(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {assignError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {assignError}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#738073] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={assignProductSearch}
                  onChange={(e) => setAssignProductSearch(e.target.value)}
                  placeholder="Search products to assign..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d6ddd6] text-xs"
                />
              </div>

              <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed] max-h-[340px] overflow-y-auto">
                {filteredModalProducts.map((p) => {
                  const existing = assignmentMap.get(p.id);
                  const alreadyOnThisProfile =
                    existing?.assignmentMode === 'profile' &&
                    existing.profileId === assignModalProfile.id;
                  const checked = selectedProductIds.has(p.id);

                  return (
                    <label
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#f7faf7] cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleSelectProduct(p.id)}
                          className="rounded border-[#b7c4b7] text-[#1b5e20]"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111811] truncate">{p.name}</div>
                          <div className="text-[11px] text-[#5c685c] font-mono">
                            {p.sku} &middot; {p.brand}
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] shrink-0 text-right">
                        {alreadyOnThisProfile ? (
                          <span className="font-semibold text-[#1b5e20]">
                            Already using this profile
                          </span>
                        ) : existing ? (
                          <span className="text-amber-800">
                            Currently:{' '}
                            {existing.assignmentMode === 'profile'
                              ? existing.profileNameSnapshot || 'Another Profile'
                              : 'Individual Rule'}
                          </span>
                        ) : (
                          <span className="text-[#8a968a]">Unconfigured</span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-between gap-2">
              <span className="text-xs text-[#5c685c] tabular-nums">
                {selectedProductIds.size} product(s) selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignModalProfile(null)}
                  disabled={assignSaving}
                  className="px-4 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assignSaving || selectedProductIds.size === 0}
                  className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-40"
                >
                  {assignSaving
                    ? 'Assigning...'
                    : `Assign Selected (${selectedProductIds.size})`}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {confirmDeleteProfile && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#d6ddd6] bg-white p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Delete Packaging Profile?
                </h3>
                <p className="text-xs text-[#5c685c] mt-1">
                  Confirm permanent deletion of profile{' '}
                  <strong>{confirmDeleteProfile.name}</strong> ({confirmDeleteProfile.code}). Profiles currently assigned to products cannot be deleted until products are reassigned or unassigned.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProfile(null)}
                disabled={busyProfileId === confirmDeleteProfile.id}
                className="px-3.5 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProfile}
                disabled={busyProfileId === confirmDeleteProfile.id}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {busyProfileId === confirmDeleteProfile.id ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {viewingProfile && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#d6ddd6] bg-white shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f7faf7]">
              <div>
                <h3 className="text-sm font-bold text-[#111811] flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-[#1b5e20]" />
                  {viewingProfile.name}
                </h3>
                <p className="text-[11px] text-[#5c685c] mt-0.5 font-mono">
                  {viewingProfile.code} &middot;{' '}
                  <span
                    className={
                      viewingProfile.active
                        ? 'text-[#1b5e20] font-sans font-semibold'
                        : 'text-[#738073] font-sans font-semibold'
                    }
                  >
                    {viewingProfile.active ? 'Active' : 'Inactive'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingProfile(null)}
                className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {viewingProfile.description && (
                <div>
                  <div className="font-semibold text-[#5c685c] mb-1">Description</div>
                  <p className="text-[#111811]">{viewingProfile.description}</p>
                </div>
              )}

              <div>
                <div className="font-semibold text-[#111811] mb-2">
                  Material Composition ({viewingProfile.items.length})
                </div>
                {(() => {
                  const health = inspectRuleItemsHealth(viewingProfile.items, materialsMap);
                  return (
                    <div className="space-y-2">
                      {health.warnings.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 space-y-1">
                          {health.warnings.map((w, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{w}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed]">
                        {viewingProfile.items.map((item) => {
                          const mat = materialsMap.get(item.materialId);
                          const inactive = mat && mat.status !== 'active';
                          return (
                            <div
                              key={item.materialId}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div
                                  className={
                                    !mat || inactive
                                      ? 'font-semibold text-amber-800 truncate'
                                      : 'font-semibold text-[#111811] truncate'
                                  }
                                >
                                  {mat ? mat.name : `Missing Material (${item.materialId})`}
                                  {inactive ? ' [Inactive]' : ''}
                                </div>
                                <div className="text-[11px] text-[#5c685c] font-mono">
                                  {mat ? `${mat.sku} · Stock: ${formatPackagingQuantity(mat.currentStock, mat.unit)}` : item.materialId}
                                </div>
                              </div>
                              <div className="tabular-nums font-bold text-[#111811] shrink-0">
                                {formatPackagingQuantity(
                                  item.quantityPerUnit,
                                  mat?.unit || item.unitSnapshot
                                )}
                                /unit
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <div className="font-semibold text-[#111811] mb-2">
                  Assigned Products ({(assignmentsByProfile.get(viewingProfile.id) || []).length})
                </div>
                {(assignmentsByProfile.get(viewingProfile.id) || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-3.5 py-4 text-center text-[#5c685c]">
                    No products are currently assigned to this profile.
                  </div>
                ) : (
                  <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed] max-h-48 overflow-y-auto">
                    {(assignmentsByProfile.get(viewingProfile.id) || []).map((a) => {
                      const prod = productsMap.get(a.productId);
                      return (
                        <div
                          key={a.productId}
                          className="px-3.5 py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#111811] truncate">
                              {prod?.name || a.productNameSnapshot || a.productId}
                            </div>
                            <div className="text-[11px] text-[#5c685c] font-mono">
                              {prod?.sku || a.productSkuSnapshot || a.productId}
                            </div>
                          </div>
                          <span className="text-[11px] text-[#1b5e20] font-semibold shrink-0">
                            Assigned
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-end gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingProfile;
                    setViewingProfile(null);
                    openEditModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#3f4b3f] hover:bg-[#f5f7f5]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingProfile(null)}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
