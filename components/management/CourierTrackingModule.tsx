'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  computeCourierDashboardStats,
  COURIER_STATUS_META,
  COURIER_STATUS_OPTIONS,
  downloadCourierShipmentsCsv,
  validateSafeHttpUrl,
} from '@/lib/courier-engine';
import { fetchCourierTrackingData, logCourierExportApi } from '@/lib/courier-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingEvent,
  OrderRecord,
} from '@/lib/types';
import { CourierProvidersPanel } from './courier/CourierProvidersPanel';
import { CreateDispatchModal } from './courier/CreateDispatchModal';
import { ShipmentDetailDrawer } from './courier/ShipmentDetailDrawer';

type CourierTab = 'shipments' | 'providers' | 'history' | 'reports';

export function CourierTrackingModule({
  orders,
  canReadOrders,
}: {
  orders: OrderRecord[];
  canReadOrders: boolean;
}) {
  const { role, hasPermission } = useAdminAuth();
  const basePath = role === 'owner' ? '/owner' : '/director';
  const canCreate = role === 'owner' || hasPermission('courierTracking', 'create');
  const canEdit = role === 'owner' || hasPermission('courierTracking', 'edit');
  const canExport = role === 'owner' || hasPermission('courierTracking', 'export');

  const [tab, setTab] = useState<CourierTab>('shipments');
  const [providers, setProviders] = useState<CourierProvider[]>([]);
  const [shipments, setShipments] = useState<CourierShipment[]>([]);
  const [events, setEvents] = useState<CourierTrackingEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CourierShipmentStatus>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals / Drawers
  const [createOpen, setCreateOpen] = useState(false);
  const [initialOrderId, setInitialOrderId] = useState<string | undefined>(undefined);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCourierTrackingData();
      setProviders(data.providers);
      setShipments(data.shipments);
      setEvents(data.events);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to load Courier & Tracking data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchCourierTrackingData()
      .then((data) => {
        if (!active) return;
        setProviders(data.providers);
        setShipments(data.shipments);
        setEvents(data.events);
        if (typeof window !== 'undefined') {
          const sp = new URLSearchParams(window.location.search);
          const sid = sp.get('shipmentId');
          const oid = sp.get('orderId');
          const act = sp.get('action');
          if (sid && data.shipments.some((s) => s.id === sid)) {
            setSelectedShipmentId(sid);
          } else if (oid) {
            setSearchQuery(oid);
            if (act === 'create' && canCreate) {
              setInitialOrderId(oid);
              setCreateOpen(true);
            }
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(toSafeUserMessage(err, 'Unable to load Courier & Tracking data.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canCreate]);

  const stats = useMemo(() => computeCourierDashboardStats(shipments), [shipments]);

  const filteredShipments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shipments.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (providerFilter !== 'all' && s.courierProviderId !== providerFilter) return false;
      if (dateFrom && s.dispatchDate < dateFrom) return false;
      if (dateTo && s.dispatchDate > dateTo) return false;
      if (!q) return true;
      return (
        s.shipmentNumber.toLowerCase().includes(q) ||
        s.orderReference.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q) ||
        (s.trackingNumber || '').toLowerCase().includes(q) ||
        s.courierProviderName.toLowerCase().includes(q)
      );
    });
  }, [dateFrom, dateTo, providerFilter, searchQuery, shipments, statusFilter]);

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.id === selectedShipmentId) || null,
    [selectedShipmentId, shipments]
  );

  const reportByCourier = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        total: number;
        inTransit: number;
        delivered: number;
        failed: number;
        returned: number;
      }
    >();
    for (const s of filteredShipments) {
      const prev = map.get(s.courierProviderId) || {
        name: s.courierProviderName,
        total: 0,
        inTransit: 0,
        delivered: 0,
        failed: 0,
        returned: 0,
      };
      prev.total += 1;
      if (s.status === 'handed_over' || s.status === 'in_transit' || s.status === 'out_for_delivery') {
        prev.inTransit += 1;
      } else if (s.status === 'delivered') {
        prev.delivered += 1;
      } else if (s.status === 'delivery_failed') {
        prev.failed += 1;
      } else if (s.status === 'returned') {
        prev.returned += 1;
      }
      map.set(s.courierProviderId, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredShipments]);

  const handleExportCsv = async () => {
    if (!canExport || exporting || filteredShipments.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      downloadCourierShipmentsCsv(filteredShipments);
      await logCourierExportApi(filteredShipments.length).catch(() => undefined);
      setNotice(`Exported ${filteredShipments.length} shipment record(s) to CSV.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to export CSV report.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Shipments', value: stats.total, accent: 'text-[#171c18]' },
          { label: 'Pending Dispatch', value: stats.pendingDispatch, accent: 'text-[#8d6e00]' },
          { label: 'In Transit', value: stats.handedOver + stats.inTransit, accent: 'text-[#0d47a1]' },
          { label: 'Out for Delivery', value: stats.outForDelivery, accent: 'text-[#4527a0]' },
          { label: 'Delivered', value: stats.delivered, accent: 'text-[#1b5e20]' },
          { label: 'Failed Deliveries', value: stats.failedDeliveries, accent: 'text-[#bf360c]' },
          { label: 'Returned', value: stats.returned, accent: 'text-[#93000a]' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white rounded-xl border border-[#e6ebe6] p-3.5 shadow-2xs"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d] leading-tight">
              {kpi.label}
            </div>
            <div className={`text-2xl font-extrabold tabular-nums mt-1 ${kpi.accent}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Notices */}
      {notice && (
        <div className="p-3 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] font-bold underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ef9a9a] text-[#93000a] text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-[11px] font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white p-1 rounded-xl border border-[#e6ebe6] gap-1 flex-wrap">
          {(
            [
              { key: 'shipments', label: 'Shipments', icon: Truck },
              { key: 'providers', label: 'Courier Providers', icon: CheckCircle2 },
              { key: 'history', label: 'Tracking History', icon: Clock },
              { key: 'reports', label: 'Delivery Reports', icon: BarChart3 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  tab === item.key
                    ? 'bg-[#1b5e20] text-white'
                    : 'text-[#4a554a] hover:bg-[#f5f7f5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#f5f7f5] text-xs font-bold text-[#4a554a]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {canExport && (
            <button
              type="button"
              disabled={exporting || filteredShipments.length === 0}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-xs font-bold text-[#171c18] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#1b5e20]" />
              <span>Export CSV</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setInitialOrderId(undefined);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create Dispatch</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters (shared across Shipments & Reports) */}
      {(tab === 'shipments' || tab === 'reports') && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Order ID, Shipment #, Customer, Tracking #..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CourierShipmentStatus)}
            className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
          >
            <option value="all">All Statuses</option>
            {COURIER_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {COURIER_STATUS_META[st].label}
              </option>
            ))}
          </select>
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
          >
            <option value="all">All Couriers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-1/2 h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px]"
              title="Dispatch date from"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-1/2 h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px]"
              title="Dispatch date to"
            />
          </div>
        </div>
      )}

      {/* TAB: Shipments */}
      {tab === 'shipments' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-[#4a554a]">Loading courier shipments...</div>
          ) : filteredShipments.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Truck className="w-8 h-8 text-[#a5d6a7] mx-auto" />
              <p className="text-sm font-bold text-[#171c18]">No shipments found</p>
              <p className="text-xs text-[#4a554a]">
                {shipments.length === 0
                  ? 'Add a courier provider and create your first dispatch from an existing order.'
                  : 'Try adjusting your search or filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Shipment / Order</th>
                    <th className="py-3 px-4 font-extrabold">Customer</th>
                    <th className="py-3 px-4 font-extrabold">Courier &amp; Tracking</th>
                    <th className="py-3 px-4 font-extrabold">Dispatch</th>
                    <th className="py-3 px-4 font-extrabold">Status</th>
                    <th className="py-3 px-4 font-extrabold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {filteredShipments.map((s) => {
                    const safeUrl =
                      s.trackingUrl && validateSafeHttpUrl(s.trackingUrl).ok ? s.trackingUrl : null;
                    return (
                      <tr key={s.id} className="hover:bg-[#f5f7f5]/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-[#1b5e20]">{s.shipmentNumber}</div>
                          <div className="text-[10px] text-[#4a554a] font-mono">
                            {s.orderReference} &bull; {s.parcelLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#171c18]">{s.customerName}</div>
                          <div className="text-[11px] text-[#4a554a]">
                            {s.city}, {s.district} &bull; {s.customerPhone}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#171c18]">{s.courierProviderName}</div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#1b5e20]">
                            <span>{s.trackingNumber || 'Pending TN'}</span>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#0d47a1] hover:underline"
                                title="Open courier tracking link"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#4a554a] tabular-nums">
                          <div>{s.dispatchDate}</div>
                          {s.expectedDeliveryDate && (
                            <div className="text-[10px] text-[#717a6d]">
                              ETA: {s.expectedDeliveryDate}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${COURIER_STATUS_META[s.status].badgeClass}`}
                          >
                            {COURIER_STATUS_META[s.status].label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentId(s.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] hover:text-[#1b5e20] font-bold text-[11px]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect</span>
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

      {/* TAB: Courier Providers */}
      {tab === 'providers' && (
        <CourierProvidersPanel
          providers={providers}
          canCreate={canCreate}
          canEdit={canEdit}
          onSaved={(saved) => {
            setProviders((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              const next = exists
                ? prev.map((p) => (p.id === saved.id ? saved : p))
                : [...prev, saved];
              return next.sort((a, b) => a.name.localeCompare(b.name));
            });
          }}
          onNotice={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg || null)}
        />
      )}

      {/* TAB: Tracking History */}
      {tab === 'history' && (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
          <div className="p-4 border-b border-[#e6ebe6]">
            <h3 className="text-sm font-extrabold text-[#171c18]">
              Immutable Tracking Event History
            </h3>
            <p className="text-xs text-[#4a554a]">
              Chronological append-only log of all shipment creations, detail edits, and status transitions.
            </p>
          </div>
          {events.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#4a554a]">
              No tracking events have been recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#e6ebe6] text-xs">
              {events.map((evt) => (
                <div
                  key={evt.id}
                  className="p-3.5 flex flex-wrap items-start justify-between gap-3 hover:bg-[#f5f7f5]/60"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedShipmentId(evt.shipmentId)}
                        className="font-mono font-bold text-[#1b5e20] hover:underline"
                      >
                        {evt.shipmentNumber}
                      </button>
                      <span className="font-mono text-[10px] text-[#717a6d]">
                        Order {evt.orderReference}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${COURIER_STATUS_META[evt.status].badgeClass}`}
                      >
                        {COURIER_STATUS_META[evt.status].label}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4a554a]">
                      <span className="font-semibold text-[#171c18]">{evt.updatedByEmail}</span>{' '}
                      ({evt.updatedByRole}) &bull; {evt.eventType.replace(/_/g, ' ')}
                      {evt.location ? ` • ${evt.location}` : ''}
                      {evt.trackingNumber ? ` • TN: ${evt.trackingNumber}` : ''}
                    </div>
                    {evt.notes && <p className="text-[11px] text-[#717a6d]">{evt.notes}</p>}
                  </div>
                  <div className="text-[10px] text-[#717a6d] shrink-0">
                    {evt.createdAt ? new Date(evt.createdAt).toLocaleString() : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: Delivery Reports */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
            <div className="p-4 border-b border-[#e6ebe6] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#171c18]">
                  Delivery Performance by Courier Provider
                </h3>
                <p className="text-xs text-[#4a554a]">
                  Filtered results: {filteredShipments.length} shipment(s).
                </p>
              </div>
              {canExport && (
                <button
                  type="button"
                  disabled={exporting || filteredShipments.length === 0}
                  onClick={() => void handleExportCsv()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Filtered CSV</span>
                </button>
              )}
            </div>
            {reportByCourier.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#4a554a]">
                No shipment records match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">Courier Provider</th>
                      <th className="py-3 px-4 font-extrabold text-right">Total</th>
                      <th className="py-3 px-4 font-extrabold text-right">In Transit</th>
                      <th className="py-3 px-4 font-extrabold text-right">Delivered</th>
                      <th className="py-3 px-4 font-extrabold text-right">Failed</th>
                      <th className="py-3 px-4 font-extrabold text-right">Returned</th>
                      <th className="py-3 px-4 font-extrabold text-right">Delivery Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6ebe6]">
                    {reportByCourier.map((r) => {
                      const rate = r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0;
                      return (
                        <tr key={r.name}>
                          <td className="py-3 px-4 font-bold text-[#171c18]">{r.name}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{r.total}</td>
                          <td className="py-3 px-4 text-right tabular-nums text-[#0d47a1]">{r.inTransit}</td>
                          <td className="py-3 px-4 text-right tabular-nums text-[#1b5e20] font-bold">{r.delivered}</td>
                          <td className="py-3 px-4 text-right tabular-nums text-[#bf360c]">{r.failed}</td>
                          <td className="py-3 px-4 text-right tabular-nums text-[#93000a]">{r.returned}</td>
                          <td className="py-3 px-4 text-right tabular-nums font-bold">{rate}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {createOpen && (
        <CreateDispatchModal
          orders={orders}
          canReadOrders={canReadOrders}
          providers={providers}
          existingShipments={shipments}
          initialOrderId={initialOrderId}
          onClose={() => setCreateOpen(false)}
          onCreated={(shipment, event, duplicate) => {
            setCreateOpen(false);
            setShipments((prev) =>
              prev.some((s) => s.id === shipment.id) ? prev : [shipment, ...prev]
            );
            setEvents((prev) =>
              prev.some((e) => e.id === event.id) ? prev : [event, ...prev]
            );
            setSelectedShipmentId(shipment.id);
            setNotice(
              duplicate
                ? `Existing dispatch ${shipment.shipmentNumber} returned for repeated request.`
                : `Created courier dispatch ${shipment.shipmentNumber} for order ${shipment.orderReference}.`
            );
          }}
        />
      )}

      {selectedShipment && (
        <ShipmentDetailDrawer
          shipment={selectedShipment}
          events={events}
          providers={providers}
          basePath={basePath}
          canEdit={canEdit}
          canViewOrders={canReadOrders}
          onClose={() => setSelectedShipmentId(null)}
          onUpdated={(updated, event, msg) => {
            setShipments((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            setEvents((prev) =>
              prev.some((e) => e.id === event.id) ? prev : [event, ...prev]
            );
            setNotice(msg);
          }}
        />
      )}
    </div>
  );
}
