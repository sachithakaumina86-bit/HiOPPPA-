'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, PackageCheck, X } from 'lucide-react';
import {
  buildParcelKey,
  INITIAL_ALLOWED_SHIPMENT_STATUSES,
  isActiveCourierShipmentStatus,
  resolveTrackingUrl,
  statusRequiresTrackingNumber,
} from '@/lib/courier-engine';
import { createCourierShipmentApi } from '@/lib/courier-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingEvent,
  OrderRecord,
} from '@/lib/types';

export function CreateDispatchModal({
  orders,
  canReadOrders,
  providers,
  existingShipments,
  initialOrderId,
  onClose,
  onCreated,
}: {
  orders: OrderRecord[];
  canReadOrders: boolean;
  providers: CourierProvider[];
  existingShipments: CourierShipment[];
  initialOrderId?: string;
  onClose: () => void;
  onCreated: (shipment: CourierShipment, event: CourierTrackingEvent, duplicate?: boolean) => void;
}) {
  const activeProviders = useMemo(() => providers.filter((p) => p.active), [providers]);
  const dispatchableOrders = useMemo(
    () => orders.filter((o) => o.orderStatus !== 'cancelled'),
    [orders]
  );

  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(() => {
    if (initialOrderId) {
      const match = dispatchableOrders.find(
        (o) => (o.id || o.orderId) === initialOrderId || o.orderId === initialOrderId
      );
      if (match) return match.id || match.orderId;
    }
    return '';
  });
  const [parcelLabel, setParcelLabel] = useState('Parcel 1');
  const [courierProviderId, setCourierProviderId] = useState<string>(
    activeProviders[0]?.id || ''
  );
  const [status, setStatus] = useState<CourierShipmentStatus>('pending_dispatch');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [manualTrackingUrl, setManualTrackingUrl] = useState('');
  const [dispatchDate, setDispatchDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [requestKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `disp_${crypto.randomUUID()}`
      : `disp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return dispatchableOrders.slice(0, 60);
    return dispatchableOrders
      .filter(
        (o) =>
          o.orderId.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [dispatchableOrders, orderSearch]);

  const selectedOrder = useMemo(
    () =>
      dispatchableOrders.find(
        (o) => (o.id || o.orderId) === selectedOrderId || o.orderId === selectedOrderId
      ) || null,
    [dispatchableOrders, selectedOrderId]
  );

  const selectedProvider = useMemo(
    () => activeProviders.find((p) => p.id === courierProviderId) || null,
    [activeProviders, courierProviderId]
  );

  const existingActiveForOrder = useMemo(() => {
    if (!selectedOrder) return [];
    const oid = selectedOrder.id || selectedOrder.orderId;
    return existingShipments.filter(
      (s) => s.orderId === oid && isActiveCourierShipmentStatus(s.status)
    );
  }, [existingShipments, selectedOrder]);

  const duplicateParcelWarning = useMemo(() => {
    if (!selectedOrder) return null;
    const key = buildParcelKey(selectedOrder.id || selectedOrder.orderId, parcelLabel);
    return existingActiveForOrder.find((s) => s.parcelKey === key) || null;
  }, [existingActiveForOrder, parcelLabel, selectedOrder]);

  const previewUrl = useMemo(() => {
    const res = resolveTrackingUrl({
      provider: selectedProvider,
      trackingNumber: trackingNumber.trim() || undefined,
      manualTrackingUrl: manualTrackingUrl.trim() || undefined,
    });
    return res.ok ? res : null;
  }, [manualTrackingUrl, selectedProvider, trackingNumber]);

  const requiresTracking = statusRequiresTrackingNumber(status);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!selectedOrder) {
      setFormError('Please select an existing customer order.');
      return;
    }
    if (!selectedProvider) {
      setFormError('Please select an active courier provider.');
      return;
    }
    if (duplicateParcelWarning) {
      setFormError(
        `An active dispatch (${duplicateParcelWarning.shipmentNumber}) already exists for "${parcelLabel}". Change the parcel label (e.g., "Parcel 2") for a split shipment.`
      );
      return;
    }
    if (requiresTracking && !trackingNumber.trim()) {
      setFormError('Please enter a tracking number before handing over the parcel to a courier.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createCourierShipmentApi({
        requestKey,
        orderId: selectedOrder.id || selectedOrder.orderId,
        parcelLabel: parcelLabel.trim() || 'Parcel 1',
        courierProviderId: selectedProvider.id,
        trackingNumber: trackingNumber.trim() || undefined,
        manualTrackingUrl: manualTrackingUrl.trim() || undefined,
        dispatchDate,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        status,
        notes: notes.trim() || undefined,
      });
      onCreated(res.shipment, res.event, res.duplicate);
    } catch (err) {
      setFormError(toSafeUserMessage(err, 'Unable to create dispatch record.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
              Order-Linked Dispatch
            </span>
            <h3 className="text-base font-extrabold text-[#171c18]">Create Courier Dispatch</h3>
            <p className="text-[11px] text-[#4a554a]">
              Prepares a parcel linked to an existing order without altering order totals, payments, or inventory.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!canReadOrders && (
          <div className="p-3 rounded-xl bg-[#fff8e1] border border-[#ffe082] text-[#8d6e00] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Your account needs <strong>orders.view</strong> permission to read existing customer orders and create new dispatches.
            </span>
          </div>
        )}

        {activeProviders.length === 0 && (
          <div className="p-3 rounded-xl bg-[#fff8e1] border border-[#ffe082] text-[#8d6e00] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              No active courier providers are available. Add or enable a courier provider first under the Courier Providers tab.
            </span>
          </div>
        )}

        {formError && (
          <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ef9a9a] text-[#93000a] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="font-bold block mb-1">Select Existing Order *</label>
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Filter by Order ID, customer name, phone, or city..."
              className="w-full h-8 px-3 mb-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
            />
            <select
              required
              disabled={!canReadOrders}
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
            >
              <option value="">-- Choose an existing order --</option>
              {filteredOrders.map((o) => {
                const oid = o.id || o.orderId;
                return (
                  <option key={oid} value={oid}>
                    {o.orderId} · {o.customerName} · {o.city}, {o.district} ({o.orderStatus.replace(/_/g, ' ')})
                  </option>
                );
              })}
            </select>
          </div>

          {selectedOrder && (
            <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Customer</div>
                <div className="font-bold text-[#171c18]">{selectedOrder.customerName}</div>
                <div className="text-[#4a554a]">{selectedOrder.customerPhone}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#717a6d]">Delivery Address</div>
                <div className="font-semibold text-[#171c18]">{selectedOrder.addressLine}</div>
                <div className="text-[#4a554a]">
                  {selectedOrder.city}, {selectedOrder.district} {selectedOrder.postalCode || ''}
                </div>
              </div>
              {existingActiveForOrder.length > 0 && (
                <div className="sm:col-span-2 pt-2 border-t border-[#dce2dc] text-[11px] text-[#1b5e20]">
                  Existing active parcels for this order:{' '}
                  <strong>
                    {existingActiveForOrder
                      .map((s) => `${s.parcelLabel} (${s.shipmentNumber})`)
                      .join(', ')}
                  </strong>
                  . Use a unique label (e.g., <span className="font-mono">Parcel 2</span>) if splitting into multiple boxes.
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">Parcel Label *</label>
              <input
                required
                maxLength={60}
                value={parcelLabel}
                onChange={(e) => setParcelLabel(e.target.value)}
                placeholder="Parcel 1"
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
              {duplicateParcelWarning && (
                <p className="text-[10px] text-[#ba1a1a] mt-1">
                  Active dispatch {duplicateParcelWarning.shipmentNumber} already uses this label.
                </p>
              )}
            </div>
            <div>
              <label className="font-bold block mb-1">Courier Provider *</label>
              <select
                required
                value={courierProviderId}
                onChange={(e) => setCourierProviderId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
              >
                <option value="">-- Select courier --</option>
                {activeProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Initial Dispatch Status *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CourierShipmentStatus)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
              >
                {INITIAL_ALLOWED_SHIPMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st === 'pending_dispatch'
                      ? 'Pending Dispatch'
                      : st === 'ready_for_dispatch'
                      ? 'Ready for Dispatch'
                      : 'Handed Over to Courier'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">
                Tracking Number {requiresTracking ? '*' : '(optional for draft)'}
              </label>
              <input
                required={requiresTracking}
                maxLength={80}
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="e.g. PX-2026-00981"
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Dispatch Date *</label>
              <input
                required
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Expected Delivery Date (optional)</label>
              <input
                type="date"
                min={dispatchDate}
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">
                Manual Tracking URL (optional — http:// or https://)
              </label>
              <input
                type="url"
                maxLength={500}
                value={manualTrackingUrl}
                onChange={(e) => setManualTrackingUrl(e.target.value)}
                placeholder={
                  selectedProvider?.trackingUrlVerified && selectedProvider?.trackingUrlTemplate
                    ? 'Leave blank to generate from courier verified template'
                    : 'https://...'
                }
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[11px]"
              />
              {previewUrl?.url && (
                <p className="text-[10px] text-[#1b5e20] mt-1 flex items-center gap-1 break-all">
                  <PackageCheck className="w-3 h-3 shrink-0" />
                  <span>
                    Tracking link ({previewUrl.source}): {previewUrl.url}
                  </span>
                </p>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">Shipment Notes</label>
              <textarea
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Fragile item instructions, packing reference, rider pickup note..."
                className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-[#e6ebe6]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold text-[#4a554a]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !canReadOrders || activeProviders.length === 0 || Boolean(duplicateParcelWarning)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold uppercase tracking-wider disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{submitting ? 'Creating...' : 'Create Dispatch'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
