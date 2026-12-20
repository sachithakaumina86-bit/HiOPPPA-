import { neutralizeCsvCell } from './data-protection-config';
import { normalizeWhatsAppDigitsStrict } from './skincare';
import {
  CourierNotificationTrigger,
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingUrlSource,
} from './types';

export const COURIER_STATUS_OPTIONS: CourierShipmentStatus[] = [
  'pending_dispatch',
  'ready_for_dispatch',
  'handed_over',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'returned',
  'cancelled',
];

export const INITIAL_ALLOWED_SHIPMENT_STATUSES: CourierShipmentStatus[] = [
  'pending_dispatch',
  'ready_for_dispatch',
  'handed_over',
];

export interface CourierStatusMeta {
  label: string;
  badgeClass: string;
  requiresTracking: boolean;
  isActive: boolean;
  isTerminal: boolean;
}

export const COURIER_STATUS_META: Record<CourierShipmentStatus, CourierStatusMeta> = {
  pending_dispatch: {
    label: 'Pending Dispatch',
    badgeClass: 'bg-[#f5f7f5] text-[#4a554a] border border-[#dce2dc]',
    requiresTracking: false,
    isActive: true,
    isTerminal: false,
  },
  ready_for_dispatch: {
    label: 'Ready for Dispatch',
    badgeClass: 'bg-[#fff8e1] text-[#8d6e00] border border-[#ffe082]',
    requiresTracking: false,
    isActive: true,
    isTerminal: false,
  },
  handed_over: {
    label: 'Handed Over to Courier',
    badgeClass: 'bg-[#e3f2fd] text-[#0d47a1] border border-[#90caf9]',
    requiresTracking: true,
    isActive: true,
    isTerminal: false,
  },
  in_transit: {
    label: 'In Transit',
    badgeClass: 'bg-[#e8f5e9] text-[#1b5e20] border border-[#a5d6a7]',
    requiresTracking: true,
    isActive: true,
    isTerminal: false,
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    badgeClass: 'bg-[#ede7f6] text-[#4527a0] border border-[#b39ddb]',
    requiresTracking: true,
    isActive: true,
    isTerminal: false,
  },
  delivered: {
    label: 'Delivered',
    badgeClass: 'bg-[#1b5e20] text-white border border-[#1b5e20]',
    requiresTracking: true,
    isActive: true,
    isTerminal: false,
  },
  delivery_failed: {
    label: 'Delivery Failed',
    badgeClass: 'bg-[#fff3e0] text-[#bf360c] border border-[#ffcc80]',
    requiresTracking: true,
    isActive: true,
    isTerminal: false,
  },
  returned: {
    label: 'Returned',
    badgeClass: 'bg-[#ffdad6]/70 text-[#93000a] border border-[#ef9a9a]',
    requiresTracking: false,
    isActive: false,
    isTerminal: true,
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-[#eceff1] text-[#455a64] border border-[#cfd8dc]',
    requiresTracking: false,
    isActive: false,
    isTerminal: true,
  },
};

export const ALLOWED_COURIER_STATUS_TRANSITIONS: Record<
  CourierShipmentStatus,
  CourierShipmentStatus[]
> = {
  pending_dispatch: ['ready_for_dispatch', 'handed_over', 'cancelled'],
  ready_for_dispatch: ['pending_dispatch', 'handed_over', 'cancelled'],
  handed_over: [
    'in_transit',
    'out_for_delivery',
    'delivered',
    'delivery_failed',
    'returned',
    'cancelled',
  ],
  in_transit: ['out_for_delivery', 'delivered', 'delivery_failed', 'returned', 'cancelled'],
  out_for_delivery: ['in_transit', 'delivered', 'delivery_failed', 'returned', 'cancelled'],
  delivery_failed: ['in_transit', 'out_for_delivery', 'delivered', 'returned', 'cancelled'],
  delivered: ['returned'],
  returned: [],
  cancelled: [],
};

export function isValidCourierShipmentStatus(value: unknown): value is CourierShipmentStatus {
  return (
    typeof value === 'string' && COURIER_STATUS_OPTIONS.includes(value as CourierShipmentStatus)
  );
}

export function isActiveCourierShipmentStatus(status: CourierShipmentStatus): boolean {
  return COURIER_STATUS_META[status].isActive;
}

export function isTerminalCourierShipmentStatus(status: CourierShipmentStatus): boolean {
  return COURIER_STATUS_META[status].isTerminal;
}

export function statusRequiresTrackingNumber(status: CourierShipmentStatus): boolean {
  return COURIER_STATUS_META[status].requiresTracking;
}

export function canTransitionCourierStatus(
  fromStatus: CourierShipmentStatus,
  toStatus: CourierShipmentStatus
): boolean {
  if (fromStatus === toStatus) return false;
  return ALLOWED_COURIER_STATUS_TRANSITIONS[fromStatus].includes(toStatus);
}

export function getAllowedNextStatuses(
  fromStatus: CourierShipmentStatus
): CourierShipmentStatus[] {
  return [...ALLOWED_COURIER_STATUS_TRANSITIONS[fromStatus]];
}

export const TRACKING_NUMBER_RE = /^[A-Za-z0-9._/-]{3,80}$/;
export const COURIER_CODE_RE = /^[A-Z0-9_-]{2,30}$/;
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeCourierCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function normalizeParcelLabel(raw: unknown): string {
  if (typeof raw !== 'string') return 'Parcel 1';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
  return cleaned || 'Parcel 1';
}

export function buildParcelKey(orderId: string, parcelLabel: string): string {
  return `${orderId.trim().toLowerCase()}::${normalizeParcelLabel(parcelLabel).toLowerCase()}`;
}

export function validateTrackingNumber(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Tracking number must be a text value.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Tracking number is required.' };
  }
  if (trimmed.length < 3 || trimmed.length > 80) {
    return { ok: false, error: 'Tracking number must be between 3 and 80 characters.' };
  }
  if (!TRACKING_NUMBER_RE.test(trimmed)) {
    return {
      ok: false,
      error: 'Tracking number may only contain letters, numbers, hyphens, underscores, dots, or slashes.',
    };
  }
  return { ok: true, value: trimmed };
}

export function validateSafeHttpUrl(
  raw: unknown,
  maxLength = 500
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'URL must be text.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL cannot be empty.' };
  }
  if (trimmed.length > maxLength) {
    return { ok: false, error: `URL cannot exceed ${maxLength} characters.` };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Please enter a valid http:// or https:// URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// tracking links are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are not allowed.' };
  }
  return { ok: true, value: parsed.toString() };
}

export function validateTrackingUrlTemplate(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Tracking URL template must be text.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Tracking URL template cannot be empty.' };
  }
  if (trimmed.length > 400) {
    return { ok: false, error: 'Tracking URL template cannot exceed 400 characters.' };
  }
  const probe = trimmed.includes('{trackingNumber}')
    ? trimmed.replaceAll('{trackingNumber}', 'TEST12345')
    : trimmed;
  const checked = validateSafeHttpUrl(probe, 460);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }
  return { ok: true, value: trimmed };
}

export function resolveTrackingUrl(params: {
  provider: Pick<CourierProvider, 'trackingUrlTemplate' | 'trackingUrlVerified'> | null;
  trackingNumber?: string;
  manualTrackingUrl?: string;
}):
  | { ok: true; url?: string; source: CourierTrackingUrlSource }
  | { ok: false; error: string } {
  const manual = typeof params.manualTrackingUrl === 'string' ? params.manualTrackingUrl.trim() : '';
  if (manual) {
    const validated = validateSafeHttpUrl(manual, 500);
    if (!validated.ok) return validated;
    return { ok: true, url: validated.value, source: 'manual' };
  }

  const tn = typeof params.trackingNumber === 'string' ? params.trackingNumber.trim() : '';
  const template = params.provider?.trackingUrlTemplate?.trim() || '';
  if (tn && template && params.provider?.trackingUrlVerified) {
    const encoded = encodeURIComponent(tn);
    const candidate = template.includes('{trackingNumber}')
      ? template.replaceAll('{trackingNumber}', encoded)
      : '';
    if (candidate) {
      const validated = validateSafeHttpUrl(candidate, 500);
      if (!validated.ok) return validated;
      return { ok: true, url: validated.value, source: 'template' };
    }
  }

  return { ok: true, url: undefined, source: 'none' };
}

export function validateIsoDateString(
  raw: unknown,
  label: string
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: `${label} is required.` };
  }
  const trimmed = raw.trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    return { ok: false, error: `${label} must be in YYYY-MM-DD format.` };
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return { ok: false, error: `${label} is not a valid calendar date.` };
  }
  return { ok: true, value: trimmed };
}

export interface CourierDashboardStats {
  total: number;
  pendingDispatch: number;
  handedOver: number;
  inTransit: number;
  outForDelivery: number;
  delivered: number;
  failedDeliveries: number;
  returned: number;
  cancelled: number;
}

export function computeCourierDashboardStats(
  shipments: readonly CourierShipment[]
): CourierDashboardStats {
  const stats: CourierDashboardStats = {
    total: shipments.length,
    pendingDispatch: 0,
    handedOver: 0,
    inTransit: 0,
    outForDelivery: 0,
    delivered: 0,
    failedDeliveries: 0,
    returned: 0,
    cancelled: 0,
  };

  for (const s of shipments) {
    switch (s.status) {
      case 'pending_dispatch':
      case 'ready_for_dispatch':
        stats.pendingDispatch += 1;
        break;
      case 'handed_over':
        stats.handedOver += 1;
        break;
      case 'in_transit':
        stats.inTransit += 1;
        break;
      case 'out_for_delivery':
        stats.outForDelivery += 1;
        break;
      case 'delivered':
        stats.delivered += 1;
        break;
      case 'delivery_failed':
        stats.failedDeliveries += 1;
        break;
      case 'returned':
        stats.returned += 1;
        break;
      case 'cancelled':
        stats.cancelled += 1;
        break;
    }
  }
  return stats;
}

export const NOTIFICATION_TRIGGER_LABELS: Record<CourierNotificationTrigger, string> = {
  dispatched: 'Parcel Dispatched',
  tracking_available: 'Tracking Number Ready',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered Confirmation',
  delivery_failed: 'Delivery Failed Notice',
};

export function suggestNotificationTriggerForStatus(
  status: CourierShipmentStatus
): CourierNotificationTrigger {
  switch (status) {
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
      return 'delivered';
    case 'delivery_failed':
      return 'delivery_failed';
    case 'handed_over':
      return 'dispatched';
    default:
      return 'tracking_available';
  }
}

export function buildCustomerNotificationMessage(
  shipment: Pick<
    CourierShipment,
    | 'orderReference'
    | 'parcelLabel'
    | 'customerName'
    | 'courierProviderName'
    | 'trackingNumber'
    | 'trackingUrl'
    | 'expectedDeliveryDate'
    | 'deliveryAddress'
    | 'city'
    | 'district'
  >,
  trigger: CourierNotificationTrigger
): string {
  const safeName = shipment.customerName || 'Valued Customer';
  const greeting = `Hello ${safeName},`;
  const orderLine = `Order Reference: ${shipment.orderReference} (${shipment.parcelLabel})`;
  const courierLine = `Courier Partner: ${shipment.courierProviderName}`;
  const trackingLine = shipment.trackingNumber
    ? `Tracking Number: ${shipment.trackingNumber}`
    : null;
  const linkLine =
    shipment.trackingUrl && validateSafeHttpUrl(shipment.trackingUrl).ok
      ? `Track Parcel: ${shipment.trackingUrl}`
      : null;
  const etaLine = shipment.expectedDeliveryDate
    ? `Expected Delivery: ${shipment.expectedDeliveryDate}`
    : null;

  const lines: string[] = [greeting, ''];

  switch (trigger) {
    case 'dispatched':
      lines.push('*HI OPPA — Your Order Has Been Dispatched*');
      lines.push('Your parcel has been handed over to our courier partner.');
      break;
    case 'tracking_available':
      lines.push('*HI OPPA — Courier Tracking Update*');
      lines.push('Your tracking details are now available for your order.');
      break;
    case 'out_for_delivery':
      lines.push('*HI OPPA — Your Parcel Is Out for Delivery*');
      lines.push('Please keep your phone reachable to receive your parcel today.');
      break;
    case 'delivered':
      lines.push('*HI OPPA — Delivery Confirmation*');
      lines.push('Your parcel has been marked as delivered. Thank you for shopping with HI OPPA!');
      break;
    case 'delivery_failed':
      lines.push('*HI OPPA — Delivery Attempt Update*');
      lines.push(
        'Our courier partner could not complete delivery. Please reply to confirm a convenient redelivery time or address check.'
      );
      break;
  }

  lines.push('', orderLine, courierLine);
  if (trackingLine) lines.push(trackingLine);
  if (linkLine) lines.push(linkLine);
  if (etaLine && trigger !== 'delivered') lines.push(etaLine);
  lines.push(`Delivery Destination: ${shipment.city}, ${shipment.district}`);
  lines.push('', 'Thank you,\nHI OPPA Customer Care');

  return lines.join('\n');
}

export function buildCustomerWhatsAppUrl(
  shipment: Pick<
    CourierShipment,
    | 'orderReference'
    | 'parcelLabel'
    | 'customerName'
    | 'customerPhone'
    | 'courierProviderName'
    | 'trackingNumber'
    | 'trackingUrl'
    | 'expectedDeliveryDate'
    | 'deliveryAddress'
    | 'city'
    | 'district'
  >,
  trigger: CourierNotificationTrigger
): {
  configured: boolean;
  url: string | null;
  digits: string;
  message: string;
} {
  const digits = normalizeWhatsAppDigitsStrict(shipment.customerPhone);
  const message = buildCustomerNotificationMessage(shipment, trigger);
  if (!digits) {
    return { configured: false, url: null, digits: '', message };
  }
  return {
    configured: true,
    url: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`,
    digits,
    message,
  };
}

export function buildCourierShipmentsCsv(shipments: readonly CourierShipment[]): string {
  const headers = [
    'Shipment Number',
    'Order Reference',
    'Parcel',
    'Customer Name',
    'Customer Phone',
    'City',
    'District',
    'Delivery Address',
    'Courier Provider',
    'Tracking Number',
    'Tracking URL',
    'URL Source',
    'Status',
    'Dispatch Date',
    'Expected Delivery',
    'Actual Delivery',
    'Notes',
    'Last Event Summary',
    'Updated By',
  ];

  const lines = [headers.map((h) => neutralizeCsvCell(h)).join(',')];
  for (const s of shipments) {
    const row = [
      s.shipmentNumber,
      s.orderReference,
      s.parcelLabel,
      s.customerName,
      s.customerPhone,
      s.city,
      s.district,
      s.deliveryAddress,
      s.courierProviderName,
      s.trackingNumber || '',
      s.trackingUrl || '',
      s.trackingUrlSource,
      COURIER_STATUS_META[s.status]?.label || s.status,
      s.dispatchDate,
      s.expectedDeliveryDate || '',
      s.actualDeliveryDate || '',
      s.notes || '',
      s.lastEventSummary || '',
      s.updatedByEmail,
    ];
    lines.push(row.map((cell) => neutralizeCsvCell(cell)).join(','));
  }
  return lines.join('\r\n');
}

export function downloadCourierShipmentsCsv(
  shipments: readonly CourierShipment[],
  filename = `hi-oppa-courier-shipments-${new Date().toISOString().slice(0, 10)}.csv`
): void {
  const csv = buildCourierShipmentsCsv(shipments);
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
