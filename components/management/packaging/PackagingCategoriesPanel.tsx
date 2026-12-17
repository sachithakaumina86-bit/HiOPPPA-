'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FolderPlus,
  Power,
  Sparkles,
  X,
} from 'lucide-react';
import {
  createPackagingCategoryApi,
  seedDefaultPackagingCategoriesApi,
  togglePackagingCategoryStatusApi,
  updatePackagingCategoryApi,
} from '@/lib/packaging-service';
import { validatePackagingCategoryInput } from '@/lib/packaging-validation';
import {
  PackagingCategoryRecord,
  PackagingMaterialRecord,
} from '@/lib/types';

export function PackagingCategoriesPanel({
  categories,
  materials,
  canCreate,
  canEdit,
  onActionFeedback,
}: {
  categories: PackagingCategoryRecord[];
  materials: PackagingMaterialRecord[];
  canCreate: boolean;
  canEdit: boolean;
  onActionFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingCategory, setEditingCategory] = useState<PackagingCategoryRecord | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [displayOrder, setDisplayOrder] = useState('50');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const materialCountByCategory = useMemo(() => {
    const counts = new Map<string, { total: number; active: number }>();
    for (const m of materials) {
      const cur = counts.get(m.categoryId) || { total: 0, active: 0 };
      cur.total += 1;
      if (m.status === 'active') cur.active += 1;
      counts.set(m.categoryId, cur);
    }
    return counts;
  }, [materials]);

  const openCreate = () => {
    setModalMode('create');
    setEditingCategory(null);
    setName('');
    setDescription('');
    setDisplayOrder(String((categories.length + 1) * 10));
    setActive(true);
    setFormError(null);
  };

  const openEdit = (cat: PackagingCategoryRecord) => {
    setModalMode('edit');
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setDisplayOrder(String(cat.displayOrder ?? 50));
    setActive(cat.active);
    setFormError(null);
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      const res = await seedDefaultPackagingCategoriesApi();
      onActionFeedback(
        res.seededCount > 0
          ? `Added ${res.seededCount} suggested default packaging categories.`
          : 'All suggested default packaging categories are already present.'
      );
    } catch (err) {
      onActionFeedback(
        err instanceof Error ? err.message : 'Unable to initialize default categories.',
        true
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const check = validatePackagingCategoryInput({
      name,
      description,
      active,
      displayOrder: Number(displayOrder),
    });
    if (!check.ok) {
      setFormError(check.error);
      return;
    }

    setSaving(true);
    try {
      if (modalMode === 'create') {
        const res = await createPackagingCategoryApi({
          name,
          description,
          active,
          displayOrder: Number(displayOrder),
        });
        onActionFeedback(`Created packaging category "${res.category.name}".`);
      } else if (modalMode === 'edit' && editingCategory) {
        const res = await updatePackagingCategoryApi(editingCategory.id, {
          name,
          description,
          active,
          displayOrder: Number(displayOrder),
        });
        onActionFeedback(`Updated packaging category "${res.category.name}".`);
      }
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (cat: PackagingCategoryRecord) => {
    setTogglingId(cat.id);
    try {
      await togglePackagingCategoryStatusApi(cat.id, !cat.active);
      onActionFeedback(
        `${!cat.active ? 'Activated' : 'Deactivated'} category "${cat.name}".`
      );
    } catch (err) {
      onActionFeedback(
        err instanceof Error ? err.message : 'Unable to change category status.',
        true
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#111811]">Packaging Material Categories</h3>
          <p className="text-xs text-[#5c685c]">
            Organize cartons, courier bags, labels, tapes, protective wraps, and thank-you cards cleanly without touching storefront product categories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(canCreate || canEdit) && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#cfd8cf] text-xs font-semibold text-[#111811] hover:bg-[#f5f7f5] disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#1b5e20]" />
              {seeding ? 'Syncing Defaults...' : 'Sync Default Categories'}
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
            >
              <FolderPlus className="w-4 h-4" />
              Add Category
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f8faf8] border-b border-[#e6ebe6] text-[#5c685c] font-semibold">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Category Name</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-3 text-right">Materials</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2ee]">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#5c685c]">
                    No packaging categories loaded yet. Click &ldquo;Sync Default Categories&rdquo; or create a custom category.
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const counts = materialCountByCategory.get(cat.id) || { total: 0, active: 0 };
                  return (
                    <tr key={cat.id} className="hover:bg-[#fafcfa]">
                      <td className="py-3 px-4 tabular-nums text-[#5c685c]">
                        {cat.displayOrder}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#111811]">{cat.name}</div>
                        <div className="font-mono text-[11px] text-[#5c685c]">
                          {cat.slug}
                          {cat.isDefault ? ' · default' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#4a564a] max-w-md">
                        {cat.description || '—'}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="font-semibold text-[#111811]">{counts.active}</span>
                        <span className="text-[#5c685c]"> / {counts.total}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded border ${
                            cat.active
                              ? 'text-[#1b5e20] bg-[#eef5ee] border-[#cfe0cf]'
                              : 'text-[#5c685c] bg-[#f1f4f1] border-[#dce3dc]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              cat.active ? 'bg-[#2e7d32]' : 'bg-[#8a968a]'
                            }`}
                          />
                          {cat.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canEdit && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(cat)}
                              className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#111811] hover:bg-[#f5f7f5]"
                              title="Edit Category"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === cat.id}
                              onClick={() => handleToggle(cat)}
                              className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#5c685c] hover:text-[#111811] hover:bg-[#f5f7f5] disabled:opacity-50"
                              title={cat.active ? 'Deactivate Category' : 'Activate Category'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-[#dce3dc] shadow-xl">
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#111811]">
                {modalMode === 'create'
                  ? 'Add Packaging Category'
                  : `Edit Category — ${editingCategory?.name}`}
              </h4>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 rounded-lg text-[#5c685c] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111811] mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Insulated Thermal Pouches"
                  className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111811] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short operational usage description"
                  className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Status
                  </label>
                  <select
                    value={active ? 'active' : 'inactive'}
                    onChange={(e) => setActive(e.target.value === 'active')}
                    className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#e6ebe6]">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-3.5 py-2 rounded-lg border border-[#cfd8cf] text-xs font-semibold text-[#111811]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : modalMode === 'create' ? 'Create Category' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
