import { auth } from './firebase';
import {
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingEvent,
} from './types';

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again to continue.');
  }
  return user.getIdToken();
}

async function callApi<T>(method: 'GET' | 'POST', body?: Record<string, unknown>): Promise<T> {
  const token = await getBearerToken();
  const res = await fetch('/api/courier-tracking', {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status}).`);
  }
  return json;
}

export async function fetchCourierTrackingData(): Promise<{
  ok: true;
  role: 'owner' | 'director';
  providers: CourierProvider[];
  shipments: CourierShipment[];
  events: CourierTrackingEvent[];
}> {
  return callApi('GET');
}

export async function saveCourierProviderApi(payload: {
  providerId?: string;
  name: string;
  code: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  trackingUrlTemplate?: string;
  trackingUrlVerified: boolean;
  notes?: string;
  active: boolean;
}): Promise<{ ok: true; provider: CourierProvider }> {
  return callApi('POST', { action: 'save_provider', ...payload });
}

export async function toggleCourierProviderApi(
  providerId: string,
  active: boolean
): Promise<{ ok: true; provider: CourierProvider }> {
  return callApi('POST', { action: 'toggle_provider', providerId, active });
}

export async function createCourierShipmentApi(payload: {
  requestKey?: string;
  orderId: string;
  parcelLabel?: string;
  courierProviderId: string;
  trackingNumber?: string;
  manualTrackingUrl?: string;
  dispatchDate: string;
  expectedDeliveryDate?: string;
  status: CourierShipmentStatus;
  notes?: string;
}): Promise<{
  ok: true;
  shipment: CourierShipment;
  event: CourierTrackingEvent;
  duplicate?: boolean;
}> {
  return callApi('POST', { action: 'create_shipment', ...payload });
}

export async function updateCourierShipmentApi(payload: {
  shipmentId: string;
  expectedRevision: number;
  courierProviderId?: string;
  trackingNumber?: string;
  manualTrackingUrl?: string;
  dispatchDate?: string;
  expectedDeliveryDate?: string;
  notes?: string;
}): Promise<{ ok: true; shipment: CourierShipment; event: CourierTrackingEvent }> {
  return callApi('POST', { action: 'update_shipment', ...payload });
}

export async function updateCourierStatusApi(payload: {
  shipmentId: string;
  expectedRevision: number;
  nextStatus: CourierShipmentStatus;
  trackingNumber?: string;
  manualTrackingUrl?: string;
  location?: string;
  notes?: string;
  actualDeliveryDate?: string;
}): Promise<{ ok: true; shipment: CourierShipment; event: CourierTrackingEvent }> {
  return callApi('POST', { action: 'update_status', ...payload });
}

export async function logCourierExportApi(rowCount: number): Promise<{ ok: true }> {
  return callApi('POST', { action: 'log_export', rowCount });
}
