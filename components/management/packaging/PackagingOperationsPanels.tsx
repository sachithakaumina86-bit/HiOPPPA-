'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  adjustPackagingStockApi,
  generatePackagingIdempotencyKey,
  receivePackagingStockApi,
} from '@/lib/packaging-service';
import {
  computeReceivingValuation,
  formatPackagingQuantity,
  getPackagingUnitMeta,
  PACKAGING_ADJUSTMENT_TYPES,
  validateAndPlanStockAdjustment,
  validateStockReceivingInput,
} from '@/lib/packaging-validation';
import {
  PackagingAdjustmentType,
  PackagingMaterialRecord,
  SupplierRecord,
} from '@/lib/types';
import { formatLkr } from './PackagingShared';

export function PackagingStockReceivingPanel({
  materials,
  suppliers,
  initialMaterialId,
  currencySymbol,
  onCompleted,
}: {
  materials: PackagingMaterialRecord[];
  suppliers: SupplierRecord[];
  initialMaterialId?: string;
  currencySymbol: string;
  onCompleted: (msg: string, updatedMaterial: PackagingMaterialRecord) => void;
}) {
  const activeMaterials = useMemo(
    () => materials.filter((m) => m.status === 'active'),
    [materials]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.status === 'active'),
    [suppliers]
  );

  const [materialId, setMaterialId] = useState<string>(
    initialMaterialId && activeMaterials.some((m) => m.id === initialMaterialId)
      ? initialMaterialId
      : activeMaterials[0]?.id || ''
  );

  const selectedMaterial = useMemo(
    () => activeMaterials.find((m) => m.id === materialId) || null,
    [activeMaterials, materialId]
  );

  const [quantity, setQuantity] = useState('50');
  const [unitCostLkr, setUnitCostLkr] = useState<string>(
    selectedMaterial ? String(selectedMaterial.unitCostLkr) : '0'
  );
  const [supplierId, setSupplierId] = useState<string>(selectedMaterial?.supplierId || '');
  const [supplierReference, setSupplierReference] = useState('');
  const [receivedDate, setReceivedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [storageLocation, setStorageLocation] = useState<string>(
    selectedMaterial?.storageLocation || ''
  );
  const [notes, setNotes] = useState('');

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generatePackagingIdempotencyKey('rcv')
  );
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleMaterialChange = (nextId: string) => {
    setMaterialId(nextId);
    const nextMat = activeMaterials.find((m) => m.id === nextId);
    if (nextMat) {
      setUnitCostLkr(String(nextMat.unitCostLkr));
      setSupplierId(nextMat.supplierId || '');
      setStorageLocation(nextMat.storageLocation || '');
    }
    setConfirming(false);
    setError(null);
  };

  const preview = useMemo(() => {
    if (!selectedMaterial) return null;
    const qtyNum = Number(quantity);
    const costNum = Number(unitCostLkr);
    const check = validateStockReceivingInput(
      {
        materialId: selectedMaterial.id,
        quantity: qtyNum,
        unit: selectedMaterial.unit,
        unitCostLkr: costNum,
        supplierId: supplierId || undefined,
        supplierReference,
        receivedDate,
        storageLocation,
        notes,
        idempotencyKey,
      },
      selectedMaterial
    );
    if (!check.ok) {
      return { ok: false as const, error: check.error };
    }
    const valuation = computeReceivingValuation({
      previousStock: selectedMaterial.currentStock,
      previousUnitCostLkr: selectedMaterial.unitCostLkr,
      previousTotalValueLkr: selectedMaterial.totalInventoryValueLkr,
      receivedQty: check.value.quantity,
      receivedUnitCostLkr: check.value.unitCostLkr,
      unit: selectedMaterial.unit,
    });
    return { ok: true as const, valuation, validated: check.value };
  }, [
    selectedMaterial,
    quantity,
    unitCostLkr,
    supplierId,
    supplierReference,
    receivedDate,
    storageLocation,
    notes,
    idempotencyKey,
  ]);

  const handleRequestConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedMaterial) {
      setError('Select an active packaging material first.');
      return;
    }
    if (!preview || !preview.ok) {
      setError(preview?.error || 'Review receiving details.');
      return;
    }
    setConfirming(true);
  };

  const handleCommitReceive = async () => {
    if (!selectedMaterial || !preview || !preview.ok) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await receivePackagingStockApi(preview.validated);
      setIdempotencyKey(generatePackagingIdempotencyKey('rcv'));
      setConfirming(false);
      setSupplierReference('');
      setNotes('');
      onCompleted(
        `Received ${formatPackagingQuantity(
          res.movement.quantityIn,
          res.material.unit
        )} of "${res.material.name}". New balance: ${formatPackagingQuantity(
          res.material.currentStock,
          res.material.unit
        )}.`,
        res.material
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record stock receiving.');
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (activeMaterials.length === 0) {
    return (
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-8 text-center text-xs text-[#5c685c]">
        No active packaging materials are available. Add or activate a packaging material before receiving stock.
      </div>
    );
  }

  const unitMeta = selectedMaterial ? getPackagingUnitMeta(selectedMaterial.unit) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleRequestConfirm}
        className="lg:col-span-2 rounded-xl border border-[#e6ebe6] bg-white p-6 space-y-4"
      >
        <div>
          <h3 className="text-sm font-bold text-[#111811]">Record Inbound Packaging Stock</h3>
          <p className="text-xs text-[#5c685c] mt-0.5">
            Balances update atomically via server transaction using Weighted Average Cost valuation and append an immutable ledger entry.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Packaging Material *
            </label>
            <select
              value={materialId}
              onChange={(e) => handleMaterialChange(e.target.value)}
              className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            >
              {activeMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku} — {m.name} (Bal: {formatPackagingQuantity(m.currentStock, m.unit)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Received Quantity *
            </label>
            <input
              type="number"
              min={unitMeta?.allowDecimals ? '0.001' : '1'}
              step={unitMeta?.allowDecimals ? '0.001' : '1'}
              required
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5c685c] mb-1">
              Unit (Locked to Material)
            </label>
            <div className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-sm font-semibold text-[#111811]">
              {unitMeta?.label || '—'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Purchase Unit Cost ({currencySymbol}) *
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              required
              value={unitCostLkr}
              onChange={(e) => {
                setUnitCostLkr(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Received Date *
            </label>
            <input
              type="date"
              required
              value={receivedDate}
              onChange={(e) => {
                setReceivedDate(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Supplier
            </label>
            <select
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            >
              <option value="">No supplier / direct purchase</option>
              {activeSuppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.companyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Supplier Invoice / Ref #
            </label>
            <input
              type="text"
              value={supplierReference}
              onChange={(e) => {
                setSupplierReference(e.target.value);
                setConfirming(false);
              }}
              placeholder="e.g., SUP-INV-2026-041"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Storage Location *
            </label>
            <input
              type="text"
              required
              value={storageLocation}
              onChange={(e) => {
                setStorageLocation(e.target.value);
                setConfirming(false);
              }}
              placeholder="e.g., Matara Main Packaging Store — Bay B1"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Batch condition, delivery carrier, or packing remarks"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
          {!confirming ? (
            <button
              type="submit"
              disabled={!preview?.ok}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-50"
            >
              <PackageCheck className="w-4 h-4" />
              Review &amp; Confirm Receiving
            </button>
          ) : (
            <div className="w-full rounded-lg border border-[#cfe0cf] bg-[#eef5ee] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#1b5e20] font-medium">
                Confirm atomic receipt of{' '}
                <strong>
                  {preview?.ok && selectedMaterial
                    ? formatPackagingQuantity(preview.validated.quantity, selectedMaterial.unit)
                    : ''}
                </strong>{' '}
                into inventory?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirming(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#cfd8cf] bg-white text-xs font-semibold text-[#111811]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCommitReceive}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {submitting ? 'Recording...' : 'Confirm & Post Ledger'}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4 h-fit">
        <div className="flex items-center gap-2 text-xs font-bold text-[#111811]">
          <ShieldCheck className="w-4 h-4 text-[#1b5e20]" />
          <span>Transaction &amp; Valuation Preview</span>
        </div>

        {selectedMaterial && preview?.ok ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-[#e6ebe6] bg-[#fafbfa] p-3 space-y-2">
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Previous Stock</span>
                <span className="font-semibold tabular-nums">
                  {formatPackagingQuantity(preview.valuation.previousBalance, selectedMaterial.unit)}
                </span>
              </div>
              <div className="flex justify-between text-[#1b5e20]">
                <span>Inbound Addition</span>
                <span className="font-bold tabular-nums">
                  +{formatPackagingQuantity(preview.validated.quantity, selectedMaterial.unit)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#e6ebe6] text-sm">
                <span className="font-semibold text-[#111811]">New Stock Balance</span>
                <span className="font-bold text-[#111811] tabular-nums">
                  {formatPackagingQuantity(preview.valuation.newBalance, selectedMaterial.unit)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[#e6ebe6] bg-[#fafbfa] p-3 space-y-2">
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Receipt Cost Total</span>
                <span className="font-semibold tabular-nums">
                  {formatLkr(preview.valuation.movementTotalValueLkr, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5c685c]">Previous Unit Cost</span>
                <span className="tabular-nums">
                  {formatLkr(selectedMaterial.unitCostLkr, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-[#111811]">New Weighted Avg Cost</span>
                <span className="font-bold text-[#1b5e20] tabular-nums">
                  {formatLkr(preview.valuation.newUnitCostLkr, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#e6ebe6]">
                <span className="font-semibold text-[#111811]">New Total Value</span>
                <span className="font-bold text-[#111811] tabular-nums">
                  {formatLkr(preview.valuation.newTotalInventoryValueLkr, currencySymbol)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#5c685c]">
            {preview && !preview.ok
              ? preview.error
              : 'Enter valid receiving quantities to preview updated stock and weighted average valuation.'}
          </p>
        )}
      </div>
    </div>
  );
}

export function PackagingStockAdjustmentPanel({
  materials,
  initialMaterialId,
  currencySymbol,
  onCompleted,
}: {
  materials: PackagingMaterialRecord[];
  initialMaterialId?: string;
  currencySymbol: string;
  onCompleted: (msg: string, updatedMaterial: PackagingMaterialRecord) => void;
}) {
  const activeMaterials = useMemo(
    () => materials.filter((m) => m.status === 'active'),
    [materials]
  );

  const [materialId, setMaterialId] = useState<string>(
    initialMaterialId && activeMaterials.some((m) => m.id === initialMaterialId)
      ? initialMaterialId
      : activeMaterials[0]?.id || ''
  );

  const selectedMaterial = useMemo(
    () => activeMaterials.find((m) => m.id === materialId) || null,
    [activeMaterials, materialId]
  );

  const [adjustmentType, setAdjustmentType] =
    useState<PackagingAdjustmentType>('physical_count_correction');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('decrease');
  const [quantity, setQuantity] = useState<string>(
    selectedMaterial ? String(selectedMaterial.currentStock) : '0'
  );
  const [adjustmentDate, setAdjustmentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [reason, setReason] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generatePackagingIdempotencyKey('adj')
  );
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleMaterialChange = (nextId: string) => {
    setMaterialId(nextId);
    const nextMat = activeMaterials.find((m) => m.id === nextId);
    if (nextMat && adjustmentType === 'physical_count_correction') {
      setQuantity(String(nextMat.currentStock));
    }
    setConfirming(false);
    setError(null);
  };

  const preview = useMemo(() => {
    if (!selectedMaterial) return null;
    return validateAndPlanStockAdjustment(
      {
        materialId: selectedMaterial.id,
        adjustmentType,
        direction: adjustmentType === 'other_adjustment' ? direction : undefined,
        quantity: Number(quantity),
        unit: selectedMaterial.unit,
        adjustmentDate,
        reason,
        referenceNumber,
        notes,
        idempotencyKey,
      },
      selectedMaterial
    );
  }, [
    selectedMaterial,
    adjustmentType,
    direction,
    quantity,
    adjustmentDate,
    reason,
    referenceNumber,
    notes,
    idempotencyKey,
  ]);

  const handleRequestConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedMaterial) {
      setError('Select an active packaging material first.');
      return;
    }
    if (!preview || !preview.ok) {
      setError(preview?.error || 'Please correct the adjustment fields.');
      return;
    }
    setConfirming(true);
  };

  const handleCommitAdjustment = async () => {
    if (!selectedMaterial || !preview || !preview.ok) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await adjustPackagingStockApi({
        materialId: selectedMaterial.id,
        adjustmentType,
        direction: adjustmentType === 'other_adjustment' ? direction : undefined,
        quantity: Number(quantity),
        unit: selectedMaterial.unit,
        adjustmentDate,
        reason,
        referenceNumber,
        notes,
        idempotencyKey,
      });
      setIdempotencyKey(generatePackagingIdempotencyKey('adj'));
      setConfirming(false);
      setReason('');
      setReferenceNumber('');
      setNotes('');
      onCompleted(
        `Stock adjustment posted for "${res.material.name}". New balance: ${formatPackagingQuantity(
          res.material.currentStock,
          res.material.unit
        )}.`,
        res.material
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply stock adjustment.');
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (activeMaterials.length === 0) {
    return (
      <div className="rounded-xl border border-[#e6ebe6] bg-white p-8 text-center text-xs text-[#5c685c]">
        No active packaging materials are available for stock adjustment.
      </div>
    );
  }

  const unitMeta = selectedMaterial ? getPackagingUnitMeta(selectedMaterial.unit) : null;
  const selectedAdjMeta = PACKAGING_ADJUSTMENT_TYPES.find((t) => t.value === adjustmentType);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleRequestConfirm}
        className="lg:col-span-2 rounded-xl border border-[#e6ebe6] bg-white p-6 space-y-4"
      >
        <div>
          <h3 className="text-sm font-bold text-[#111811]">Controlled Stock Adjustment</h3>
          <p className="text-xs text-[#5c685c] mt-0.5">
            Direct balance overwrites are disabled. Every adjustment requires a reason, prevents negative stock, and writes an immutable movement entry.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Packaging Material *
            </label>
            <select
              value={materialId}
              onChange={(e) => handleMaterialChange(e.target.value)}
              className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            >
              {activeMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku} — {m.name} (Current: {formatPackagingQuantity(m.currentStock, m.unit)})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Adjustment Type *
            </label>
            <select
              value={adjustmentType}
              onChange={(e) => {
                const nextType = e.target.value as PackagingAdjustmentType;
                setAdjustmentType(nextType);
                if (nextType === 'physical_count_correction' && selectedMaterial) {
                  setQuantity(String(selectedMaterial.currentStock));
                } else {
                  setQuantity('1');
                }
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] bg-white px-3 py-2 text-sm text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            >
              {PACKAGING_ADJUSTMENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            {selectedAdjMeta && (
              <p className="text-[11px] text-[#5c685c] mt-1">{selectedAdjMeta.description}</p>
            )}
          </div>

          {adjustmentType === 'other_adjustment' && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#111811] mb-1">
                Adjustment Direction *
              </label>
              <div className="flex gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111811]">
                  <input
                    type="radio"
                    checked={direction === 'increase'}
                    onChange={() => {
                      setDirection('increase');
                      setConfirming(false);
                    }}
                  />
                  Increase Stock (+)
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111811]">
                  <input
                    type="radio"
                    checked={direction === 'decrease'}
                    onChange={() => {
                      setDirection('decrease');
                      setConfirming(false);
                    }}
                  />
                  Decrease Stock (&minus;)
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              {adjustmentType === 'physical_count_correction'
                ? 'Counted Physical Stock *'
                : 'Adjustment Quantity *'}
            </label>
            <input
              type="number"
              min={
                adjustmentType === 'physical_count_correction'
                  ? 0
                  : unitMeta?.allowDecimals
                    ? '0.001'
                    : '1'
              }
              step={unitMeta?.allowDecimals ? '0.001' : '1'}
              required
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5c685c] mb-1">
              Unit (Locked to Material)
            </label>
            <div className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-sm font-semibold text-[#111811]">
              {unitMeta?.label || '—'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Adjustment Date *
            </label>
            <input
              type="date"
              required
              value={adjustmentDate}
              onChange={(e) => {
                setAdjustmentDate(e.target.value);
                setConfirming(false);
              }}
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Reference / Audit Memo #
            </label>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="e.g., STOCK-CHK-2026-Q4"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Reason for Adjustment * (Required)
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setConfirming(false);
              }}
              placeholder="e.g., Monthly physical stock count audit — 8 torn boxes removed"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Supporting Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional supervisor inspection remarks"
              className="w-full rounded-lg border border-[#cfd8cf] px-3 py-2 text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
          {!confirming ? (
            <button
              type="submit"
              disabled={!preview?.ok}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-50"
            >
              <SlidersHorizontal className="w-4 h-4" />
              Review &amp; Confirm Adjustment
            </button>
          ) : (
            <div className="w-full rounded-lg border border-[#cfe0cf] bg-[#eef5ee] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#1b5e20] font-medium">
                Confirm permanent stock adjustment from{' '}
                <strong>
                  {preview?.ok && selectedMaterial
                    ? formatPackagingQuantity(preview.value.previousBalance, selectedMaterial.unit)
                    : ''}
                </strong>{' '}
                to{' '}
                <strong>
                  {preview?.ok && selectedMaterial
                    ? formatPackagingQuantity(preview.value.newBalance, selectedMaterial.unit)
                    : ''}
                </strong>
                ?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirming(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#cfd8cf] bg-white text-xs font-semibold text-[#111811]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCommitAdjustment}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {submitting ? 'Applying...' : 'Confirm & Post Adjustment'}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-4 h-fit">
        <div className="flex items-center gap-2 text-xs font-bold text-[#111811]">
          <ShieldCheck className="w-4 h-4 text-[#1b5e20]" />
          <span>Balance Impact Preview</span>
        </div>

        {selectedMaterial && preview?.ok ? (
          <div className="rounded-lg border border-[#e6ebe6] bg-[#fafbfa] p-3.5 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5c685c]">Current Ledger Balance</span>
              <span className="font-semibold tabular-nums">
                {formatPackagingQuantity(preview.value.previousBalance, selectedMaterial.unit)}
              </span>
            </div>
            <div
              className={`flex justify-between font-bold tabular-nums ${
                preview.value.quantityIn > 0 ? 'text-[#1b5e20]' : 'text-[#991b1b]'
              }`}
            >
              <span>Adjustment Delta</span>
              <span>
                {preview.value.quantityIn > 0
                  ? `+${formatPackagingQuantity(preview.value.quantityIn, selectedMaterial.unit)}`
                  : `-${formatPackagingQuantity(preview.value.quantityOut, selectedMaterial.unit)}`}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#e6ebe6] text-sm">
              <span className="font-semibold text-[#111811]">New Ledger Balance</span>
              <span className="font-bold text-[#111811] tabular-nums">
                {formatPackagingQuantity(preview.value.newBalance, selectedMaterial.unit)}
              </span>
            </div>
            <div className="flex justify-between pt-1 text-[11px] text-[#5c685c]">
              <span>Updated Inventory Value</span>
              <span className="font-semibold text-[#111811] tabular-nums">
                {formatLkr(preview.value.newTotalInventoryValueLkr, currencySymbol)}
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[#e6ebe6] bg-[#fafbfa] p-3 text-xs text-[#5c685c]">
            {preview && !preview.ok
              ? preview.error
              : 'Enter adjustment quantity and reason to preview resulting stock balance.'}
          </div>
        )}
      </div>
    </div>
  );
}
