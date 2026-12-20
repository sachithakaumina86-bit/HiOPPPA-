'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calculator,
  CheckCircle2,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Ship,
  Tags,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  ALLOCATION_METHOD_LABELS,
  DEFAULT_LANDED_COST_CATEGORIES,
  EXPENSE_GROUP_LABELS,
  formatLkr,
  SHIPMENT_STATUS_META,
  SHIPPING_METHOD_LABELS,
} from '@/lib/landed-cost-engine';
import {
  createLandedCostCategoryApi,
  fetchLandedCostData,
  toggleLandedCostCategoryApi,
} from '@/lib/landed-cost-service';
import {
  InventoryItem,
  LandedCostAllocationMethod,
  LandedCostCustomCategory,
  LandedCostExpenseGroup,
  LandedCostShipment,
  PurchaseOrder,
  SupplierRecord,
} from '@/lib/types';
import { LandedCostReportsPanel } from './landed-cost/LandedCostReportsPanel';
import { ShipmentDetailPanel } from './landed-cost/ShipmentDetailPanel';
import { ShipmentEditorPanel } from './landed-cost/ShipmentEditorPanel';

type TabKey = 'overview' | 'editor' | 'detail' | 'categories' | 'reports';

export function LandedCostModule({
  suppliers,
  purchaseOrders,
  inventory,
}: {
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrder[];
  inventory: InventoryItem[];
}) {
  const { products } = useCms();
  const { role, hasPermission } = useAdminAuth();

  const canCreate = role === 'owner' || hasPermission('landedCosts', 'create');
  const canEdit = role === 'owner' || hasPermission('landedCosts', 'edit');
  const canApprove = role === 'owner' || hasPermission('landedCosts', 'approve');
  const canExport = role === 'owner' || hasPermission('landedCosts', 'export');

  const [tab, setTab] = useState<TabKey>('overview');
  const [shipments, setShipments] = useState<LandedCostShipment[]>([]);
  const [customCategories, setCustomCategories] = useState<LandedCostCustomCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [editingShipment, setEditingShipment] = useState<LandedCostShipment | null>(null);

  // Custom category form state
  const [catGroup, setCatGroup] = useState<LandedCostExpenseGroup>('custom');
  const [catLabel, setCatLabel] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catMethod, setCatMethod] = useState<LandedCostAllocationMethod>('value');
  const [savingCat, setSavingCat] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLandedCostData();
      setShipments(res.shipments);
      setCustomCategories(res.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load landed cost shipments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchLandedCostData()
      .then((res) => {
        if (!active) return;
        setShipments(res.shipments);
        setCustomCategories(res.categories);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load landed cost shipments.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shipments.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.shipmentReference.toLowerCase().includes(q) ||
        s.supplierName.toLowerCase().includes(q) ||
        s.originCountry.toLowerCase().includes(q) ||
        (s.purchaseOrderNumber || '').toLowerCase().includes(q)
      );
    });
  }, [shipments, search, statusFilter]);

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.id === selectedShipmentId) || shipments[0] || null,
    [shipments, selectedShipmentId]
  );

  const kpis = useMemo(() => {
    const active = shipments.filter((s) => s.status !== 'cancelled');
    const finalizedCount = active.filter((s) => s.status === 'finalized').length;
    const totalLanded = active.reduce((a, s) => a + (s.calculationSnapshot?.totalLandedCostLkr || 0), 0);
    const totalExpenses = active.reduce(
      (a, s) => a + (s.calculationSnapshot?.totalShipmentExpensesLkr || 0),
      0
    );
    const totalPurchase = active.reduce(
      (a, s) => a + (s.calculationSnapshot?.totalProductPurchaseLkr || 0),
      0
    );
    const avgOverhead = totalPurchase > 0 ? (totalExpenses / totalPurchase) * 100 : 0;
    return {
      totalCount: active.length,
      finalizedCount,
      totalLanded,
      totalExpenses,
      avgOverhead,
    };
  }, [shipments]);

  const handleSavedShipment = (saved: LandedCostShipment) => {
    setShipments((prev) => {
      const idx = prev.findIndex((s) => s.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    setEditingShipment(null);
    setSelectedShipmentId(saved.id);
    setTab('detail');
    setNotice(`Shipment ${saved.shipmentReference} saved with server-verified landed costs.`);
  };

  const handleUpdatedShipment = (updated: LandedCostShipment, msg: string) => {
    setShipments((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setSelectedShipmentId(updated.id);
    setNotice(msg);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingCat(true);
    try {
      const res = await createLandedCostCategoryApi({
        group: catGroup,
        label: catLabel,
        description: catDesc || undefined,
        defaultAllocationMethod: catMethod,
      });
      setCustomCategories((prev) => [...prev, res.category].sort((a, b) => a.label.localeCompare(b.label)));
      setCatLabel('');
      setCatDesc('');
      setNotice(`Custom cost category "${res.category.label}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category.');
    } finally {
      setSavingCat(false);
    }
  };

  const handleToggleCategory = async (cat: LandedCostCustomCategory) => {
    setError(null);
    try {
      const res = await toggleLandedCostCategoryApi(cat.id, !cat.active);
      setCustomCategories((prev) => prev.map((c) => (c.id === cat.id ? res.category : c)));
      setNotice(`Category "${cat.label}" ${res.category.active ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update category.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Active Shipments
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] mt-1">{kpis.totalCount}</div>
          <div className="text-[11px] text-[#4a554a]">{kpis.finalizedCount} finalized & locked</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Total Landed Cost
          </div>
          <div className="text-lg font-mono font-extrabold text-[#1b5e20] mt-1">
            {formatLkr(kpis.totalLanded)}
          </div>
          <div className="text-[11px] text-[#4a554a]">Historical snapshot totals</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Total Import Expenses
          </div>
          <div className="text-lg font-mono font-extrabold text-[#171c18] mt-1">
            {formatLkr(kpis.totalExpenses)}
          </div>
          <div className="text-[11px] text-[#4a554a]">Freight, duties, taxes & local</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d]">
            Avg. Overhead Uplift
          </div>
          <div className="text-2xl font-mono font-extrabold text-[#171c18] mt-1">
            +{kpis.avgOverhead.toFixed(1)}%
          </div>
          <div className="text-[11px] text-[#4a554a]">Over FOB/purchase cost</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {[
            { key: 'overview' as TabKey, label: 'Shipments Overview', icon: Ship },
            ...(canCreate || (editingShipment && canEdit)
              ? [{ key: 'editor' as TabKey, label: editingShipment ? 'Edit Shipment' : 'Create Shipment', icon: Plus }]
              : []),
            { key: 'detail' as TabKey, label: 'Calculator & Breakdown', icon: Calculator },
            { key: 'categories' as TabKey, label: 'Cost Categories', icon: Tags },
            { key: 'reports' as TabKey, label: 'Reports & Exports', icon: BarChart3 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  if (t.key === 'editor' && tab !== 'editor' && !editingShipment) {
                    setEditingShipment(null);
                  }
                  setTab(t.key);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  tab === t.key
                    ? 'bg-[#1b5e20] text-white'
                    : 'text-[#4a554a] hover:bg-[#f5f7f5] hover:text-[#1b5e20]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-4 py-3 text-xs font-semibold text-[#ba1a1a] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] px-4 py-3 text-xs font-semibold text-[#1b5e20] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search reference, supplier, origin, PO…"
                  className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-1.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="in_transit">In Transit</option>
                <option value="customs_clearance">Customs Clearance</option>
                <option value="received">Received</option>
                <option value="finalized">Finalized</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setEditingShipment(null);
                  setTab('editor');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> New Shipment
              </button>
            )}
          </div>

          {loading ? (
            <p className="text-xs text-[#717a6d] text-center py-10">Loading shipments…</p>
          ) : filteredShipments.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-2">
              <Ship className="w-8 h-8 text-[#a5d6a7] mx-auto" />
              <p className="text-xs font-bold text-[#171c18]">No landed cost shipments yet</p>
              <p className="text-xs text-[#717a6d]">
                Create a shipment to calculate multi-product import costs, allocate freight/duty, and generate reports.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f5f7f5] text-[#4a554a] text-[10px] uppercase tracking-wider">
                    <th className="text-left p-3 border-b border-[#e6ebe6]">Reference</th>
                    <th className="text-left p-3 border-b border-[#e6ebe6]">Supplier / Origin</th>
                    <th className="text-left p-3 border-b border-[#e6ebe6]">Method / Date</th>
                    <th className="text-left p-3 border-b border-[#e6ebe6]">Status</th>
                    <th className="text-right p-3 border-b border-[#e6ebe6]">Units</th>
                    <th className="text-right p-3 border-b border-[#e6ebe6]">Expenses (LKR)</th>
                    <th className="text-right p-3 border-b border-[#e6ebe6]">Total Landed</th>
                    <th className="text-right p-3 border-b border-[#e6ebe6]">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {filteredShipments.map((s) => {
                    const st = SHIPMENT_STATUS_META[s.status] || SHIPMENT_STATUS_META.draft;
                    return (
                      <tr key={s.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#171c18]">
                            {s.shipmentReference}
                          </div>
                          {s.purchaseOrderNumber && (
                            <div className="text-[10px] text-[#717a6d] font-mono">
                              PO: {s.purchaseOrderNumber}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-[#171c18]">{s.supplierName}</div>
                          <div className="text-[10px] text-[#717a6d]">{s.originCountry}</div>
                        </td>
                        <td className="p-3">
                          <div>{SHIPPING_METHOD_LABELS[s.shippingMethod]}</div>
                          <div className="text-[10px] text-[#717a6d]">{s.shipmentDate}</div>
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.className}`}
                          >
                            {s.status === 'finalized' && <Lock className="w-2.5 h-2.5" />}
                            {st.label}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono">
                          {s.calculationSnapshot?.totalQuantity || 0}
                        </td>
                        <td className="p-3 text-right font-mono">
                          {formatLkr(s.calculationSnapshot?.totalShipmentExpensesLkr || 0)}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-[#1b5e20]">
                          {formatLkr(s.calculationSnapshot?.totalLandedCostLkr || 0)}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShipmentId(s.id);
                              setTab('detail');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9] text-[11px] font-bold text-[#1b5e20]"
                          >
                            <Eye className="w-3 h-3" /> Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'editor' && (canCreate || (editingShipment && canEdit)) && (
        <ShipmentEditorPanel
          key={editingShipment ? `${editingShipment.id}_${editingShipment.revision}` : 'new'}
          editingShipment={editingShipment}
          suppliers={suppliers}
          purchaseOrders={purchaseOrders}
          products={products}
          customCategories={customCategories}
          onSaved={handleSavedShipment}
          onCancel={() => {
            setEditingShipment(null);
            setTab('overview');
          }}
        />
      )}

      {tab === 'detail' && (
        <>
          {selectedShipment ? (
            <div className="space-y-4">
              {shipments.length > 1 && (
                <div className="flex items-center gap-2 text-xs">
                  <label className="font-bold text-[#4a554a]">Viewing Shipment:</label>
                  <select
                    value={selectedShipment.id}
                    onChange={(e) => setSelectedShipmentId(e.target.value)}
                    className="rounded-lg border border-[#e6ebe6] bg-white px-3 py-1.5 text-xs font-mono"
                  >
                    {shipments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shipmentReference} — {s.supplierName} ({s.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <ShipmentDetailPanel
                shipment={selectedShipment}
                inventory={inventory}
                canEdit={canEdit}
                canApprove={canApprove}
                canExport={canExport}
                onEdit={(s) => {
                  setEditingShipment(s);
                  setTab('editor');
                }}
                onUpdated={handleUpdatedShipment}
              />
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#e6ebe6] p-10 text-center text-xs text-[#717a6d]">
              No shipment selected. Create a shipment first to view its landed cost breakdown.
            </div>
          )}
        </>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-[#171c18]">
              Available Cost Categories
            </h3>
            <p className="text-xs text-[#717a6d]">
              Standard categories carry no assumed duty or tax rates. Custom categories can be deactivated without deleting historical shipment records.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f5f7f5] text-[#4a554a] text-[10px] uppercase">
                    <th className="text-left p-2.5 border-b border-[#e6ebe6]">Category</th>
                    <th className="text-left p-2.5 border-b border-[#e6ebe6]">Group</th>
                    <th className="text-left p-2.5 border-b border-[#e6ebe6]">Default Allocation</th>
                    <th className="text-right p-2.5 border-b border-[#e6ebe6]">Type / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {DEFAULT_LANDED_COST_CATEGORIES.map((c) => (
                    <tr key={c.id}>
                      <td className="p-2.5">
                        <div className="font-bold text-[#171c18]">{c.label}</div>
                        <div className="text-[10px] text-[#717a6d]">{c.description}</div>
                      </td>
                      <td className="p-2.5">{EXPENSE_GROUP_LABELS[c.group]}</td>
                      <td className="p-2.5">{ALLOCATION_METHOD_LABELS[c.defaultAllocationMethod]}</td>
                      <td className="p-2.5 text-right text-[10px] font-bold text-[#717a6d]">
                        Built-in
                      </td>
                    </tr>
                  ))}
                  {customCategories.map((c) => (
                    <tr key={c.id} className={c.active ? '' : 'opacity-60'}>
                      <td className="p-2.5">
                        <div className="font-bold text-[#171c18]">{c.label}</div>
                        {c.description && (
                          <div className="text-[10px] text-[#717a6d]">{c.description}</div>
                        )}
                      </td>
                      <td className="p-2.5">{EXPENSE_GROUP_LABELS[c.group]}</td>
                      <td className="p-2.5">{ALLOCATION_METHOD_LABELS[c.defaultAllocationMethod]}</td>
                      <td className="p-2.5 text-right">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleCategory(c)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                              c.active
                                ? 'border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40'
                                : 'border-[#a5d6a7] text-[#1b5e20] hover:bg-[#e8f5e9]'
                            }`}
                          >
                            {c.active ? 'Deactivate' : 'Activate'}
                          </button>
                        ) : (
                          <span className="text-[10px] font-bold text-[#1b5e20]">
                            Custom ({c.active ? 'Active' : 'Inactive'})
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-3 h-fit">
            <h3 className="text-sm font-extrabold text-[#171c18]">Add Custom Cost Category</h3>
            {canCreate ? (
              <form onSubmit={(e) => void handleCreateCategory(e)} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[#4a554a] mb-1">Group</label>
                  <select
                    value={catGroup}
                    onChange={(e) => setCatGroup(e.target.value as LandedCostExpenseGroup)}
                    className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
                  >
                    <option value="international">International Costs</option>
                    <option value="import">Import Costs</option>
                    <option value="local">Local Costs</option>
                    <option value="custom">Custom Categories</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#4a554a] mb-1">Label *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={catLabel}
                    onChange={(e) => setCatLabel(e.target.value)}
                    placeholder="e.g. Cold-Chain Packaging Fee"
                    className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#4a554a] mb-1">Description</label>
                  <input
                    type="text"
                    maxLength={240}
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="Optional note…"
                    className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#4a554a] mb-1">
                    Default Allocation Method
                  </label>
                  <select
                    value={catMethod}
                    onChange={(e) => setCatMethod(e.target.value as LandedCostAllocationMethod)}
                    className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
                  >
                    {Object.entries(ALLOCATION_METHOD_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={savingCat || catLabel.trim().length < 2}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  {savingCat ? 'Saving…' : 'Create Category'}
                </button>
              </form>
            ) : (
              <p className="text-xs text-[#717a6d]">
                Creating custom cost categories requires Landed Cost Create permission.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <LandedCostReportsPanel shipments={shipments} canExport={canExport} />
      )}
    </div>
  );
}
