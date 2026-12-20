import { auth } from './firebase';
import {
  LandedCostAllocationMethod,
  LandedCostCalculationSnapshot,
  LandedCostCustomCategory,
  LandedCostDocumentRef,
  LandedCostExpenseGroup,
  LandedCostShipment,
  LandedCostShipmentItem,
  LandedCostShipmentStatus,
  LandedCostShippingMethod,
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
  const res = await fetch('/api/landed-cost', {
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

export interface ShipmentExpenseInput {
  expenseId: string;
  group: LandedCostExpenseGroup;
  categoryId: string;
  categoryLabel: string;
  description: string;
  currency: string;
  exchangeRateToLkr: number;
  amountForeign: number;
  allocationMethod: LandedCostAllocationMethod;
  referenceNo?: string;
}

export interface SaveShipmentPayload {
  shipmentId?: string;
  expectedRevision?: number;
  requestKey?: string;
  shipmentReference: string;
  supplierId: string;
  supplierName: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  originCountry: string;
  destinationWarehouse: string;
  shippingMethod: LandedCostShippingMethod;
  currency: string;
  exchangeRateToLkr: number;
  shipmentDate: string;
  estimatedArrivalDate?: string;
  actualArrivalDate?: string;
  status: LandedCostShipmentStatus;
  notes?: string;
  documents: LandedCostDocumentRef[];
  items: LandedCostShipmentItem[];
  expenses: ShipmentExpenseInput[];
}

export async function fetchLandedCostData(): Promise<{
  ok: true;
  role: 'owner' | 'director';
  shipments: LandedCostShipment[];
  categories: LandedCostCustomCategory[];
}> {
  return callApi('GET');
}

export async function previewLandedCostApi(payload: {
  currency: string;
  exchangeRateToLkr: number;
  items: LandedCostShipmentItem[];
  expenses: ShipmentExpenseInput[];
}): Promise<{ ok: true; snapshot: LandedCostCalculationSnapshot }> {
  return callApi('POST', { action: 'calculate_preview', ...payload });
}

export async function createShipmentApi(
  payload: SaveShipmentPayload
): Promise<{ ok: true; shipment: LandedCostShipment; duplicate?: boolean }> {
  return callApi('POST', { action: 'create_shipment', ...payload });
}

export async function updateShipmentApi(
  payload: SaveShipmentPayload
): Promise<{ ok: true; shipment: LandedCostShipment }> {
  return callApi('POST', { action: 'update_shipment', ...payload });
}

export async function finalizeShipmentApi(
  shipmentId: string,
  expectedRevision?: number
): Promise<{ ok: true; alreadyFinalized?: boolean; shipment: LandedCostShipment }> {
  return callApi('POST', {
    action: 'finalize_shipment',
    shipmentId,
    expectedRevision,
  });
}

export async function cancelShipmentApi(
  shipmentId: string,
  reason: string
): Promise<{ ok: true; alreadyCancelled?: boolean; shipment: LandedCostShipment }> {
  return callApi('POST', {
    action: 'cancel_shipment',
    shipmentId,
    reason,
  });
}

export async function createLandedCostCategoryApi(payload: {
  group: LandedCostExpenseGroup;
  label: string;
  description?: string;
  defaultAllocationMethod: LandedCostAllocationMethod;
}): Promise<{ ok: true; category: LandedCostCustomCategory }> {
  return callApi('POST', { action: 'create_category', ...payload });
}

export async function toggleLandedCostCategoryApi(
  categoryId: string,
  active: boolean
): Promise<{ ok: true; category: LandedCostCustomCategory }> {
  return callApi('POST', { action: 'toggle_category', categoryId, active });
}

export async function logLandedCostExportApi(payload: {
  reportType: string;
  format: 'csv' | 'pdf';
  shipmentReference?: string;
}): Promise<void> {
  await callApi('POST', { action: 'log_export', ...payload });
}
