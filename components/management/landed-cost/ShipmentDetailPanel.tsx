'use client';

import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Pencil,
} from 'lucide-react';
import {
  ALLOCATION_METHOD_LABELS,
  EXPENSE_GROUP_LABELS,
  formatLkr,
  isEditableShipmentStatus,
  SHIPMENT_STATUS_META,
  SHIPPING_METHOD_LABELS,
} from '@/lib/landed-cost-engine';
import {
  buildLandedCostReport,
  downloadLandedCostCsv,
  downloadLandedCostPdf,
} from '@/lib/landed-cost-export';
import {
  cancelShipmentApi,
  finalizeShipmentApi,
  logLandedCostExportApi,
} from '@/lib/landed-cost-service';
import { InventoryItem, LandedCostShipment } from '@/lib/types';

export function ShipmentDetailPanel({
  shipment,
  inventory,
  canEdit,
  canApprove,
  canExport,
  onEdit,
  onUpdated,
}: {
  shipment: LandedCostShipment;
  inventory: InventoryItem[];
  canEdit: boolean;
  canApprove: boolean;
  canExport: boolean;
  onEdit: (s: LandedCostShipment) => void;
  onUpdated: (s: LandedCostShipment, msg: string) => void;
}) {
  const [expandedAllocIds, setExpandedAllocIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const invCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of inventory) {
      if (inv.productId && inv.unitCostLkr > 0) {
        map.set(inv.productId, inv.unitCostLkr);
      }
    }
    return map;
  }, [inventory]);

  const snap = shipment.calculationSnapshot;
  const statusMeta = SHIPMENT_STATUS_META[shipment.status] || SHIPMENT_STATUS_META.draft;
  const editable = isEditableShipmentStatus(shipment.status);

  const toggleAlloc = (id: string) => {
    setExpandedAllocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFinalize = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await finalizeShipmentApi(shipment.id, shipment.revision);
      setConfirmFinalize(false);
      onUpdated(
        res.shipment,
        res.alreadyFinalized
          ? `Shipment ${shipment.shipmentReference} was already finalized.`
          : `Shipment ${shipment.shipmentReference} finalized and historical snapshot locked.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finalize shipment.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setError(null);
    if (cancelReason.trim().length < 3) {
      setError('Please enter a cancellation reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    try {
      const res = await cancelShipmentApi(shipment.id, cancelReason.trim());
      setCancelOpen(false);
      setCancelReason('');
      onUpdated(res.shipment, `Shipment ${shipment.shipmentReference} cancelled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel shipment.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickExport = async (format: 'csv' | 'pdf') => {
    const report = buildLandedCostReport('product_landed_cost', [shipment], shipment);
    if (format === 'csv') downloadLandedCostCsv(report);
    else downloadLandedCostPdf(report);
    await logLandedCostExportApi({
      reportType: report.key,
      format,
      shipmentReference: shipment.shipmentReference,
    }).catch(() => {});
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-[#171c18] font-mono">
                {shipment.shipmentReference}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.className}`}
              >
                {shipment.status === 'finalized' && <Lock className="w-3 h-3" />}
                {statusMeta.label}
              </span>
              <span className="text-[11px] font-mono text-[#717a6d]">Rev {shipment.revision}</span>
            </div>
            <p className="text-xs text-[#4a554a]">
              <strong>{shipment.supplierName}</strong> · {shipment.originCountry} →{' '}
              {shipment.destinationWarehouse} · {SHIPPING_METHOD_LABELS[shipment.shippingMethod]}
              {shipment.purchaseOrderNumber ? ` · PO: ${shipment.purchaseOrderNumber}` : ''}
            </p>
            <p className="text-[11px] text-[#717a6d]">
              Shipment Date: {shipment.shipmentDate}
              {shipment.estimatedArrivalDate ? ` · ETA: ${shipment.estimatedArrivalDate}` : ''}
              {shipment.actualArrivalDate ? ` · Arrived: ${shipment.actualArrivalDate}` : ''} ·
              Snapshot Rate: <strong className="font-mono">1 {shipment.currency} = {shipment.exchangeRateToLkr} LKR</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() => void handleQuickExport('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold text-[#171c18]"
                >
                  <Download className="w-3.5 h-3.5 text-[#1b5e20]" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => void handleQuickExport('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold text-[#171c18]"
                >
                  <FileText className="w-3.5 h-3.5 text-[#1b5e20]" /> PDF
                </button>
              </>
            )}
            {editable && canEdit && (
              <button
                type="button"
                onClick={() => onEdit(shipment)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            )}
            {editable && canApprove && (
              <button
                type="button"
                onClick={() => setConfirmFinalize(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold"
              >
                <Lock className="w-3.5 h-3.5" /> Finalize & Lock
              </button>
            )}
            {editable && canEdit && (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#ba1a1a]/40 text-[#ba1a1a] hover:bg-[#ffdad6]/40 text-xs font-bold"
              >
                <Ban className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-3 py-2 text-xs text-[#ba1a1a] font-semibold">
            {error}
          </div>
        )}

        {/* Cost Summary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-3">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Product Cost</div>
            <div className="text-sm font-mono font-extrabold text-[#171c18] mt-1">
              {formatLkr(snap.totalProductPurchaseLkr)}
            </div>
            <div className="text-[10px] text-[#717a6d] font-mono">
              {snap.baseCurrency} {snap.totalProductPurchaseForeign.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-3">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">International</div>
            <div className="text-sm font-mono font-extrabold text-[#171c18] mt-1">
              {formatLkr(snap.totalInternationalLkr)}
            </div>
          </div>
          <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-3">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Import / Duties</div>
            <div className="text-sm font-mono font-extrabold text-[#171c18] mt-1">
              {formatLkr(snap.totalImportLkr)}
            </div>
          </div>
          <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-3">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Local / Custom</div>
            <div className="text-sm font-mono font-extrabold text-[#171c18] mt-1">
              {formatLkr(snap.totalLocalLkr + snap.totalCustomLkr)}
            </div>
          </div>
          <div className="rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] p-3">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Total Expenses</div>
            <div className="text-sm font-mono font-extrabold text-[#1b5e20] mt-1">
              {formatLkr(snap.totalShipmentExpensesLkr)}
            </div>
            <div className="text-[10px] text-[#4a554a]">
              +{snap.overheadRatioPercent.toFixed(2)}% overhead
            </div>
          </div>
          <div className="rounded-xl bg-[#1b5e20] p-3 text-white">
            <div className="text-[10px] font-bold uppercase text-[#a5d6a7]">Total Landed</div>
            <div className="text-sm font-mono font-extrabold mt-1">
              {formatLkr(snap.totalLandedCostLkr)}
            </div>
            <div className="text-[10px] text-[#a5d6a7]">{snap.totalQuantity} total units</div>
          </div>
        </div>
      </div>

      {/* Product-wise Landed Cost Breakdown */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Product-wise Landed Cost Breakdown
          </h4>
          <span className="text-[11px] text-[#717a6d]">
            Current Inventory Cost is shown read-only for reference; selling prices and stock are never auto-updated.
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#f5f7f5] text-[#4a554a] text-[10px] uppercase tracking-wider">
                <th className="text-left p-2.5 border-b border-[#e6ebe6]">Product / SKU</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Qty</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Purchase (LKR)</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Intl</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Import</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Local/Custom</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Total Landed</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Landed / Unit</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Uplift</th>
                <th className="text-right p-2.5 border-b border-[#e6ebe6]">Current Inv Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e6ebe6]">
              {snap.productBreakdowns.map((b) => {
                const currentInvCost = invCostMap.get(b.productId);
                return (
                  <tr key={b.lineId} className="hover:bg-[#f5f7f5]/60">
                    <td className="p-2.5">
                      <div className="font-bold text-[#171c18]">{b.productName}</div>
                      <div className="text-[10px] text-[#717a6d] font-mono">
                        {b.sku}
                        {b.variantLabel ? ` · ${b.variantLabel}` : ''}
                      </div>
                    </td>
                    <td className="p-2.5 text-right font-mono">{b.quantity}</td>
                    <td className="p-2.5 text-right font-mono">{formatLkr(b.linePurchaseLkr)}</td>
                    <td className="p-2.5 text-right font-mono">{formatLkr(b.allocatedInternationalLkr)}</td>
                    <td className="p-2.5 text-right font-mono">{formatLkr(b.allocatedImportLkr)}</td>
                    <td className="p-2.5 text-right font-mono">
                      {formatLkr(b.allocatedLocalLkr + b.allocatedCustomLkr)}
                    </td>
                    <td className="p-2.5 text-right font-mono font-bold text-[#171c18]">
                      {formatLkr(b.totalLandedCostLkr)}
                    </td>
                    <td className="p-2.5 text-right font-mono font-extrabold text-[#1b5e20]">
                      {formatLkr(b.landedCostPerUnitLkr)}
                    </td>
                    <td className="p-2.5 text-right font-mono text-[#4a554a]">
                      +{b.upliftPercent.toFixed(1)}%
                    </td>
                    <td className="p-2.5 text-right font-mono text-[#717a6d]">
                      {currentInvCost !== undefined ? formatLkr(currentInvCost) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expense Allocation Audit Breakdown */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-3">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
          Transparent Expense Allocation Breakdown
        </h4>
        {snap.expenseAllocations.length === 0 ? (
          <p className="text-xs text-[#717a6d] py-3">No shared shipment expenses recorded.</p>
        ) : (
          <div className="space-y-2">
            {snap.expenseAllocations.map((alloc) => {
              const open = expandedAllocIds.has(alloc.expenseId);
              return (
                <div
                  key={alloc.expenseId}
                  className="rounded-xl border border-[#e6ebe6] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleAlloc(alloc.expenseId)}
                    className="w-full px-4 py-3 bg-[#f5f7f5] hover:bg-[#e8f5e9]/40 flex flex-wrap items-center justify-between gap-2 text-left text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {open ? (
                        <ChevronDown className="w-4 h-4 text-[#1b5e20]" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#717a6d]" />
                      )}
                      <div>
                        <span className="font-bold text-[#171c18]">{alloc.categoryLabel}</span>
                        <span className="ml-2 text-[10px] text-[#717a6d]">
                          {EXPENSE_GROUP_LABELS[alloc.group]} · {ALLOCATION_METHOD_LABELS[alloc.allocationMethod]}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 font-mono">
                      <span className="text-[10px] text-[#717a6d]">
                        Rounding adj: {formatLkr(alloc.roundingAdjustmentLkr)}
                      </span>
                      <span className="font-bold text-[#1b5e20]">
                        {formatLkr(alloc.originalAmountLkr)}
                      </span>
                    </div>
                  </button>
                  {open && (
                    <div className="overflow-x-auto bg-white">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="text-[#4a554a] uppercase text-[10px] border-b border-[#e6ebe6]">
                            <th className="text-left p-2">Product / SKU</th>
                            <th className="text-right p-2">Basis Value</th>
                            <th className="text-right p-2">Share %</th>
                            <th className="text-right p-2">Allocated (LKR)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e6ebe6]">
                          {alloc.shares.map((sh) => (
                            <tr key={sh.lineId}>
                              <td className="p-2">
                                <strong>{sh.productName}</strong>{' '}
                                <span className="font-mono text-[#717a6d]">({sh.sku})</span>
                              </td>
                              <td className="p-2 text-right font-mono">
                                {sh.basisValue} / {sh.basisTotal}
                              </td>
                              <td className="p-2 text-right font-mono">
                                {sh.sharePercent.toFixed(2)}%
                              </td>
                              <td className="p-2 text-right font-mono font-bold text-[#171c18]">
                                {formatLkr(sh.allocatedLkr)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Notes & Docs */}
      {(shipment.notes || shipment.documents.length > 0 || shipment.cancelReason) && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {shipment.notes && (
            <div>
              <h4 className="font-extrabold uppercase text-[10px] tracking-wider text-[#1b5e20] mb-1">
                Notes
              </h4>
              <p className="text-[#4a554a] whitespace-pre-wrap">{shipment.notes}</p>
            </div>
          )}
          {shipment.cancelReason && (
            <div>
              <h4 className="font-extrabold uppercase text-[10px] tracking-wider text-[#ba1a1a] mb-1">
                Cancellation Reason
              </h4>
              <p className="text-[#ba1a1a]">{shipment.cancelReason}</p>
            </div>
          )}
          {shipment.documents.length > 0 && (
            <div>
              <h4 className="font-extrabold uppercase text-[10px] tracking-wider text-[#1b5e20] mb-1">
                Supporting Documents
              </h4>
              <ul className="space-y-1">
                {shipment.documents.map((doc) => (
                  <li key={doc.id}>
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#1b5e20] font-semibold hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {doc.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Finalize Confirm Modal */}
      {confirmFinalize && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] max-w-md w-full p-6 space-y-4">
            <h4 className="text-base font-extrabold text-[#171c18] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#1b5e20]" />
              Finalize & Lock Shipment Snapshot
            </h4>
            <p className="text-xs text-[#4a554a]">
              Finalizing <strong>{shipment.shipmentReference}</strong> permanently locks its
              exchange rate (1 {shipment.currency} = {shipment.exchangeRateToLkr} LKR), expenses,
              and calculated landed costs as an immutable historical snapshot. Product selling
              prices and stock quantities are <strong>not</strong> altered.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmFinalize(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Keep Editable
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinalize()}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
              >
                {busy ? 'Locking…' : 'Confirm Finalize'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {cancelOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] max-w-md w-full p-6 space-y-4">
            <h4 className="text-base font-extrabold text-[#ba1a1a]">
              Cancel Shipment {shipment.shipmentReference}
            </h4>
            <p className="text-xs text-[#4a554a]">
              Cancelled shipments remain preserved in the historical record and audit trail.
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Mandatory reason for cancelling this shipment…"
              className="w-full rounded-lg border border-[#e6ebe6] px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy || cancelReason.trim().length < 3}
                onClick={() => void handleCancel()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-red-800 text-white text-xs font-bold disabled:opacity-50"
              >
                {busy ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
