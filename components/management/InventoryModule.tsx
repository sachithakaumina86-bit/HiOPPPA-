'use client';

import React, { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Download,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  adjustInventoryStock,
  exportToSafeCsv,
  ManagementActor,
  syncInventoryFromProducts,
  updateInventoryItemMeta,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { getVariantSellingPriceLkr, hasVariationsEnabled } from '@/lib/variations';
import { InventoryItem, Product, StockMovement } from '@/lib/types';

function formatTimestamp(ts?: string): string {
  if (!ts) return 'Just now';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
}

export function InventoryModule({
  inventory,
  movements,
}: {
  inventory: InventoryItem[];
  movements: StockMovement[];
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const [tab, setTab] = useState<'stock' | 'movements'>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'healthy' | 'low_stock' | 'out_of_stock'>('all');
  const [syncing, setSyncing] = useState(false);

  // Stock Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<{
    inv?: InventoryItem;
    product?: Product;
  } | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [movType, setMovType] = useState<StockMovement['movementType']>('stock_in');
  const [qtyAmount, setQtyAmount] = useState(10);
  const [reason, setReason] = useState('Inbound batch restock');
  const [warehouse, setWarehouse] = useState('Matara Main Warehouse');
  const [reorderLevel, setReorderLevel] = useState(10);
  const [unitCostInput, setUnitCostInput] = useState(0);
  const [batchCode, setBatchCode] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Cost & Threshold Meta Modal
  const [metaTarget, setMetaTarget] = useState<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    currentStock: number;
    sellPrice: number;
    reorderLevel: number;
    unitCostLkr: number;
    warehouse: string;
    batchCode: string;
    expiryDate: string;
  } | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isOwner = role === 'owner';
  const canEdit = hasPermission('inventory', 'edit');
  const canExport = hasPermission('inventory', 'export');

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  const mergedStock = useMemo(() => {
    const invMap = new Map(inventory.map((i) => [i.productId || i.id, i]));
    const rows: {
      product?: Product;
      inv?: InventoryItem;
      id: string;
      name: string;
      sku: string;
      qty: number;
      reorder: number;
      unitCost: number;
      sellPrice: number;
      status: InventoryItem['status'];
      warehouse: string;
      batchCode: string;
    }[] = [];

    const seen = new Set<string>();
    for (const p of products) {
      const inv = invMap.get(p.id);
      seen.add(p.id);
      const qty = inv ? inv.currentStock : p.stockQuantity;
      const reorder = inv ? inv.reorderLevel : 10;
      const status: InventoryItem['status'] =
        qty <= 0 ? 'out_of_stock' : qty <= reorder ? 'low_stock' : 'healthy';
      rows.push({
        id: p.id,
        product: p,
        inv,
        name: p.name,
        sku: inv?.sku || p.sku,
        qty,
        reorder,
        unitCost: inv?.unitCostLkr ?? 0,
        sellPrice: p.priceLkr,
        status,
        warehouse: inv?.warehouseLocation || 'Matara Main Warehouse',
        batchCode: inv?.batchCode || p.lotCode,
      });
    }

    for (const inv of inventory) {
      const key = inv.productId || inv.id;
      if (!seen.has(key)) {
        rows.push({
          id: inv.id,
          inv,
          name: inv.productName,
          sku: inv.sku,
          qty: inv.currentStock,
          reorder: inv.reorderLevel,
          unitCost: inv.unitCostLkr || 0,
          sellPrice: inv.sellingPriceLkr,
          status: inv.status,
          warehouse: inv.warehouseLocation,
          batchCode: inv.batchCode || '',
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return {
      allRows: rows,
      filtered: rows.filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.sku.toLowerCase().includes(q) ||
          r.batchCode.toLowerCase().includes(q) ||
          (r.product?.variants || []).some(
            (v) => v.label.toLowerCase().includes(q) || (v.sku || '').toLowerCase().includes(q)
          )
        );
      }),
    };
  }, [inventory, products, searchQuery, statusFilter]);

  const inventoryStats = useMemo(() => {
    const all = mergedStock.allRows;
    const totalUnits = all.reduce((s, r) => s + Math.max(0, r.qty), 0);
    const lowStockCount = all.filter((r) => r.status === 'low_stock').length;
    const outOfStockCount = all.filter((r) => r.status === 'out_of_stock').length;
    const retailValue = all.reduce((s, r) => s + Math.max(0, r.qty) * r.sellPrice, 0);
    const verifiedCostBasis = all.reduce(
      (s, r) => s + (r.unitCost > 0 ? Math.max(0, r.qty) * r.unitCost : 0),
      0
    );
    const missingCostSkus = all.filter((r) => r.qty > 0 && r.unitCost <= 0).length;
    return {
      totalSkus: all.length,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      retailValue,
      verifiedCostBasis,
      missingCostSkus,
    };
  }, [mergedStock.allRows]);

  const handleSyncCatalog = async () => {
    if (!actor || !canEdit || syncing) return;
    setSyncing(true);
    setError(null);
    try {
      const added = await syncInventoryFromProducts(products, actor);
      setNotice(
        added > 0
          ? `Synced ${added} warehouse inventory records from the HI OPPA catalog.`
          : 'All catalog products already have warehouse inventory records.'
      );
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to sync catalog inventory.'));
    } finally {
      setSyncing(false);
    }
  };

  const openAdjustModal = (row: (typeof mergedStock.allRows)[number], presetVariantId?: string) => {
    setAdjustTarget({ inv: row.inv, product: row.product });
    const hasVars = Boolean(row.product && hasVariationsEnabled(row.product));
    const defaultVarId = hasVars && row.product
      ? presetVariantId ||
        row.product.variants.find((v) => v.active !== false)?.id ||
        row.product.variants[0]?.id ||
        ''
      : '';
    setSelectedVariantId(defaultVarId);
    setMovType('stock_in');
    setQtyAmount(10);
    setReason('Warehouse stock replenishment');
    setWarehouse(row.warehouse);
    setReorderLevel(row.reorder);
    setUnitCostInput(row.unitCost);
    setBatchCode(row.batchCode);
    setExpiryDate(row.inv?.expiryDate || '');
    setError(null);
  };

  const openMetaModal = (row: (typeof mergedStock.allRows)[number]) => {
    setMetaTarget({
      id: row.inv?.id || row.id,
      productId: row.product?.id || row.inv?.productId || row.id,
      sku: row.sku,
      productName: row.name,
      currentStock: row.qty,
      sellPrice: row.sellPrice,
      reorderLevel: row.reorder,
      unitCostLkr: row.unitCost,
      warehouse: row.warehouse,
      batchCode: row.batchCode,
      expiryDate: row.inv?.expiryDate || '',
    });
    setError(null);
  };

  const handleApplyAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !actor || !canEdit || savingAdjust) return;
    setSavingAdjust(true);
    setError(null);
    setNotice(null);

    const hasVars = Boolean(adjustTarget.product && hasVariationsEnabled(adjustTarget.product));
    const matchedVar =
      hasVars && adjustTarget.product
        ? adjustTarget.product.variants.find((v) => v.id === selectedVariantId)
        : undefined;
    if (hasVars && !matchedVar) {
      setError('Select the specific product variation whose stock should be adjusted.');
      setSavingAdjust(false);
      return;
    }

    const signedDelta =
      movType === 'stock_out'
        ? -Math.abs(qtyAmount)
        : movType === 'stock_in'
        ? Math.abs(qtyAmount)
        : qtyAmount;

    try {
      await adjustInventoryStock(
        {
          inventoryItem: adjustTarget.inv,
          product: adjustTarget.product,
          variantId: matchedVar?.id,
          variantLabel: matchedVar?.label,
          movementType: movType,
          quantityDelta: signedDelta,
          reason,
          warehouseLocation: warehouse,
          reorderLevel,
          unitCostLkr: Math.max(0, Math.round(unitCostInput)),
          batchCode,
          expiryDate,
        },
        actor
      );
      setNotice('Updated warehouse stock & synced product availability to storefront.');
      setAdjustTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to adjust stock quantity.'));
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaTarget || !actor || !canEdit || savingMeta) return;
    setSavingMeta(true);
    setError(null);
    setNotice(null);
    try {
      await updateInventoryItemMeta(
        {
          id: metaTarget.id,
          productId: metaTarget.productId,
          sku: metaTarget.sku,
          productName: metaTarget.productName,
          currentStock: metaTarget.currentStock,
          reorderLevel: metaTarget.reorderLevel,
          unitCostLkr: metaTarget.unitCostLkr,
          sellingPriceLkr: metaTarget.sellPrice,
          warehouseLocation: metaTarget.warehouse,
          batchCode: metaTarget.batchCode,
          expiryDate: metaTarget.expiryDate,
        },
        actor
      );
      setNotice(`Updated unit cost & threshold for "${metaTarget.productName}".`);
      setMetaTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update inventory details.'));
    } finally {
      setSavingMeta(false);
    }
  };

  const handleExportStock = () => {
    if (!canExport) return;
    const headers = isOwner
      ? ['SKU', 'Product', 'Stock Qty', 'Reorder Level', 'Unit Cost (LKR)', 'Selling Price (LKR)', 'Status', 'Warehouse', 'Batch']
      : ['SKU', 'Product', 'Stock Qty', 'Reorder Level', 'Selling Price (LKR)', 'Status', 'Warehouse', 'Batch'];
    const rows = mergedStock.filtered.map((r) =>
      isOwner
        ? [r.sku, r.name, r.qty, r.reorder, r.unitCost, r.sellPrice, r.status, r.warehouse, r.batchCode]
        : [r.sku, r.name, r.qty, r.reorder, r.sellPrice, r.status, r.warehouse, r.batchCode]
    );
    exportToSafeCsv(`hioppa-inventory-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inventory KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#4a554a]">Total SKUs</div>
          <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
            {inventoryStats.totalSkus}
          </div>
          <div className="text-[10px] text-[#717a6d]">
            {inventoryStats.totalUnits.toLocaleString()} total units
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#a5d6a7] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#1b5e20]">Low Stock Alerts</div>
          <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
            {inventoryStats.lowStockCount}
          </div>
          <div className="text-[10px] text-[#388e3c]">At or below reorder level</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#93000a]">Out of Stock</div>
          <div className="text-xl font-extrabold text-[#ba1a1a] tabular-nums">
            {inventoryStats.outOfStockCount}
          </div>
          <div className="text-[10px] text-[#717a6d]">Zero stock remaining</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
          <div className="text-[11px] font-bold uppercase text-[#4a554a]">Retail Value</div>
          <div className="text-lg font-extrabold text-[#1b5e20] tabular-nums">
            {currency} {inventoryStats.retailValue.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#717a6d]">At current selling prices</div>
        </div>
        {isOwner ? (
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
            <div className="text-[11px] font-bold uppercase text-[#4a554a]">Recorded Cost Basis</div>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {currency} {inventoryStats.verifiedCostBasis.toLocaleString()}
            </div>
            <div className="text-[10px] text-[#717a6d]">
              {inventoryStats.missingCostSkus > 0
                ? `${inventoryStats.missingCostSkus} SKU(s) cost not set`
                : 'All in-stock SKUs priced'}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs space-y-1">
            <div className="text-[11px] font-bold uppercase text-[#4a554a]">Recent Stock Updates</div>
            <div className="text-lg font-extrabold text-[#171c18] tabular-nums">
              {movements.length}
            </div>
            <div className="text-[10px] text-[#717a6d]">
              {movements[0]?.createdAt
                ? `Last: ${formatTimestamp(movements[0].createdAt)}`
                : 'Movement ledger entries'}
            </div>
          </div>
        )}
      </div>

      {/* Controls Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold ${
              tab === 'stock'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            Warehouse Stock ({mergedStock.filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold ${
              tab === 'movements'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            Stock Movement Ledger ({movements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'stock' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter SKU, product, batch..."
                  className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-52"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'all' | 'healthy' | 'low_stock' | 'out_of_stock'
                  )
                }
                className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Stock Levels</option>
                <option value="healthy">Healthy</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
              {canExport && (
                <button
                  type="button"
                  onClick={handleExportStock}
                  className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Export CSV</span>
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncCatalog()}
                  className="h-9 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>Sync Catalog SKUs</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {tab === 'stock' ? (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {mergedStock.filtered.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Boxes className="w-8 h-8 text-[#81c784] mx-auto" />
              <p className="text-sm font-bold text-[#171c18]">No inventory rows match</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">SKU / Batch</th>
                    <th className="py-3 px-4 font-extrabold">Product</th>
                    <th className="py-3 px-4 font-extrabold">In Stock</th>
                    <th className="py-3 px-4 font-extrabold">Reorder</th>
                    {isOwner && <th className="py-3 px-4 font-extrabold">Unit Cost</th>}
                    <th className="py-3 px-4 font-extrabold">Retail Price</th>
                    <th className="py-3 px-4 font-extrabold">Health</th>
                    <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {mergedStock.filtered.map((row) => {
                    const hasVars = Boolean(row.product && hasVariationsEnabled(row.product));
                    return (
                      <React.Fragment key={row.id}>
                        <tr className="hover:bg-[#f5f7f5]/60">
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold text-[#1b5e20]">{row.sku}</div>
                            <div className="text-[10px] text-[#717a6d]">{row.batchCode}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#171c18] flex flex-wrap items-center gap-1.5">
                              <span>{row.name}</span>
                              {hasVars && row.product && (
                                <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[9px] font-extrabold uppercase">
                                  {row.product.variants.length} variations
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#717a6d]">{row.warehouse}</div>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-sm tabular-nums">{row.qty}</td>
                          <td className="py-3 px-4 text-[#4a554a] tabular-nums">{row.reorder}</td>
                          {isOwner && (
                            <td className="py-3 px-4 tabular-nums">
                              {row.unitCost > 0 ? (
                                <span className="font-bold text-[#171c18]">
                                  {currency} {row.unitCost.toLocaleString()}
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#717a6d]">Cost not set</span>
                              )}
                            </td>
                          )}
                          <td className="py-3 px-4 font-bold text-[#171c18] tabular-nums">
                            {currency} {row.sellPrice.toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                row.status === 'out_of_stock'
                                  ? 'bg-[#ffdad6]/70 text-[#93000a]'
                                  : row.status === 'low_stock'
                                  ? 'bg-[#f0f7f0] text-[#1b5e20] border border-dashed border-[#388e3c]'
                                  : 'bg-[#e8f5e9] text-[#1b5e20]'
                              }`}
                            >
                              {row.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openMetaModal(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] font-bold text-[11px]"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{isOwner ? 'Cost' : 'Threshold'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAdjustModal(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] font-bold text-[11px]"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  <span>Stock</span>
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                        {hasVars && row.product && (
                          <tr className="bg-[#f5f7f5]/50">
                            <td colSpan={isOwner ? 8 : 7} className="py-2 px-4 pl-8">
                              <div className="flex flex-wrap gap-2">
                                {row.product.variants.map((v) => {
                                  const vPrice = getVariantSellingPriceLkr(row.product!, v);
                                  const vCost = row.inv?.variantCosts?.[v.id];
                                  return (
                                    <div
                                      key={v.id}
                                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] flex items-center gap-2 text-[11px]"
                                    >
                                      <span className="font-mono font-bold text-[#1b5e20]">
                                        {v.sku || row.sku}
                                      </span>
                                      <span className="font-bold text-[#171c18]">{v.label}</span>
                                      <span
                                        className={`font-extrabold tabular-nums ${
                                          v.stockQuantity <= 0
                                            ? 'text-[#ba1a1a]'
                                            : v.stockQuantity <= row.reorder
                                            ? 'text-[#388e3c]'
                                            : 'text-[#1b5e20]'
                                        }`}
                                      >
                                        ({v.stockQuantity} in stock)
                                      </span>
                                      <span className="text-[#4a554a] tabular-nums">
                                        {currency} {vPrice.toLocaleString()}
                                      </span>
                                      {isOwner && typeof vCost === 'number' && vCost > 0 && (
                                        <span className="text-[10px] text-[#717a6d] tabular-nums">
                                          Cost: {currency} {vCost.toLocaleString()}
                                        </span>
                                      )}
                                      {v.active === false && (
                                        <span className="text-[9px] font-bold uppercase text-[#ba1a1a]">
                                          Inactive
                                        </span>
                                      )}
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={() => openAdjustModal(row, v.id)}
                                          className="ml-1 px-1.5 py-0.5 rounded bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] text-[10px] font-bold"
                                        >
                                          Adjust
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {movements.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#4a554a]">
              No stock movements logged yet. Adjust any SKU to create an immutable stock ledger record.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Timestamp</th>
                    <th className="py-3 px-4 font-extrabold">SKU / Product</th>
                    <th className="py-3 px-4 font-extrabold">Type</th>
                    <th className="py-3 px-4 font-extrabold">Delta</th>
                    <th className="py-3 px-4 font-extrabold">Stock Before &rarr; After</th>
                    <th className="py-3 px-4 font-extrabold">Reason</th>
                    <th className="py-3 px-4 font-extrabold">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-4 text-[11px] text-[#717a6d] whitespace-nowrap">
                        {formatTimestamp(m.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#171c18]">{m.productName}</div>
                        <div className="text-[10px] font-mono text-[#717a6d]">{m.sku}</div>
                      </td>
                      <td className="py-3 px-4 uppercase text-[10px] font-bold text-[#1b5e20]">
                        {m.movementType.replace('_', ' ')}
                      </td>
                      <td
                        className={`py-3 px-4 font-extrabold tabular-nums ${
                          m.quantityDelta >= 0 ? 'text-[#1b5e20]' : 'text-[#ba1a1a]'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#4a554a]">
                        {m.previousStock} &rarr; <strong className="text-[#171c18]">{m.newStock}</strong>
                      </td>
                      <td className="py-3 px-4 text-[#4a554a]">{m.reason}</td>
                      <td className="py-3 px-4 text-[11px] text-[#717a6d]">{m.actorEmail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setAdjustTarget(null)} />
          <form
            onSubmit={handleApplyAdjustment}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">Adjust Stock Level</h3>
                <p className="text-xs text-[#4a554a]">
                  {adjustTarget.inv?.productName || adjustTarget.product?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1.5 rounded-lg text-[#4a554a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adjustTarget.product && hasVariationsEnabled(adjustTarget.product) && (
              <div className="text-xs">
                <label className="font-bold block mb-1 text-[#1b5e20]">
                  Target Product Variation *
                </label>
                <select
                  required
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#81c784] font-semibold"
                >
                  <option value="">-- Choose variation --</option>
                  {adjustTarget.product.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({v.sku || adjustTarget.product?.sku}) — {v.stockQuantity} in stock
                      {v.active === false ? ' [Inactive]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Movement Type</label>
                <select
                  value={movType}
                  onChange={(e) => setMovType(e.target.value as StockMovement['movementType'])}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="stock_in">Stock In (+)</option>
                  <option value="stock_out">Stock Out (-)</option>
                  <option value="adjustment">Signed Correction (+/-)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Quantity Units</label>
                <input
                  type="number"
                  required
                  value={qtyAmount}
                  onChange={(e) => setQtyAmount(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              {isOwner && (
                <div>
                  <label className="font-bold block mb-1">Unit Cost (LKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={unitCostInput}
                    onChange={(e) => setUnitCostInput(Number(e.target.value) || 0)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              )}
              <div>
                <label className="font-bold block mb-1">Reorder Alert Level</label>
                <input
                  type="number"
                  min={0}
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Warehouse Location</label>
                <input
                  value={warehouse}
                  onChange={(e) => setWarehouse(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Lot / Batch Code</label>
                <input
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Expiry Date (optional)</label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-bold block mb-1">Audit Reason *</label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdjust}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {savingAdjust ? 'Applying...' : 'Commit Stock Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unit Cost & Threshold Modal */}
      {metaTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMetaTarget(null)} />
          <form
            onSubmit={handleSaveMeta}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {isOwner ? 'Update Unit Cost & Threshold' : 'Update Warehouse & Reorder Threshold'}
                </h3>
                <p className="text-xs text-[#4a554a]">{metaTarget.productName}</p>
              </div>
              <button type="button" onClick={() => setMetaTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {isOwner && (
                <div>
                  <label className="font-bold block mb-1">Verified Unit Cost (LKR)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={metaTarget.unitCostLkr}
                    onChange={(e) =>
                      setMetaTarget((prev) =>
                        prev ? { ...prev, unitCostLkr: Number(e.target.value) || 0 } : null
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              )}
              <div>
                <label className="font-bold block mb-1">Reorder Alert Level</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={metaTarget.reorderLevel}
                  onChange={(e) =>
                    setMetaTarget((prev) =>
                      prev ? { ...prev, reorderLevel: Number(e.target.value) || 0 } : null
                    )
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Warehouse Location</label>
                <input
                  value={metaTarget.warehouse}
                  onChange={(e) =>
                    setMetaTarget((prev) => (prev ? { ...prev, warehouse: e.target.value } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Lot / Batch Code</label>
                <input
                  value={metaTarget.batchCode}
                  onChange={(e) =>
                    setMetaTarget((prev) => (prev ? { ...prev, batchCode: e.target.value } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMetaTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMeta}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase"
              >
                {savingMeta ? 'Saving...' : 'Save Metadata'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
