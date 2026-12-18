'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  computeAggregatedPackagingRequirements,
  formatConsumptionSourceLabel,
} from '@/lib/packaging-phase3-validation';
import {
  confirmPackagingConsumptionApi,
  reversePackagingConsumptionApi,
} from '@/lib/packaging-service';
import {
  formatPackagingQuantity,
  getPackagingUnitMeta,
} from '@/lib/packaging-validation';
import { toSafeUserMessage } from '@/lib/security';
import {
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingProfileRecord,
  PackagingSourceItemInput,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';

export interface PackagingIntegrationBundle {
  materials: PackagingMaterialRecord[];
  profiles: PackagingProfileRecord[];
  rules: ProductPackagingRuleRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  consumptions: PackagingConsumptionRecord[];
  reversals: PackagingConsumptionReversalRecord[];
  canView: boolean;
  canConsume: boolean;
  canReverse: boolean;
}

export function PackagingReversalModal({
  consumption,
  onClose,
  onReversed,
}: {
  consumption: PackagingConsumptionRecord;
  onClose: () => void;
  onReversed: (reversal: PackagingConsumptionReversalRecord) => void;
}) {
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmedUnused, setConfirmedUnused] = useState(false);
  const [recoveredDrafts, setRecoveredDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const line of consumption.consumedMaterials) {
      initial[line.materialId] = String(line.quantityConsumed);
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (!confirmedUnused) {
      setError('Confirm that recovered materials were NOT physically used or damaged.');
      return;
    }
    setSaving(true);
    try {
      const recoveredItems = consumption.consumedMaterials.map((line) => ({
        materialId: line.materialId,
        recoveredQty: Number(recoveredDrafts[line.materialId] ?? 0),
      }));
      const res = await reversePackagingConsumptionApi({
        consumptionId: consumption.id,
        reason,
        recoveredItems,
        notes,
      });
      onReversed(res.reversal);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to record packaging reversal.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl border border-[#d6ddd6] bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-[#e6ebe6] bg-[#f7faf7] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111811] flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-[#991b1b]" />
              Authorized Packaging Reversal &amp; Recovery
            </h3>
            <p className="text-[11px] text-[#5c685c] mt-0.5 font-mono">
              {consumption.consumptionNumber} &middot; Ref: {consumption.sourceReference}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-[#5c685c] hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              <strong>Important:</strong> Only enter quantities of packaging materials that were
              physically returned unused and fit for reuse. Set any already-used material to{' '}
              <strong>0</strong>. Original consumption and movement history will remain permanent
              and unmodified; this reversal can only be submitted <strong>once</strong>.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#111811] mb-1">
              Mandatory Reversal / Recovery Reason <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Order cancelled before sealing box; box and card recovered unused"
              className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-[#111811]">
              Recovered Quantities (Must be &le; Original Consumed)
            </div>
            <div className="rounded-lg border border-[#e6ebe6] divide-y divide-[#edf1ed]">
              {consumption.consumedMaterials.map((line) => {
                const unitMeta = getPackagingUnitMeta(line.unitSnapshot);
                return (
                  <div
                    key={line.materialId}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#111811] truncate">
                        {line.materialNameSnapshot}
                      </div>
                      <div className="text-[11px] text-[#5c685c] font-mono">
                        {line.materialSkuSnapshot} &middot; Consumed:{' '}
                        {formatPackagingQuantity(line.quantityConsumed, line.unitSnapshot)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={line.quantityConsumed}
                        step={unitMeta.allowDecimals ? '0.001' : '1'}
                        value={recoveredDrafts[line.materialId] ?? '0'}
                        onChange={(e) =>
                          setRecoveredDrafts((prev) => ({
                            ...prev,
                            [line.materialId]: e.target.value,
                          }))
                        }
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-[#d6ddd6] text-right font-semibold tabular-nums text-xs"
                      />
                      <span className="text-[11px] text-[#5c685c] w-12">
                        {unitMeta.shortLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#111811] mb-1">
              Additional Recovery Notes (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Inspection condition, storage shelf returned to, etc."
              className="w-full px-3 py-2 rounded-lg border border-[#d6ddd6] text-xs focus:outline-none focus:border-[#1b5e20]"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#fafcfa] border border-[#e6ebe6] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedUnused}
              onChange={(e) => setConfirmedUnused(e.target.checked)}
              className="mt-0.5 rounded border-[#b7c4b7] text-[#1b5e20]"
            />
            <span className="text-[11px] text-[#374337]">
              I confirm that the entered quantities were physically inspected and returned unused
              to packaging inventory, and understand this reversal permanently posts recovery ledger
              entries and cannot be repeated.
            </span>
          </label>
        </div>

        <div className="px-5 py-3.5 border-t border-[#e6ebe6] bg-[#fafcfa] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !confirmedUnused}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#991b1b] hover:bg-[#7f1d1d] disabled:opacity-50 text-white text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {saving ? 'Recording Reversal...' : 'Confirm Recovery & Reverse'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PackagingRequirementsCard({
  mode,
  sourceType,
  sourceId,
  sourceReference,
  sourceStatus,
  sourceItems,
  bundle,
  currencySymbol = 'Rs.',
  compact = false,
  onConsumed,
  onReversed,
}: {
  mode: 'preview_only' | 'confirmable';
  sourceType: PackagingConsumptionSourceType;
  sourceId?: string;
  sourceReference?: string;
  sourceStatus?: string;
  sourceItems: PackagingSourceItemInput[];
  bundle: PackagingIntegrationBundle;
  currencySymbol?: string;
  compact?: boolean;
  onConsumed?: (record: PackagingConsumptionRecord, alreadyConsumed: boolean) => void;
  onReversed?: (reversal: PackagingConsumptionReversalRecord) => void;
}) {
  const [confirmNotes, setConfirmNotes] = useState('');
  const [showConfirmStep, setShowConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [reversalModalOpen, setReversalModalOpen] = useState(false);

  const materialsMap = useMemo(
    () => new Map(bundle.materials.map((m) => [m.id, m])),
    [bundle.materials]
  );
  const profilesMap = useMemo(
    () => new Map(bundle.profiles.map((p) => [p.id, p])),
    [bundle.profiles]
  );
  const rulesMap = useMemo(
    () => new Map(bundle.rules.map((r) => [r.productId || r.id, r])),
    [bundle.rules]
  );
  const assignmentsMap = useMemo(
    () => new Map(bundle.assignments.map((a) => [a.productId || a.id, a])),
    [bundle.assignments]
  );

  const existingConsumption = useMemo(() => {
    if (!sourceId) return null;
    return (
      bundle.consumptions.find(
        (c) =>
          c.sourceRecordId === sourceId &&
          (c.sourceType === sourceType ||
            (sourceType !== 'walkin_pos_sale' && c.sourceType !== 'walkin_pos_sale'))
      ) || null
    );
  }, [bundle.consumptions, sourceId, sourceType]);

  const existingReversal = useMemo(() => {
    if (!existingConsumption) return null;
    return bundle.reversals.find((r) => r.consumptionId === existingConsumption.id) || null;
  }, [bundle.reversals, existingConsumption]);

  const calc = useMemo(
    () =>
      computeAggregatedPackagingRequirements({
        sourceItems,
        materialsMap,
        rulesMap,
        profilesMap,
        assignmentsMap,
      }),
    [assignmentsMap, materialsMap, profilesMap, rulesMap, sourceItems]
  );

  if (!bundle.canView) return null;

  const isSourceBlocked = sourceStatus === 'cancelled' || sourceStatus === 'voided';

  const handleConfirmConsumption = async () => {
    if (mode !== 'confirmable' || !sourceId || submitting || !bundle.canConsume) return;
    setSubmitting(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await confirmPackagingConsumptionApi({
        sourceType,
        sourceId,
        notes: confirmNotes,
      });
      setShowConfirmStep(false);
      setConfirmNotes('');
      setActionSuccess(
        res.alreadyConsumed
          ? `Packaging already confirmed (${res.consumption.consumptionNumber}). No duplicate deduction was made.`
          : `Confirmed packaging consumption ${res.consumption.consumptionNumber} and deducted ${res.consumption.consumedMaterials.length} material(s).`
      );
      onConsumed?.(res.consumption, res.alreadyConsumed);
    } catch (err) {
      setActionError(toSafeUserMessage(err, 'Unable to confirm packaging consumption.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`rounded-xl border border-[#dce6dc] bg-[#fafcfa] ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#e8f5e9] border border-[#c8e6c9] text-[#1b5e20] flex items-center justify-center shrink-0">
            <Boxes className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Packaging Materials {mode === 'preview_only' ? 'Preview (No Deduction)' : '& Dispatch Confirmation'}
            </h4>
            <p className="text-[11px] text-[#5c685c]">
              {formatConsumptionSourceLabel(sourceType)}
              {sourceReference ? ` · ${sourceReference}` : ''}
              {' · '}Separate from sellable product stock
            </p>
          </div>
        </div>

        {existingConsumption ? (
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded border ${
              existingReversal
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
            }`}
          >
            {existingReversal ? 'Consumed · Reversed' : 'Packaging Confirmed'}
          </span>
        ) : isSourceBlocked ? (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded border bg-red-50 border-red-200 text-red-800">
            {sourceStatus === 'voided' ? 'Sale Voided' : 'Order Cancelled'}
          </span>
        ) : sourceItems.length > 0 ? (
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded border ${
              calc.overallStatus === 'ready'
                ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                : calc.overallStatus === 'shortage' ||
                    calc.overallStatus === 'invalid_materials' ||
                    calc.overallStatus === 'inactive_source'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {calc.overallStatus === 'ready'
              ? 'Stock Ready'
              : calc.overallStatus === 'shortage'
                ? 'Insufficient Stock'
                : calc.overallStatus === 'unconfigured'
                  ? 'Rules Missing'
                  : calc.overallStatus === 'inactive_source'
                    ? 'Inactive Rule / Profile'
                    : 'Material Issue'}
          </span>
        ) : null}
      </div>

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="rounded-lg border border-[#a5d6a7] bg-[#e8f5e9] px-3 py-2 text-xs text-[#1b5e20] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {existingConsumption ? (
        <div className="space-y-2.5 text-xs">
          <div className="rounded-lg border border-[#e6ebe6] bg-white p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5c685c]">
              <span>
                Record <strong className="font-mono text-[#111811]">{existingConsumption.consumptionNumber}</strong>
              </span>
              <span>
                Confirmed by <strong className="text-[#111811]">{existingConsumption.confirmedByEmail}</strong>
                {existingConsumption.createdAt
                  ? ` · ${new Date(existingConsumption.createdAt).toLocaleString()}`
                  : ''}
              </span>
            </div>

            <div className="divide-y divide-[#edf1ed] border-t border-[#edf1ed] pt-1">
              {existingConsumption.consumedMaterials.map((line) => (
                <div
                  key={line.materialId}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[#111811]">
                      {line.materialNameSnapshot}
                    </span>{' '}
                    <span className="font-mono text-[10px] text-[#5c685c]">
                      ({line.materialSkuSnapshot})
                    </span>
                  </div>
                  <div className="tabular-nums font-bold text-[#991b1b] shrink-0">
                    -{formatPackagingQuantity(line.quantityConsumed, line.unitSnapshot)}
                  </div>
                </div>
              ))}
            </div>
            <div className="pt-1.5 border-t border-[#edf1ed] flex justify-between text-[11px] text-[#5c685c]">
              <span>Estimated Packaging Cost</span>
              <span className="font-bold text-[#111811] tabular-nums">
                {currencySymbol} {existingConsumption.totalCostLkr.toFixed(2)}
              </span>
            </div>
          </div>

          {existingReversal ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 space-y-1">
              <div className="font-bold">
                Reversed ({existingReversal.reversalNumber}) by {existingReversal.reversedByEmail}
              </div>
              <div>Reason: {existingReversal.reason}</div>
              <div>
                Recovered:{' '}
                {existingReversal.recoveredMaterials
                  .map(
                    (r) =>
                      `${r.materialNameSnapshot} +${formatPackagingQuantity(r.recoveredQty, r.unitSnapshot)}`
                  )
                  .join(' · ')}
              </div>
            </div>
          ) : (
            bundle.canReverse && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setReversalModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Authorized Reversal / Recovery
                </button>
              </div>
            )
          )}
        </div>
      ) : sourceItems.length === 0 ? (
        <p className="text-[11px] text-[#5c685c]">
          Add products to see required packaging materials and live availability.
        </p>
      ) : (
        <div className="space-y-2.5 text-xs">
          {calc.blockingReasons.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 space-y-1">
              {calc.blockingReasons.map((reason, idx) => (
                <div key={idx} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{reason}</span>
                </div>
              ))}
            </div>
          )}

          {calc.aggregatedLines.length > 0 && (
            <div className="rounded-lg border border-[#e6ebe6] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#5c685c]">
                    <tr>
                      <th className="text-left font-semibold px-3 py-2">Material</th>
                      <th className="text-right font-semibold px-3 py-2">Required</th>
                      <th className="text-right font-semibold px-3 py-2">Available</th>
                      <th className="text-right font-semibold px-3 py-2">Remaining</th>
                      <th className="text-right font-semibold px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1ed]">
                    {calc.aggregatedLines.map((line) => (
                      <tr key={line.materialId}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#111811]">{line.materialName}</div>
                          <div className="font-mono text-[10px] text-[#5c685c]">
                            {line.materialSku}
                            {line.contributingProducts.length > 1
                              ? ` · Shared across ${line.contributingProducts.length} items`
                              : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-[#111811] whitespace-nowrap">
                          {formatPackagingQuantity(line.totalRequiredQty, line.unit)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#5c685c] whitespace-nowrap">
                          {line.materialStatus === 'missing'
                            ? '—'
                            : formatPackagingQuantity(line.availableStock, line.unit)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap ${
                            line.materialStatus === 'missing'
                              ? 'text-[#5c685c]'
                              : line.estimatedRemainingStock < 0
                                ? 'text-red-700'
                                : 'text-[#1b5e20]'
                          }`}
                        >
                          {line.materialStatus === 'missing'
                            ? '—'
                            : formatPackagingQuantity(line.estimatedRemainingStock, line.unit)}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {line.status === 'sufficient' ? (
                            <span className="text-[#1b5e20] font-semibold">OK</span>
                          ) : line.status === 'shortage' ? (
                            <span className="text-red-700 font-bold">
                              Short {formatPackagingQuantity(line.shortageQty, line.unit)}
                            </span>
                          ) : line.status === 'inactive_material' ? (
                            <span className="text-amber-800 font-bold">Inactive</span>
                          ) : (
                            <span className="text-red-700 font-bold">Missing</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 py-2 bg-[#fafcfa] border-t border-[#edf1ed] flex justify-between text-[11px] text-[#5c685c]">
                <span>Est. Packaging Cost ({calc.totalProductUnits} product unit(s))</span>
                <span className="font-bold text-[#111811] tabular-nums">
                  {currencySymbol} {calc.totalEstimatedCostLkr.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {mode === 'preview_only' && (
            <p className="text-[10px] text-[#5c685c]">
              Preview only — opening POS or saving carts never deducts packaging stock. Packaging
              is deducted only after explicit confirmation once the sale is completed.
            </p>
          )}

          {mode === 'confirmable' && sourceId && !isSourceBlocked && bundle.canConsume && (
            <div className="pt-1 space-y-2">
              {!showConfirmStep ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#5c685c]">
                    Not yet deducted. Deduct only when packaging is actually prepared/used.
                  </span>
                  <button
                    type="button"
                    disabled={!calc.canConfirmConsumption || submitting}
                    onClick={() => {
                      setActionError(null);
                      setShowConfirmStep(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#144718] disabled:opacity-45 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirm Packaging Used
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-[#a5d6a7] bg-white p-3 space-y-2.5">
                  <div className="text-[11px] font-bold text-[#1b5e20]">
                    Final Check: Deduct {calc.aggregatedLines.length} packaging material(s) atomically for{' '}
                    <span className="font-mono">{sourceReference || sourceId}</span>?
                  </div>
                  <input
                    type="text"
                    maxLength={300}
                    value={confirmNotes}
                    onChange={(e) => setConfirmNotes(e.target.value)}
                    placeholder="Optional packing note (e.g., fragile wrap added, parcel #)..."
                    className="w-full px-3 py-1.5 rounded-lg border border-[#d6ddd6] text-xs"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setShowConfirmStep(false)}
                      className="px-3 py-1.5 rounded-lg border border-[#d6ddd6] text-xs font-semibold text-[#4a564a]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !calc.canConfirmConsumption}
                      onClick={() => void handleConfirmConsumption()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#144718] disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {submitting ? 'Deducting...' : 'Confirm & Deduct Stock'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {reversalModalOpen && existingConsumption && (
        <PackagingReversalModal
          consumption={existingConsumption}
          onClose={() => setReversalModalOpen(false)}
          onReversed={(rev) => {
            setReversalModalOpen(false);
            setActionSuccess(
              `Reversed consumption ${existingConsumption.consumptionNumber} via ${rev.reversalNumber}.`
            );
            onReversed?.(rev);
          }}
        />
      )}
    </div>
  );
}
