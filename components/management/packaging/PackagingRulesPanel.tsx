'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Layers,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatRuleItemPreviewSummary,
  resolveProductPackagingConfig,
} from '@/lib/packaging-phase2-validation';
import {
  deleteProductPackagingRuleApi,
  saveProductPackagingRuleApi,
  toggleProductRuleStatusApi,
} from '@/lib/packaging-service';
import { formatPackagingQuantity } from '@/lib/packaging-validation';
import { toSafeUserMessage } from '@/lib/security';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  Product,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';
import {
  PackagingRuleItemsBuilder,
  RuleItemDraftRow,
} from './PackagingRuleItemsBuilder';

type RuleFilterMode = 'all' | 'with_rule' | 'active_rule' | 'inactive_rule' | 'unconfigured' | 'warnings';

export function PackagingRulesPanel({
  products,
  materials,
  rules,
  profiles,
  assignments,
  canCreate,
  canEdit,
  canDelete,
  onOpenPreview,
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
  onActionFeedback: (message: string, isError?: boolean) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<RuleFilterMode>('all');

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [draftActive, setDraftActive] = useState(true);
  const [draftNotes, setDraftNotes] = useState('');
  const [draftSetAsActiveMode, setDraftSetAsActiveMode] = useState(true);
  const [draftRows, setDraftRows] = useState<RuleItemDraftRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);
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

  const enrichedProducts = useMemo(() => {
    return products.map((product) => {
      const rule = rulesMap.get(product.id) || null;
      const resolved = resolveProductPackagingConfig({
        productId: product.id,
        assignmentsMap,
        rulesMap,
        profilesMap,
        materialsMap,
      });
      return { product, rule, resolved };
    });
  }, [products, rulesMap, assignmentsMap, profilesMap, materialsMap]);

  const counts = useMemo(() => {
    let withRule = 0;
    let activeRule = 0;
    let inactiveRule = 0;
    let warningsCount = 0;
    for (const row of enrichedProducts) {
      if (row.rule) {
        withRule += 1;
        if (row.rule.active) activeRule += 1;
        else inactiveRule += 1;
      }
      if (row.resolved.warnings.length > 0) warningsCount += 1;
    }
    return { withRule, activeRule, inactiveRule, warningsCount };
  }, [enrichedProducts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedProducts.filter(({ product, rule, resolved }) => {
      if (filterMode === 'with_rule' && !rule) return false;
      if (filterMode === 'active_rule' && (!rule || !rule.active)) return false;
      if (filterMode === 'inactive_rule' && (!rule || rule.active)) return false;
      if (filterMode === 'unconfigured' && resolved.sourceType !== 'none') return false;
      if (filterMode === 'warnings' && resolved.warnings.length === 0) return false;

      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.brand.toLowerCase().includes(q) ||
        (rule &&
          rule.items.some((i) => {
            const mat = materialsMap.get(i.materialId);
            return (
              mat?.name.toLowerCase().includes(q) || mat?.sku.toLowerCase().includes(q)
            );
          }))
      );
    });
  }, [enrichedProducts, filterMode, searchQuery, materialsMap]);

  const openRuleEditor = (product: Product) => {
    const existingRule = rulesMap.get(product.id);
    const existingAsg = assignmentsMap.get(product.id);
    setEditingProduct(product);
    setFormError(null);
    if (existingRule) {
      setDraftActive(existingRule.active);
      setDraftNotes(existingRule.notes || '');
      setDraftSetAsActiveMode(
        existingAsg ? existingAsg.assignmentMode === 'individual_rule' : true
      );
      setDraftRows(
        existingRule.items.map((item, idx) => ({
          rowKey: `${item.materialId}_${idx}`,
          materialId: item.materialId,
          quantityPerUnit: String(item.quantityPerUnit),
        }))
      );
    } else {
      const firstActive = materials.find((m) => m.status === 'active');
      setDraftActive(true);
      setDraftNotes('');
      setDraftSetAsActiveMode(true);
      setDraftRows(
        firstActive
          ? [
              {
                rowKey: `init_${Date.now()}`,
                materialId: firstActive.id,
                quantityPerUnit: '1',
              },
            ]
          : []
      );
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const res = await saveProductPackagingRuleApi({
        productId: editingProduct.id,
        active: draftActive,
        notes: draftNotes,
        setAsActiveMode: draftSetAsActiveMode,
        items: draftRows.map((r) => ({
          materialId: r.materialId,
          quantityPerUnit: Number(r.quantityPerUnit),
        })),
      });
      setEditingProduct(null);
      onActionFeedback(
        `Saved individual packaging rule for "${res.rule.productNameSnapshot}" (${res.rule.itemCount} material(s)).`
      );
    } catch (err) {
      setFormError(toSafeUserMessage(err, 'Failed to save product packaging rule.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRuleStatus = async (product: Product, nextActive: boolean) => {
    if (busyProductId) return;
    setBusyProductId(product.id);
    try {
      await toggleProductRuleStatusApi(product.id, nextActive);
      onActionFeedback(
        `${nextActive ? 'Activated' : 'Deactivated'} individual packaging rule for "${product.name}".`
      );
    } catch (err) {
      onActionFeedback(toSafeUserMessage(err, 'Unable to change rule status.'), true);
    } finally {
      setBusyProductId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteProduct || busyProductId) return;
    setBusyProductId(confirmDeleteProduct.id);
    try {
      await deleteProductPackagingRuleApi(confirmDeleteProduct.id);
      onActionFeedback(
        `Deleted individual packaging rule for "${confirmDeleteProduct.name}".`
      );
      setConfirmDeleteProduct(null);
    } catch (err) {
      onActionFeedback(toSafeUserMessage(err, 'Unable to delete packaging rule.'), true);
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#111811]">Product Packaging Rules</h2>
            <p className="text-xs text-[#5c685c] mt-0.5">
              Define product-specific packaging materials and required quantities per single product unit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="text-right">
              <div className="text-[11px] text-[#5c685c]">Products with Rules</div>
              <div className="font-bold text-[#111811] tabular-nums">
                {counts.withRule} / {products.length}
              </div>
            </div>
            <div className="h-6 w-px bg-[#e6ebe6]" />
            <div className="text-right">
              <div className="text-[11px] text-[#5c685c]">Active Rules</div>
              <div className="font-bold text-[#1b5e20] tabular-nums">{counts.activeRule}</div>
            </div>
            {counts.warningsCount > 0 && (
              <>
                <div className="h-6 w-px bg-[#e6ebe6]" />
                <div className="text-right">
                  <div className="text-[11px] text-[#5c685c]">Warnings</div>
                  <div className="font-bold text-amber-700 tabular-nums">
                    {counts.warningsCount}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#738073] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ERP product name, SKU, brand, or linked material..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as RuleFilterMode)}
            className="px-3 py-2 rounded-lg border border-[#d6ddd6] bg-white text-xs font-medium text-[#111811] focus:outline-none focus:border-[#1b5e20]"
          >
            <option value="all">All ERP Products ({products.length})</option>
            <option value="with_rule">Has Individual Rule ({counts.withRule})</option>
            <option value="active_rule">Active Individual Rule ({counts.activeRule})</option>
            <option value="inactive_rule">Inactive Individual Rule ({counts.inactiveRule})</option>
            <option value="unconfigured">No Rule or Profile</option>
            <option value="warnings">With Warnings ({counts.warningsCount})</option>
          </select>
        </div>

        {materials.length === 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Add packaging materials in the <strong>Materials Catalogue</strong> tab first before creating product rules.
            </span>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
          <table className="w-full text-xs">
            <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
              <tr>
                <th className="text-left font-semibold px-3.5 py-3">ERP Product</th>
                <th className="text-left font-semibold px-3.5 py-3">Active Packaging Source</th>
                <th className="text-left font-semibold px-3.5 py-3">Individual Rule Materials</th>
                <th className="text-left font-semibold px-3.5 py-3">Rule Status</th>
                <th className="text-right font-semibold px-3.5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ed]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#5c685c]">
                    No ERP products match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map(({ product, rule, resolved }) => {
                  const isBusy = busyProductId === product.id;
                  return (
                    <tr key={product.id} className="hover:bg-[#fafcfa] align-top">
                      <td className="px-3.5 py-3 min-w-[220px]">
                        <div className="font-semibold text-[#111811]">{product.name}</div>
                        <div className="text-[11px] text-[#5c685c] mt-0.5 font-mono">
                          {product.sku} &middot; {product.brand}
                        </div>
                      </td>

                      <td className="px-3.5 py-3 min-w-[180px]">
                        {resolved.sourceType === 'assigned_profile' && resolved.profile ? (
                          <div>
                            <div className="font-semibold text-[#1b5e20]">
                              Profile: {resolved.profile.name}
                            </div>
                            <div className="text-[11px] text-[#5c685c]">
                              Code {resolved.profile.code}
                              {resolved.hasConflictWarning ? ' (Overrides individual rule)' : ''}
                            </div>
                          </div>
                        ) : resolved.sourceType === 'assigned_individual_rule' ||
                          resolved.sourceType === 'fallback_individual_rule' ? (
                          <div>
                            <div className="font-semibold text-[#111811]">
                              Individual Product Rule
                            </div>
                            <div className="text-[11px] text-[#5c685c]">
                              Direct SKU mapping
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#8a968a]">Not configured</span>
                        )}

                        {resolved.warnings.length > 0 && (
                          <div className="mt-1.5 text-[11px] text-amber-800 flex items-start gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{resolved.warnings[0]}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3 min-w-[260px]">
                        {rule ? (
                          <div className="space-y-1">
                            {rule.items.map((item) => {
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
                                  <span className="tabular-nums text-[#5c685c] shrink-0">
                                    <strong>
                                      {formatPackagingQuantity(
                                        item.quantityPerUnit,
                                        mat?.unit || item.unitSnapshot
                                      )}
                                    </strong>
                                    /unit
                                    {mat
                                      ? ` · Stock ${formatPackagingQuantity(mat.currentStock, mat.unit)}`
                                      : ''}
                                  </span>
                                </div>
                              );
                            })}
                            {rule.notes && (
                              <p className="text-[10px] text-[#6d7a6d] pt-0.5">{rule.notes}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#8a968a]">No individual rule defined</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {rule ? (
                          <span
                            className={`text-[11px] font-semibold ${
                              rule.active ? 'text-[#1b5e20]' : 'text-[#738073]'
                            }`}
                          >
                            {rule.active ? 'Active' : 'Inactive'}
                          </span>
                        ) : (
                          <span className="text-[#8a968a]">—</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenPreview(product.id)}
                            title="Simulate requirement preview"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-[#3f4b3f] hover:bg-[#f5f7f5]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>

                          {((!rule && canCreate) || (rule && canEdit)) && (
                            <button
                              type="button"
                              onClick={() => openRuleEditor(product)}
                              disabled={materials.length === 0}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-semibold hover:bg-[#eef5ee] disabled:opacity-40"
                            >
                              {rule ? (
                                <>
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit Rule
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  Add Rule
                                </>
                              )}
                            </button>
                          )}

                          {rule && canEdit && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleRuleStatus(product, !rule.active)}
                              title={rule.active ? 'Deactivate rule' : 'Activate rule'}
                              className="p-1.5 rounded-lg border border-[#d6ddd6] text-[#4a564a] hover:bg-[#f5f7f5] disabled:opacity-40"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {rule && canDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteProduct(product)}
                              title="Delete individual rule"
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
            onSubmit={handleSaveRule}
            className="w-full max-w-3xl rounded-xl border border-[#d6ddd6] bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f7faf7]">
              <div>
                <h3 className="text-sm font-bold text-[#111811] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#1b5e20]" />
                  {rulesMap.has(editingProduct.id) ? 'Edit' : 'Configure'} Product Packaging Rule
                </h3>
                <p className="text-xs text-[#5c685c] mt-0.5">
                  {editingProduct.name} &middot; SKU{' '}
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

            <div className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {assignmentsMap.get(editingProduct.id)?.assignmentMode === 'profile' && (
                <div className="rounded-lg border border-[#d5e3d5] bg-[#f4f9f4] px-3.5 py-2.5 text-xs text-[#111811] space-y-2">
                  <div className="font-semibold text-[#1b5e20]">
                    This product is currently assigned to Packaging Profile &ldquo;
                    {assignmentsMap.get(editingProduct.id)?.profileNameSnapshot}&rdquo;
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#374337] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSetAsActiveMode}
                      onChange={(e) => setDraftSetAsActiveMode(e.target.checked)}
                      className="rounded border-[#b7c4b7] text-[#1b5e20]"
                    />
                    <span>
                      Switch product assignment to this Individual Rule immediately (replaces Profile precedence; never double-counts).
                    </span>
                  </label>
                </div>
              )}

              <PackagingRuleItemsBuilder
                rows={draftRows}
                materials={materials}
                onChange={setDraftRows}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#eef2ee]">
                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Rule Status
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#374337] py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftActive}
                      onChange={(e) => setDraftActive(e.target.checked)}
                      className="rounded border-[#b7c4b7] text-[#1b5e20]"
                    />
                    <span>Rule is Active (requires all selected materials to be active)</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111811] mb-1">
                    Packing Instructions / Notes
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Optional warehouse handling or sealing note..."
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              {draftRows.some((r) => r.materialId) && (
                <div className="rounded-lg bg-[#f8faf8] border border-[#e6ebe6] px-3.5 py-2.5 text-[11px] text-[#4a564a]">
                  <strong>Summary per 1 unit:</strong>{' '}
                  {formatRuleItemPreviewSummary(
                    draftRows
                      .filter((r) => r.materialId)
                      .map((r) => ({
                        materialId: r.materialId,
                        quantityPerUnit: Number(r.quantityPerUnit) || 0,
                        unitSnapshot:
                          materialsMap.get(r.materialId)?.unit || 'pieces',
                      })),
                    materialsMap
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a] hover:bg-[#f2f5f2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || draftRows.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving ? 'Saving Rule...' : 'Save Product Rule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDeleteProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#d6ddd6] bg-white p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-[#111811]">
                  Delete Individual Packaging Rule?
                </h3>
                <p className="text-xs text-[#5c685c] mt-1">
                  This removes the individual packaging rule for{' '}
                  <strong>{confirmDeleteProduct.name}</strong> ({confirmDeleteProduct.sku})
                  and clears any active individual-rule assignment for it.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProduct(null)}
                disabled={busyProductId === confirmDeleteProduct.id}
                className="px-3.5 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={busyProductId === confirmDeleteProduct.id}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {busyProductId === confirmDeleteProduct.id ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
