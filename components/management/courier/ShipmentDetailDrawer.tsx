'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Save,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  buildCustomerWhatsAppUrl,
  COURIER_STATUS_META,
  getAllowedNextStatuses,
  isTerminalCourierShipmentStatus,
  NOTIFICATION_TRIGGER_LABELS,
  statusRequiresTrackingNumber,
  suggestNotificationTriggerForStatus,
  validateSafeHttpUrl,
} from '@/lib/courier-engine';
import { updateCourierShipmentApi, updateCourierStatusApi } from '@/lib/courier-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  CourierNotificationTrigger,
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingEvent,
} from '@/lib/types';

export function ShipmentDetailDrawer({
  shipment,
  events,
  providers,
  basePath,
  canEdit,
  canViewOrders,
  onClose,
  onUpdated,
}: {
  shipment: CourierShipment;
  events: CourierTrackingEvent[];
  providers: CourierProvider[];
  basePath: string;
  canEdit: boolean;
  canViewOrders: boolean;
  onClose: () => void;
  onUpdated: (shipment: CourierShipment, event: CourierTrackingEvent, notice: string) => void;
}) {
  const allowedNext = useMemo(() => getAllowedNextStatuses(shipment.status), [shipment.status]);
  const isTerminal = isTerminalCourierShipmentStatus(shipment.status);
  const timeline = useMemo(
    () =>
      events
        .filter((e) => e.shipmentId === shipment.id)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [events, shipment.id]
  );

  // Tracking status update form state
  const [nextStatus, setNextStatus] = useState<CourierShipmentStatus | ''>(allowedNext[0] || '');
  const [statusTrackingNumber, setStatusTrackingNumber] = useState(shipment.trackingNumber || '');
  const [statusLocation, setStatusLocation] = useState('');
  const [statusNotes, setStatusNotes] = useState('');
  const [statusDeliveryDate, setStatusDeliveryDate] = useState(
    shipment.actualDeliveryDate || new Date().toISOString().slice(0, 10)
  );
  const [savingStatus, setSavingStatus] = useState(false);

  // Details edit form state
  const [editingDetails, setEditingDetails] = useState(false);
  const [editProviderId, setEditProviderId] = useState(shipment.courierProviderId);
  const [editTrackingNumber, setEditTrackingNumber] = useState(shipment.trackingNumber || '');
  const [editManualUrl, setEditManualUrl] = useState(
    shipment.trackingUrlSource === 'manual' ? shipment.trackingUrl || '' : ''
  );
  const [editDispatchDate, setEditDispatchDate] = useState(shipment.dispatchDate);
  const [editExpectedDate, setEditExpectedDate] = useState(shipment.expectedDeliveryDate || '');
  const [editNotes, setEditNotes] = useState(shipment.notes || '');
  const [savingDetails, setSavingDetails] = useState(false);

  // Customer WhatsApp draft state
  const [notifTrigger, setNotifTrigger] = useState<CourierNotificationTrigger>(
    suggestNotificationTriggerForStatus(shipment.status)
  );
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const whatsappDraft = useMemo(
    () => buildCustomerWhatsAppUrl(shipment, notifTrigger),
    [notifTrigger, shipment]
  );

  const safeTrackingUrl =
    shipment.trackingUrl && validateSafeHttpUrl(shipment.trackingUrl).ok
      ? shipment.trackingUrl
      : null;

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextStatus || savingStatus) return;
    setLocalError(null);
    if (statusRequiresTrackingNumber(nextStatus) && !statusTrackingNumber.trim()) {
      setLocalError(
        `A valid tracking number is required before updating status to ${COURIER_STATUS_META[nextStatus].label}.`
      );
      return;
    }
    setSavingStatus(true);
    try {
      const res = await updateCourierStatusApi({
        shipmentId: shipment.id,
        expectedRevision: shipment.revision,
        nextStatus,
        trackingNumber: statusTrackingNumber.trim() || undefined,
        location: statusLocation.trim() || undefined,
        notes: statusNotes.trim() || undefined,
        actualDeliveryDate: nextStatus === 'delivered' ? statusDeliveryDate : undefined,
      });
      setStatusLocation('');
      setStatusNotes('');
      setNotifTrigger(suggestNotificationTriggerForStatus(res.shipment.status));
      const nextOpts = getAllowedNextStatuses(res.shipment.status);
      setNextStatus(nextOpts[0] || '');
      onUpdated(
        res.shipment,
        res.event,
        `${res.shipment.shipmentNumber} updated to ${COURIER_STATUS_META[res.shipment.status].label}.`
      );
    } catch (err) {
      setLocalError(toSafeUserMessage(err, 'Unable to update tracking status.'));
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingDetails) return;
    setLocalError(null);
    setSavingDetails(true);
    try {
      const res = await updateCourierShipmentApi({
        shipmentId: shipment.id,
        expectedRevision: shipment.revision,
        courierProviderId: editProviderId,
        trackingNumber: editTrackingNumber.trim(),
        manualTrackingUrl: editManualUrl.trim(),
        dispatchDate: editDispatchDate,
        expectedDeliveryDate: editExpectedDate.trim(),
        notes: editNotes.trim(),
      });
      setEditingDetails(false);
      onUpdated(
        res.shipment,
        res.event,
        `Saved shipment details for ${res.shipment.shipmentNumber}.`
      );
    } catch (err) {
      setLocalError(toSafeUserMessage(err, 'Unable to save shipment details.'));
    } finally {
      setSavingDetails(false);
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappDraft.message);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      setCopiedMsg(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} />
      <div className="relative z-10 bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl border-l border-[#e6ebe6] p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-extrabold text-base text-[#1b5e20]">
                {shipment.shipmentNumber}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${COURIER_STATUS_META[shipment.status].badgeClass}`}
              >
                {COURIER_STATUS_META[shipment.status].label}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-bold text-[#4a554a]">
                {shipment.parcelLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#717a6d] mt-1">
              Order: <strong className="font-mono text-[#171c18]">{shipment.orderReference}</strong> &bull; Rev {shipment.revision} &bull; {shipment.eventCount} tracking {shipment.eventCount === 1 ? 'event' : 'events'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canViewOrders && (
              <Link
                href={`${basePath}/orders?search=${encodeURIComponent(shipment.orderReference)}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:border-[#1b5e20] text-[#171c18] font-bold text-[11px]"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#1b5e20]" />
                <span>Open Order</span>
              </Link>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {localError && (
          <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ef9a9a] text-[#93000a] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localError}</span>
          </div>
        )}

        {/* Snapshot summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#f5f7f5] border border-[#e6ebe6] rounded-xl p-4">
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Customer</div>
            <div className="font-bold text-[#171c18]">{shipment.customerName}</div>
            <div className="text-[#4a554a]">{shipment.customerPhone}</div>
            {shipment.customerEmail && <div className="text-[#717a6d] truncate">{shipment.customerEmail}</div>}
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Delivery Address</div>
            <div className="font-semibold text-[#171c18]">{shipment.deliveryAddress}</div>
            <div className="text-[#4a554a]">
              {shipment.city}, {shipment.district} {shipment.postalCode || ''}
            </div>
          </div>
          <div className="space-y-1 pt-2 border-t border-[#e6ebe6]">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Courier &amp; Tracking</div>
            <div className="font-bold text-[#171c18]">{shipment.courierProviderName}</div>
            <div className="font-mono text-[#1b5e20] font-bold">
              {shipment.trackingNumber || 'No tracking number yet'}
            </div>
            {safeTrackingUrl ? (
              <a
                href={safeTrackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0d47a1] hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open Courier Tracking ({shipment.trackingUrlSource})</span>
              </a>
            ) : (
              <div className="text-[10px] text-[#717a6d]">No verified tracking URL available.</div>
            )}
          </div>
          <div className="space-y-1 pt-2 border-t border-[#e6ebe6]">
            <div className="text-[10px] font-bold uppercase text-[#717a6d]">Schedule</div>
            <div>
              <span className="text-[#4a554a]">Dispatch:</span>{' '}
              <strong className="text-[#171c18]">{shipment.dispatchDate}</strong>
            </div>
            {shipment.expectedDeliveryDate && (
              <div>
                <span className="text-[#4a554a]">Expected:</span>{' '}
                <strong className="text-[#171c18]">{shipment.expectedDeliveryDate}</strong>
              </div>
            )}
            {shipment.actualDeliveryDate && (
              <div>
                <span className="text-[#4a554a]">Delivered:</span>{' '}
                <strong className="text-[#1b5e20]">{shipment.actualDeliveryDate}</strong>
              </div>
            )}
          </div>
          {shipment.notes && (
            <div className="sm:col-span-2 pt-2 border-t border-[#e6ebe6] text-[#4a554a]">
              <span className="font-bold text-[#171c18]">Notes:</span> {shipment.notes}
            </div>
          )}
        </div>

        {/* Status Transition Panel */}
        {canEdit && !isTerminal && allowedNext.length > 0 && (
          <form
            onSubmit={handleStatusSubmit}
            className="p-4 rounded-xl border border-[#a5d6a7] bg-[#e8f5e9]/40 space-y-3"
          >
            <div className="font-extrabold uppercase tracking-wider text-[11px] text-[#1b5e20]">
              Record Tracking Status Update
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Next Status *</label>
                <select
                  required
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as CourierShipmentStatus)}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6] font-semibold"
                >
                  {allowedNext.map((st) => (
                    <option key={st} value={st}>
                      {COURIER_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Tracking Number{' '}
                  {nextStatus && statusRequiresTrackingNumber(nextStatus) ? '*' : '(optional)'}
                </label>
                <input
                  value={statusTrackingNumber}
                  onChange={(e) => setStatusTrackingNumber(e.target.value)}
                  maxLength={80}
                  placeholder="Required for handover / transit"
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6] font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Hub / Location (optional)</label>
                <input
                  value={statusLocation}
                  onChange={(e) => setStatusLocation(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Colombo Central Sorting Hub"
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6]"
                />
              </div>
              {nextStatus === 'delivered' && (
                <div>
                  <label className="font-bold block mb-1">Actual Delivery Date</label>
                  <input
                    type="date"
                    value={statusDeliveryDate}
                    onChange={(e) => setStatusDeliveryDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6]"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Update Notes (optional)</label>
                <input
                  value={statusNotes}
                  onChange={(e) => setStatusNotes(e.target.value)}
                  maxLength={600}
                  placeholder="Receiver name, failed attempt reason, or courier update..."
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6]"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[10px] text-[#4a554a]">
                This appends an immutable tracking event. Order status, payment, and stock are not altered automatically.
              </p>
              <button
                type="submit"
                disabled={savingStatus || !nextStatus}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold uppercase tracking-wider disabled:opacity-50 shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savingStatus ? 'Recording...' : 'Record Update'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Edit Shipment Details Toggle */}
        {canEdit && !isTerminal && (
          <div className="border border-[#e6ebe6] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-extrabold uppercase tracking-wider text-[11px] text-[#171c18]">
                Shipment Details
              </span>
              <button
                type="button"
                onClick={() => setEditingDetails((prev) => !prev)}
                className="text-[11px] font-bold text-[#1b5e20] hover:underline"
              >
                {editingDetails ? 'Close Editor' : 'Edit Courier / Tracking / Dates'}
              </button>
            </div>
            {editingDetails && (
              <form onSubmit={handleDetailsSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#e6ebe6]">
                <div>
                  <label className="font-bold block mb-1">Courier Provider</label>
                  <select
                    value={editProviderId}
                    onChange={(e) => setEditProviderId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    {providers
                      .filter((p) => p.active || p.id === shipment.courierProviderId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {!p.active ? '(Disabled)' : ''}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Tracking Number</label>
                  <input
                    value={editTrackingNumber}
                    onChange={(e) => setEditTrackingNumber(e.target.value)}
                    maxLength={80}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Manual Tracking URL (optional)</label>
                  <input
                    type="url"
                    value={editManualUrl}
                    onChange={(e) => setEditManualUrl(e.target.value)}
                    maxLength={500}
                    placeholder="Leave blank to use provider verified template"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Dispatch Date</label>
                  <input
                    type="date"
                    value={editDispatchDate}
                    onChange={(e) => setEditDispatchDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={editExpectedDate}
                    onChange={(e) => setEditExpectedDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Notes</label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingDetails ? 'Saving...' : 'Save Details'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Customer WhatsApp Notification Composer */}
        <div className="border border-[#e6ebe6] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[11px] text-[#171c18]">
              <MessageCircle className="w-4 h-4 text-[#1b5e20]" />
              <span>Prepare Customer WhatsApp Notification</span>
            </div>
            <select
              value={notifTrigger}
              onChange={(e) => setNotifTrigger(e.target.value as CourierNotificationTrigger)}
              className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px] font-semibold"
            >
              {(Object.keys(NOTIFICATION_TRIGGER_LABELS) as CourierNotificationTrigger[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {NOTIFICATION_TRIGGER_LABELS[key]}
                  </option>
                )
              )}
            </select>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-[11px] bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg p-3 text-[#171c18] leading-relaxed">
            {whatsappDraft.message}
          </pre>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-[#717a6d]">
              Opens a pre-filled WhatsApp draft for your review. No message is marked sent automatically.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] font-bold text-[#171c18]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedMsg ? 'Copied' : 'Copy Text'}</span>
              </button>
              {whatsappDraft.url ? (
                <a
                  href={whatsappDraft.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Open in WhatsApp</span>
                </a>
              ) : (
                <span className="text-[10px] text-[#ba1a1a] font-semibold">
                  Customer phone number is invalid for WhatsApp.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Chronological Immutable Tracking History */}
        <div className="space-y-2.5 pt-2 border-t border-[#e6ebe6]">
          <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[11px] text-[#171c18]">
            <Clock className="w-4 h-4 text-[#1b5e20]" />
            <span>Chronological Tracking History (Immutable)</span>
          </div>
          {timeline.length === 0 ? (
            <p className="text-[11px] text-[#717a6d]">No tracking events recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {timeline.map((evt) => (
                <div
                  key={evt.id}
                  className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${COURIER_STATUS_META[evt.status].badgeClass}`}
                    >
                      {COURIER_STATUS_META[evt.status].label}
                    </span>
                    <span className="text-[10px] text-[#717a6d]">
                      {evt.createdAt ? new Date(evt.createdAt).toLocaleString() : ''}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#171c18] flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#1b5e20]">{evt.updatedByEmail}</span>
                    <span className="text-[#717a6d] uppercase text-[9px] font-bold">
                      {evt.eventType.replace(/_/g, ' ')}
                    </span>
                    {evt.location && (
                      <span className="inline-flex items-center gap-0.5 text-[#4a554a]">
                        <MapPin className="w-3 h-3" />
                        {evt.location}
                      </span>
                    )}
                    {evt.trackingNumber && (
                      <span className="font-mono text-[10px] text-[#4a554a]">
                        TN: {evt.trackingNumber}
                      </span>
                    )}
                  </div>
                  {evt.notes && <p className="text-[11px] text-[#4a554a]">{evt.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
