'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Edit3,
  Layers,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  createPackagingMaterialApi,
  updatePackagingMaterialApi,
} from '@/lib/packaging-service';
import {
  formatPackagingQuantity,
  getPackagingStockHealth,
  getPackagingUnitMeta,
  PACKAGING_MOVEMENT_LABELS,
  PACKAGING_UNITS,
  reconcileMaterialBalance,
  roundCurrencyLkr,
  validatePackagingMaterialInput,
} from '@/lib/packaging-validation';
import {
  PackagingCategoryRecord,
  PackagingMaterialRecord,
  PackagingMaterialStatus,
  PackagingMovementRecord,
  PackagingMovementType,
  PackagingUnit,
  SupplierRecord,
} from '@/lib/types';

export function formatLkr(amount: number, currencySymbol = 'Rs.'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currencySymbol} ${safe.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTimestamp(ts?: string): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StockHealthLabel({
  material,
}: {
  material: Pick<PackagingMaterialRecord, 'currentStock' | 'minimumStock' | 'reorderLevel' | 'status'>;
}) {
  if (material.status === 'inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5c685c] bg-[#f1f4f1] border border-[#dce3dc] px-2 py-0.5 rounded">
        <span className="w-1.5 h-1.5 rounded-full bg-[#8a968a]" />
        Inactive
      </span>
    );
  }
  const health = getPackagingStockHealth(material);
  if (health === 'out_of_stock') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] px-2 py-0.5 rounded">
        <span className="w-1.5 h-1.5 rounded-full bg-[#dc2626]" />
        Out of Stock
      </span>
    );
  }
  if (health === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9a3412] bg-[#fff7ed] border border-[#fed7aa] px-2 py-0.5 rounded">
        <span className="w-1.5 h-1.5 rounded-full bg-[#ea580c]" />
        Critical (&le; Min)
      </span>
    );
  }
  if (health === 'low') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#854d0e] bg-[#fefce8] border border-[#fde68a] px-2 py-0.5 rounded">
        <span className="w-1.5 h-1.5 rounded-full bg-[#ca8a04]" />
        Low Stock
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b5e20] bg-[#eef5ee] border border-[#cfe0cf] px-2 py-0.5 rounded">
      <span className="w-1.5 h-1.5 rounded-full bg-[#2e7d32]" />
      Healthy
    </span>
  );
}

export function MovementTypeTag({ type }: { type: PackagingMovementType }) {
  const label = PACKAGING_MOVEMENT_LABELS[type] || type;
  const isInbound =
    type === 'opening_stock' ||
    type === 'stock_receive' ||
    type === 'increase_adjustment' ||
    type === 'packaging_consumption_reversal';
  const isDamage = type === 'damaged_material' || type === 'expired_unusable';

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded border ${
        isInbound
          ? 'text-[#1b5e20] bg-[#eef5ee] border-[#cfe0cf]'
          : isDamage
            ? 'text-[#991b1b] bg-[#fef2f2] border-[#fecaca]'
            : 'text-[#854d0e] bg-[#fefce8] border-[#fde68a]'
      }`}
    >
      {isInbound ? (
        <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <ArrowDownCircle className="w-3.5 h-3.5 shrink-0" />
      )}
      {label}
    </span>
  );
}

export function MaterialFormModal({
  mode,
  initialMaterial,
  categories,
  suppliers,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initialMaterial?: PackagingMaterialRecord | null;
  categories: PackagingCategoryRecord[];
  suppliers: SupplierRecord[];
  onClose: () => void;
  onSaved: (message: string, material: PackagingMaterialRecord) => void;
}) {
  const activeCategories = useMemo(
    () => categories.filter((c) => c.active || c.id === initialMaterial?.categoryId),
    [categories, initialMaterial?.categoryId]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.status === 'active' || s.id === initialMaterial?.supplierId),
    [suppliers, initialMaterial?.supplierId]
  );

  const [name, setName] = useState(initialMaterial?.name || '');
  const [sku, setSku] = useState(initialMaterial?.sku || '');
  const [categoryId, setCategoryId] = useState(
    initialMaterial?.categoryId || activeCategories[0]?.id || ''
  );
  const [description, setDescription] = useState(initialMaterial?.description || '');
  const [unit, setUnit] = useState<PackagingUnit>(initialMaterial?.unit || 'pieces');
  const [openingStock, setOpeningStock] = useState<string>(
    mode === 'create' ? '0' : String(initialMaterial?.openingStock ?? 0)
  );
  const [minimumStock, setMinimumStock] = useState<string>(
    String(initialMaterial?.minimumStock ?? 10)
  );
  const [reorderLevel, setReorderLevel] = useState<string>(
    String(initialMaterial?.reorderLevel ?? 25)
  );
  const [targetMaxStock, setTargetMaxStock] = useState<string>(
    initialMaterial?.targetMaxStock !== undefined ? String(initialMaterial.targetMaxStock) : ''
  );
  const [unitCostLkr, setUnitCostLkr] = useState<string>(
    String(initialMaterial?.unitCostLkr ?? 0)
  );
  const [supplierId, setSupplierId] = useState<string>(initialMaterial?.supplierId || '');
  const [storageLocation, setStorageLocation] = useState<string>(
    initialMaterial?.storageLocation || 'Matara Main Packaging Store'
  );
  const [notes, setNotes] = useState<string>(initialMaterial?.notes || '');
  const [status, setStatus] = useState<PackagingMaterialStatus>(
    initialMaterial?.status || 'active'
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const unitMeta = getPackagingUnitMeta(unit);

  const previewOpeningValue = useMemo(() => {
    const qty = Number(openingStock || 0);
    const cost = Number(unitCostLkr || 0);
    if (!Number.isFinite(qty) || !Number.isFinite(cost) || qty < 0 || cost < 0) return 0;
    return roundCurrencyLkr(qty * cost);
  }, [openingStock, unitCostLkr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const payload = {
      name,
      sku,
      categoryId,
      description,
      unit,
      openingStock: mode === 'create' ? Number(openingStock) : undefined,
      minimumStock: Number(minimumStock),
      reorderLevel: Number(reorderLevel),
      targetMaxStock: targetMaxStock.trim() ? Number(targetMaxStock) : null,
      unitCostLkr: Number(unitCostLkr),
      supplierId: supplierId || undefined,
      storageLocation,
      notes,
      status,
    };

    const clientCheck = validatePackagingMaterialInput(payload, { isEdit: mode === 'edit' });
    if (!clientCheck.ok) {
      setFormError(clientCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'create') {
        const res = await createPackagingMaterialApi(payload);
        onSaved(
          `Created packaging material "${res.material.name}" (${res.material.sku}).`,
          res.material
        );
      } else if (initialMaterial) {
        const res = await updatePackagingMaterialApi(initialMaterial.id, payload);
        onSaved(
          `Updated packaging material "${res.material.name}" (${res.material.sku}).`,
          res.material
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save packaging material.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-white border border-[#dce3dc] shadow-xl my-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e6ebe6]">
          <div>
            <h3 className="text-base font-bold text-[#111811]">
              {mode === 'create'
                ? 'Add Packaging Material'
                : `Edit Packaging Material — ${initialMaterial?.sku}`}
            </h3>
            <p className="text-xs text-[#5c685c] mt-0.5">
              {mode === 'create'
                ? 'Register a packaging consumable SKU with unit discipline and opening balance.'
                : 'Update metadata, thresholds, supplier, and storage location. Stock balances change only via Stock Receiving or Adjustments.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5c685c] hover:bg-[#f5f7f5]"
            aria-label="Close material form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Material Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., HI OPPA Branded Corrugated Box (Small)"
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Material Code / SKU *
              </label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="e.g., PKG-BOX-S01"
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm font-mono uppercase text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Category *
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              >
                <option value="">Select category</option>
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {!cat.active ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Unit of Measurement *
              </label>
              <select
                value={unit}
                disabled={mode === 'edit'}
                onChange={(e) => setUnit(e.target.value as PackagingUnit)}
                className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] disabled:bg-[#f5f7f5] disabled:text-[#5c685c] focus:outline-none focus:border-[#1b5e20]"
              >
                {PACKAGING_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#5c685c] mt-1">
                {mode === 'edit'
                  ? 'Locked after creation so historical movement balances remain exact.'
                  : unitMeta.allowDecimals
                    ? 'Supports up to 3 decimal places.'
                    : 'Whole integers only (no fractional quantities).'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#eef2ee]">
            {mode === 'create' ? (
              <div>
                <label className="block text-xs font-semibold text-[#111811] mb-1">
                  Opening Stock
                </label>
                <input
                  type="number"
                  min={0}
                  step={unitMeta.allowDecimals ? '0.001' : '1'}
                  value={openingStock}
                  onChange={(e) => setOpeningStock(e.target.value)}
                  className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#5c685c] mb-1">
                  Current Stock (Locked)
                </label>
                <div className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-sm font-semibold tabular-nums text-[#111811]">
                  {formatPackagingQuantity(initialMaterial?.currentStock ?? 0, unit)}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Minimum Stock *
              </label>
              <input
                type="number"
                min={0}
                step={unitMeta.allowDecimals ? '0.001' : '1'}
                required
                value={minimumStock}
                onChange={(e) => setMinimumStock(e.target.value)}
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Reorder Level *
              </label>
              <input
                type="number"
                min={0}
                step={unitMeta.allowDecimals ? '0.001' : '1'}
                required
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Target Max Stock
              </label>
              <input
                type="number"
                min={0}
                step={unitMeta.allowDecimals ? '0.001' : '1'}
                value={targetMaxStock}
                onChange={(e) => setTargetMaxStock(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#eef2ee]">
            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                {mode === 'create' ? 'Initial Unit Cost (LKR) *' : 'Current Weighted Unit Cost'}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={mode === 'edit'}
                required
                value={unitCostLkr}
                onChange={(e) => setUnitCostLkr(e.target.value)}
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums disabled:bg-[#f5f7f5] disabled:text-[#5c685c] focus:outline-none focus:border-[#1b5e20]"
              />
              {mode === 'create' && (
                <p className="text-[11px] text-[#5c685c] mt-1 tabular-nums">
                  Opening Value: {formatLkr(previewOpeningValue)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Preferred Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              >
                <option value="">No supplier assigned</option>
                {activeSuppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PackagingMaterialStatus)}
                className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Storage Location *
            </label>
            <input
              type="text"
              required
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="e.g., Matara Main Packaging Store — Rack A2"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Description / Dimensions
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., 20x15x10cm 3-ply kraft corrugated box"
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Internal Handling Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keep dry; reorder 2 weeks prior to festive peak"
                className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#e6ebe6]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg border border-[#cfd8cf] text-sm font-medium text-[#111811] hover:bg-[#f5f7f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-sm font-semibold hover:bg-[#144718] disabled:opacity-60"
            >
              {submitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Create Material'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MaterialDetailDrawer({
  material,
  movements,
  canEdit,
  canCreate,
  currencySymbol,
  onClose,
  onEdit,
  onReceive,
  onAdjust,
}: {
  material: PackagingMaterialRecord;
  movements: PackagingMovementRecord[];
  canEdit: boolean;
  canCreate: boolean;
  currencySymbol: string;
  onClose: () => void;
  onEdit: (material: PackagingMaterialRecord) => void;
  onReceive: (material: PackagingMaterialRecord) => void;
  onAdjust: (material: PackagingMaterialRecord) => void;
}) {
  const materialMovements = useMemo(
    () => movements.filter((m) => m.materialId === material.id),
    [movements, material.id]
  );

  const reconciliation = useMemo(
    () => reconcileMaterialBalance(materialMovements, material.unit),
    [materialMovements, material.unit]
  );

  const isReconciled =
    Math.abs(reconciliation.netBalance - material.currentStock) < 0.001;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="w-full max-w-2xl bg-white h-full border-l border-[#dce3dc] flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-[#1b5e20] bg-[#eef5ee] px-2 py-0.5 rounded">
                {material.sku}
              </span>
              <StockHealthLabel material={material} />
            </div>
            <h3 className="text-lg font-bold text-[#111811] mt-1.5 truncate">
              {material.name}
            </h3>
            <p className="text-xs text-[#5c685c] mt-0.5">
              Category: <span className="font-medium text-[#111811]">{material.categoryName}</span> &middot; Unit:{' '}
              <span className="font-medium text-[#111811]">
                {getPackagingUnitMeta(material.unit).label}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5c685c] hover:bg-[#f5f7f5]"
            aria-label="Close material details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {(canCreate || canEdit) && (
            <div className="flex flex-wrap gap-2">
              {(canCreate || canEdit) && material.status === 'active' && (
                <button
                  type="button"
                  onClick={() => onReceive(material)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
                >
                  <PackageCheck className="w-4 h-4" />
                  Receive Stock
                </button>
              )}
              {canEdit && material.status === 'active' && (
                <button
                  type="button"
                  onClick={() => onAdjust(material)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1b5e20] text-[#1b5e20] text-xs font-semibold hover:bg-[#eef5ee]"
                >
                  <Layers className="w-4 h-4" />
                  Adjust Stock
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(material)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#cfd8cf] text-[#111811] text-xs font-semibold hover:bg-[#f5f7f5]"
                >
                  <Edit3 className="w-4 h-4" />
                  Edit Metadata
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[#e6ebe6] bg-[#f8faf8] p-3">
              <p className="text-[11px] font-medium text-[#5c685c]">Current Balance</p>
              <p className="text-lg font-bold text-[#111811] tabular-nums mt-1">
                {formatPackagingQuantity(material.currentStock, material.unit)}
              </p>
            </div>
            <div className="rounded-lg border border-[#e6ebe6] bg-white p-3">
              <p className="text-[11px] font-medium text-[#5c685c]">Weighted Avg Cost</p>
              <p className="text-base font-bold text-[#111811] tabular-nums mt-1">
                {formatLkr(material.unitCostLkr, currencySymbol)}
              </p>
              <p className="text-[10px] text-[#5c685c]">per {getPackagingUnitMeta(material.unit).shortLabel}</p>
            </div>
            <div className="rounded-lg border border-[#e6ebe6] bg-white p-3">
              <p className="text-[11px] font-medium text-[#5c685c]">Total Asset Value</p>
              <p className="text-base font-bold text-[#1b5e20] tabular-nums mt-1">
                {formatLkr(material.totalInventoryValueLkr, currencySymbol)}
              </p>
            </div>
            <div className="rounded-lg border border-[#e6ebe6] bg-white p-3">
              <p className="text-[11px] font-medium text-[#5c685c]">Opening Stock</p>
              <p className="text-base font-semibold text-[#111811] tabular-nums mt-1">
                {formatPackagingQuantity(material.openingStock, material.unit)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Minimum Stock</span>
                <span className="font-semibold text-[#111811] tabular-nums">
                  {formatPackagingQuantity(material.minimumStock, material.unit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Reorder Level</span>
                <span className="font-semibold text-[#111811] tabular-nums">
                  {formatPackagingQuantity(material.reorderLevel, material.unit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Target Max Stock</span>
                <span className="font-semibold text-[#111811] tabular-nums">
                  {material.targetMaxStock !== undefined
                    ? formatPackagingQuantity(material.targetMaxStock, material.unit)
                    : 'Not set'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <Truck className="w-3.5 h-3.5 text-[#5c685c] mt-0.5 shrink-0" />
                <div>
                  <span className="text-[#5c685c] block">Supplier Reference</span>
                  <span className="font-semibold text-[#111811]">
                    {material.supplierName || 'None linked'}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#5c685c] mt-0.5 shrink-0" />
                <div>
                  <span className="text-[#5c685c] block">Storage Location</span>
                  <span className="font-semibold text-[#111811]">{material.storageLocation}</span>
                </div>
              </div>
            </div>
          </div>

          {(material.description || material.notes) && (
            <div className="rounded-xl border border-[#e6ebe6] bg-[#fafbfa] p-4 space-y-2 text-xs">
              {material.description && (
                <div>
                  <span className="font-semibold text-[#111811]">Description: </span>
                  <span className="text-[#4a564a]">{material.description}</span>
                </div>
              )}
              {material.notes && (
                <div>
                  <span className="font-semibold text-[#111811]">Notes: </span>
                  <span className="text-[#4a564a]">{material.notes}</span>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[#e6ebe6] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-sm font-bold text-[#111811]">Ledger Reconciliation</h4>
                <p className="text-[11px] text-[#5c685c]">
                  Total In ({formatPackagingQuantity(reconciliation.totalIn, material.unit)}) &minus; Total Out (
                  {formatPackagingQuantity(reconciliation.totalOut, material.unit)}) ={' '}
                  <span className="font-semibold text-[#111811]">
                    {formatPackagingQuantity(reconciliation.netBalance, material.unit)}
                  </span>
                </p>
              </div>
              {materialMovements.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded border ${
                    isReconciled
                      ? 'text-[#1b5e20] bg-[#eef5ee] border-[#cfe0cf]'
                      : 'text-[#854d0e] bg-[#fefce8] border-[#fde68a]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isReconciled ? 'Balance Reconciled' : 'Partial History Window'}
                </span>
              )}
            </div>

            <div className="divide-y divide-[#eef2ee]">
              {materialMovements.length === 0 ? (
                <p className="text-xs text-[#5c685c] py-6 text-center">
                  No stock movements recorded yet for this material.
                </p>
              ) : (
                materialMovements.slice(0, 25).map((mov) => (
                  <div key={mov.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <MovementTypeTag type={mov.movementType} />
                        <span className="font-mono text-[11px] text-[#5c685c]">
                          {mov.movementNumber}
                        </span>
                      </div>
                      <p className="text-[#111811] mt-1">{mov.reason}</p>
                      <p className="text-[11px] text-[#5c685c] mt-0.5">
                        {mov.transactionDate} &middot; {mov.performedByEmail}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p
                        className={`font-bold ${
                          mov.quantityIn > 0 ? 'text-[#1b5e20]' : 'text-[#991b1b]'
                        }`}
                      >
                        {mov.quantityIn > 0
                          ? `+${formatPackagingQuantity(mov.quantityIn, mov.unitSnapshot)}`
                          : `-${formatPackagingQuantity(mov.quantityOut, mov.unitSnapshot)}`}
                      </p>
                      <p className="text-[11px] text-[#5c685c]">
                        Bal: {mov.previousBalance} &rarr; {mov.newBalance}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="text-[11px] text-[#5c685c] flex flex-wrap justify-between gap-2 pt-2 border-t border-[#e6ebe6]">
            <span>
              Created by {material.createdByEmail} ({formatTimestamp(material.createdAt)})
            </span>
            {material.updatedByEmail && (
              <span>
                Last updated by {material.updatedByEmail} ({formatTimestamp(material.updatedAt)})
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
