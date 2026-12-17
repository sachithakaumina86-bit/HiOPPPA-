'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Edit3,
  Eye,
  PackageCheck,
  Plus,
  Power,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  downloadPackagingCsv,
  togglePackagingMaterialStatusApi,
} from '@/lib/packaging-service';
import {
  formatPackagingQuantity,
  getPackagingStockHealth,
} from '@/lib/packaging-validation';
import {
  PackagingCategoryRecord,
  PackagingMaterialRecord,
} from '@/lib/types';
import {
  formatLkr,
  StockHealthLabel,
} from './PackagingShared';

type SortField = 'updatedAt' | 'name' | 'sku' | 'currentStock' | 'totalInventoryValueLkr';

export function PackagingCataloguePanel({
  materials,
  categories,
  currencySymbol,
  mode,
  canCreate,
  canEdit,
  canExport,
  onSelectMaterial,
  onOpenAddMaterial,
  onOpenEditMaterial,
  onReceiveStock,
  onAdjustStock,
  onActionFeedback,
}: {
  materials: PackagingMaterialRecord[];
  categories: PackagingCategoryRecord[];
  currencySymbol: string;
  mode: 'catalogue' | 'reorder';
  canCreate: boolean;
  canEdit: boolean;
  canExport: boolean;
  onSelectMaterial: (material: PackagingMaterialRecord) => void;
  onOpenAddMaterial: () => void;
  onOpenEditMaterial: (material: PackagingMaterialRecord) => void;
  onReceiveStock: (material: PackagingMaterialRecord) => void;
  onAdjustStock: (material: PackagingMaterialRecord) => void;
  onActionFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    mode === 'reorder' ? 'active' : 'all'
  );
  const [healthFilter, setHealthFilter] = useState<
    'all' | 'healthy' | 'low' | 'critical' | 'out_of_stock'
  >('all');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = materials.filter((mat) => {
      const health = getPackagingStockHealth(mat);
      if (mode === 'reorder') {
        if (mat.status !== 'active') return false;
        if (health === 'healthy') return false;
      }
      if (statusFilter !== 'all' && mat.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && mat.categoryId !== categoryFilter) return false;
      if (healthFilter !== 'all' && health !== healthFilter) return false;
      if (!q) return true;
      return (
        mat.name.toLowerCase().includes(q) ||
        mat.sku.toLowerCase().includes(q) ||
        mat.categoryName.toLowerCase().includes(q) ||
        mat.storageLocation.toLowerCase().includes(q) ||
        (mat.supplierName || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortField === 'sku') cmp = a.sku.localeCompare(b.sku);
      else if (sortField === 'currentStock') cmp = a.currentStock - b.currentStock;
      else if (sortField === 'totalInventoryValueLkr') {
        cmp = a.totalInventoryValueLkr - b.totalInventoryValueLkr;
      } else {
        cmp = (a.updatedAt || '').localeCompare(b.updatedAt || '');
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [materials, search, categoryFilter, statusFilter, healthFilter, sortField, sortAsc, mode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name' || field === 'sku');
    }
    setPage(1);
  };

  const handleToggleStatus = async (mat: PackagingMaterialRecord) => {
    const nextStatus = mat.status === 'active' ? 'inactive' : 'active';
    setTogglingId(mat.id);
    try {
      await togglePackagingMaterialStatusApi(mat.id, nextStatus);
      onActionFeedback(
        `${nextStatus === 'active' ? 'Activated' : 'Deactivated'} "${mat.name}" (${mat.sku}).`
      );
    } catch (err) {
      onActionFeedback(
        err instanceof Error ? err.message : 'Unable to update material status.',
        true
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Material Name',
      'Category',
      'Unit',
      'Current Stock',
      'Minimum Stock',
      'Reorder Level',
      'Target Max Stock',
      'Weighted Unit Cost (LKR)',
      'Inventory Value (LKR)',
      'Supplier',
      'Storage Location',
      'Status',
    ];
    const rows = filtered.map((m) => [
      m.sku,
      m.name,
      m.categoryName,
      m.unit,
      m.currentStock,
      m.minimumStock,
      m.reorderLevel,
      m.targetMaxStock ?? '',
      m.unitCostLkr.toFixed(2),
      m.totalInventoryValueLkr.toFixed(2),
      m.supplierName || '',
      m.storageLocation,
      m.status,
    ]);
    downloadPackagingCsv(
      `hi-oppa-packaging-${mode}-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111811]">
              {mode === 'reorder'
                ? 'Low Stock & Reorder Attention Queue'
                : 'Packaging Materials Catalogue'}
            </h3>
            <p className="text-xs text-[#5c685c]">
              {mode === 'reorder'
                ? 'Active materials at or below their Reorder Level requiring replenishment.'
                : `Showing ${filtered.length} of ${materials.length} registered packaging materials.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canExport && filtered.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#cfd8cf] text-xs font-semibold text-[#111811] hover:bg-[#f5f7f5]"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            {canCreate && mode === 'catalogue' && (
              <button
                type="button"
                onClick={onOpenAddMaterial}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
              >
                <Plus className="w-4 h-4" />
                Add Material
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#5c685c] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by SKU, material name, location, supplier..."
              className="w-full rounded-lg border border-[#cfd8cf] pl-9 pr-3 py-2 text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-xs text-[#111811]"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={healthFilter}
            onChange={(e) => {
              setHealthFilter(e.target.value as typeof healthFilter);
              setPage(1);
            }}
            className="rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-xs text-[#111811]"
          >
            <option value="all">All Stock Levels</option>
            {mode === 'catalogue' && <option value="healthy">Healthy Stock</option>}
            <option value="low">Low Stock (&le; Reorder)</option>
            <option value="critical">Critical (&le; Minimum)</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>

          {mode === 'catalogue' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as typeof statusFilter);
                setPage(1);
              }}
              className="rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-xs text-[#111811]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f8faf8] border-b border-[#e6ebe6] text-[#5c685c] font-semibold">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('sku')}
                    className="inline-flex items-center gap-1 hover:text-[#111811]"
                  >
                    SKU / Material
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('currentStock')}
                    className="inline-flex items-center gap-1 hover:text-[#111811]"
                  >
                    Current Balance
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">Min / Reorder</th>
                {mode === 'reorder' ? (
                  <th className="py-3 px-3 text-right">Suggested Order Qty</th>
                ) : (
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('totalInventoryValueLkr')}
                      className="inline-flex items-center gap-1 hover:text-[#111811]"
                    >
                      Unit Cost &amp; Value
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                )}
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2ee]">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#5c685c]">
                    {mode === 'reorder'
                      ? 'No materials currently below their Reorder Level.'
                      : 'No packaging materials match the current search or filter criteria.'}
                  </td>
                </tr>
              ) : (
                pageRows.map((mat) => {
                  const targetQty = mat.targetMaxStock || mat.reorderLevel;
                  const deficit = Math.max(0, targetQty - mat.currentStock);

                  return (
                    <tr key={mat.id} className="hover:bg-[#fafcfa] transition-colors">
                      <td className="py-3 px-4 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => onSelectMaterial(mat)}
                          className="font-semibold text-[#111811] hover:text-[#1b5e20] text-left block truncate"
                        >
                          {mat.name}
                        </button>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#5c685c]">
                          <span className="font-mono text-[#1b5e20]">{mat.sku}</span>
                          <span>&middot;</span>
                          <span className="truncate">{mat.storageLocation}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-[#4a564a]">
                        <div>{mat.categoryName}</div>
                        {mat.supplierName && (
                          <div className="text-[11px] text-[#5c685c] truncate max-w-[140px]">
                            {mat.supplierName}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-bold text-[#111811] tabular-nums">
                        {formatPackagingQuantity(mat.currentStock, mat.unit)}
                      </td>

                      <td className="py-3 px-3 text-right tabular-nums text-[#5c685c]">
                        <div>Min: {formatPackagingQuantity(mat.minimumStock, mat.unit)}</div>
                        <div>Reorder: {formatPackagingQuantity(mat.reorderLevel, mat.unit)}</div>
                      </td>

                      {mode === 'reorder' ? (
                        <td className="py-3 px-3 text-right tabular-nums">
                          <span className="font-bold text-[#1b5e20]">
                            +{formatPackagingQuantity(deficit, mat.unit)}
                          </span>
                          <div className="text-[11px] text-[#5c685c]">
                            Target: {formatPackagingQuantity(targetQty, mat.unit)}
                          </div>
                        </td>
                      ) : (
                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-semibold text-[#111811]">
                            {formatLkr(mat.totalInventoryValueLkr, currencySymbol)}
                          </div>
                          <div className="text-[11px] text-[#5c685c]">
                            {formatLkr(mat.unitCostLkr, currencySymbol)}/{mat.unit}
                          </div>
                        </td>
                      )}

                      <td className="py-3 px-3">
                        <StockHealthLabel material={mat} />
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectMaterial(mat)}
                            title="View Details"
                            className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#111811] hover:bg-[#f5f7f5]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {(canCreate || canEdit) && mat.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => onReceiveStock(mat)}
                              title="Receive Stock"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#eef5ee] text-[#1b5e20] font-semibold hover:bg-[#dfeee0]"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Receive
                            </button>
                          )}

                          {canEdit && mat.status === 'active' && mode === 'catalogue' && (
                            <button
                              type="button"
                              onClick={() => onAdjustStock(mat)}
                              title="Adjust Stock"
                              className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#111811] hover:bg-[#f5f7f5]"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canEdit && mode === 'catalogue' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenEditMaterial(mat)}
                                title="Edit Material"
                                className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#111811] hover:bg-[#f5f7f5]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={togglingId === mat.id}
                                onClick={() => handleToggleStatus(mat)}
                                title={mat.status === 'active' ? 'Deactivate' : 'Activate'}
                                className="p-1.5 rounded-lg border border-[#e6ebe6] text-[#5c685c] hover:text-[#111811] hover:bg-[#f5f7f5] disabled:opacity-50"
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                            </>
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

        {filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-[#e6ebe6] bg-[#fafbfa] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5c685c]">
            <div className="flex items-center gap-2">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} total)
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-[#cfd8cf] bg-white px-2 py-1 text-xs text-[#111811]"
              >
                <option value={10}>10 / page</option>
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[#cfd8cf] bg-white text-[#111811] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[#cfd8cf] bg-white text-[#111811] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
