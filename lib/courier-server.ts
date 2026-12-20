import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import {
  buildParcelKey,
  canTransitionCourierStatus,
  COURIER_CODE_RE,
  COURIER_STATUS_META,
  INITIAL_ALLOWED_SHIPMENT_STATUSES,
  isActiveCourierShipmentStatus,
  isTerminalCourierShipmentStatus,
  isValidCourierShipmentStatus,
  normalizeCourierCode,
  normalizeParcelLabel,
  resolveTrackingUrl,
  statusRequiresTrackingNumber,
  validateIsoDateString,
  validateSafeHttpUrl,
  validateTrackingNumber,
  validateTrackingUrlTemplate,
} from './courier-engine';
import {
  beginFirestoreTransaction,
  commitFirestoreTransaction,
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  getFirestoreRestDoc,
  isRetryableTransactionError,
  rawTimestamp,
  rollbackFirestoreTransaction,
  runFirestoreRestQuery,
  SERVER_TIMESTAMP_SENTINEL,
} from './firestore-rest';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  CourierProvider,
  CourierShipment,
  CourierShipmentStatus,
  CourierTrackingEvent,
  DirectorPermissions,
  OrderRecord,
  PermissionAction,
  WorkspaceRole,
} from './types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from './verify-owner-token';

export const VALID_COURIER_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface VerifiedCourierActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
  idToken: string;
  permissions: DirectorPermissions | null;
}

export type CourierAuthOutcome =
  | { ok: true; actor: VerifiedCourierActor }
  | { ok: false; status: number; error: string };

export interface CourierRestStore {
  beginTransaction: (idToken: string) => Promise<string>;
  getDoc: typeof getFirestoreRestDoc;
  commitTransaction: typeof commitFirestoreTransaction;
  rollbackTransaction: typeof rollbackFirestoreTransaction;
  runQuery: typeof runFirestoreRestQuery;
}

export const defaultCourierRestStore: CourierRestStore = {
  beginTransaction: beginFirestoreTransaction,
  getDoc: getFirestoreRestDoc,
  commitTransaction: commitFirestoreTransaction,
  rollbackTransaction: rollbackFirestoreTransaction,
  runQuery: runFirestoreRestQuery,
};

export interface CourierOperationError {
  ok: false;
  status: number;
  error: string;
  code?: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function makeShipmentNumber(dateStr: string): string {
  const compact = dateStr.replace(/-/g, '');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SHP-${compact}-${suffix}`;
}

function buildUpdateWrite(
  collectionId: string,
  docId: string,
  payload: Record<string, unknown>
): FirestoreCommitWrite {
  const { fields, updateTransforms } = encodeFirestorePayloadWithTransforms(payload);
  return {
    update: {
      name: getDocumentResourceName(`${collectionId}/${docId}`),
      fields,
    },
    ...(updateTransforms.length > 0 ? { updateTransforms } : {}),
  };
}

function preserveTimestamps(
  data: Record<string, unknown>,
  fields: string[] = ['createdAt', 'updatedAt', 'lastEventAt']
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  for (const field of fields) {
    const v = out[field];
    if (typeof v === 'string' && v) {
      const parsed = new Date(v);
      if (!Number.isNaN(parsed.getTime())) {
        out[field] = rawTimestamp(v);
      }
    }
  }
  return out;
}

export function actorHasCourierPermission(
  actor: VerifiedCourierActor,
  action: PermissionAction
): boolean {
  if (actor.role === 'owner') return true;
  if (!actor.permissions) return false;
  const set = actor.permissions.courierTracking;
  if (!set) return false;
  if (action !== 'view' && !set.view) return false;
  return Boolean(set[action]);
}

export async function authenticateCourierActor(req: NextRequest): Promise<CourierAuthOutcome> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access Courier & Tracking Management.',
    };
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status === 'invalid') {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired authentication session. Please sign in again.',
    };
  }
  if (verification.status === 'error') {
    return {
      ok: false,
      status: 503,
      error: 'Authentication service is temporarily unavailable.',
    };
  }

  const claims = verification.user;
  if (isVerifiedOwner(claims)) {
    return {
      ok: true,
      actor: {
        uid: claims.uid,
        email: claims.email || 'hioppa.lk@gmail.com',
        role: 'owner',
        idToken,
        permissions: null,
      },
    };
  }

  const dirAccess = await resolveDirectorProfile(idToken, claims.uid, claims.email);
  if (!dirAccess.authorized || !dirAccess.permissions) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to access Courier & Tracking Management.',
    };
  }

  return {
    ok: true,
    actor: {
      uid: claims.uid,
      email: claims.email || dirAccess.profile?.email || 'director@hioppa.lk',
      role: 'director',
      idToken,
      permissions: dirAccess.permissions,
    },
  };
}

function buildAuditWrite(params: {
  actor: VerifiedCourierActor;
  action: string;
  entityType: 'courierProviders' | 'courierShipments' | 'courierReports';
  entityId: string;
  summary: string;
  previousValues?: string;
  updatedValues?: string;
}): FirestoreCommitWrite {
  const logId = makeId('aud');
  const payload: Record<string, unknown> = {
    id: logId,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email.slice(0, 160),
    actorRole: params.actor.role,
    module: 'courierTracking',
    action: sanitizeSingleLine(params.action, 60),
    entityType: params.entityType,
    entityId: sanitizeSingleLine(params.entityId, 128),
    summary: sanitizePlainText(params.summary, 400),
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };
  if (params.previousValues) {
    payload.previousValues = sanitizePlainText(params.previousValues, 520);
  }
  if (params.updatedValues) {
    payload.updatedValues = sanitizePlainText(params.updatedValues, 520);
  }
  return buildUpdateWrite('auditLogs', logId, payload);
}

function buildTrackingEventWrite(params: {
  actor: VerifiedCourierActor;
  shipmentId: string;
  shipmentNumber: string;
  orderId: string;
  orderReference: string;
  status: CourierShipmentStatus;
  previousStatus?: CourierShipmentStatus;
  eventType: 'created' | 'details_updated' | 'status_changed';
  trackingNumber?: string;
  location?: string;
  notes?: string;
}): { event: CourierTrackingEvent; write: FirestoreCommitWrite } {
  const eventId = makeId('tevt');
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id: eventId,
    shipmentId: params.shipmentId,
    shipmentNumber: params.shipmentNumber,
    orderId: params.orderId,
    orderReference: params.orderReference,
    status: params.status,
    eventType: params.eventType,
    updatedByUid: params.actor.uid,
    updatedByEmail: params.actor.email.slice(0, 160),
    updatedByRole: params.actor.role,
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };
  if (params.previousStatus) payload.previousStatus = params.previousStatus;
  if (params.trackingNumber) payload.trackingNumber = params.trackingNumber.slice(0, 80);
  if (params.location) payload.location = sanitizeSingleLine(params.location, 120);
  if (params.notes) payload.notes = sanitizePlainText(params.notes, 600);

  const event: CourierTrackingEvent = {
    id: eventId,
    shipmentId: params.shipmentId,
    shipmentNumber: params.shipmentNumber,
    orderId: params.orderId,
    orderReference: params.orderReference,
    status: params.status,
    ...(params.previousStatus ? { previousStatus: params.previousStatus } : {}),
    eventType: params.eventType,
    ...(params.trackingNumber ? { trackingNumber: params.trackingNumber.slice(0, 80) } : {}),
    ...(params.location ? { location: sanitizeSingleLine(params.location, 120) } : {}),
    ...(params.notes ? { notes: sanitizePlainText(params.notes, 600) } : {}),
    updatedByUid: params.actor.uid,
    updatedByEmail: params.actor.email.slice(0, 160),
    updatedByRole: params.actor.role,
    createdAt: nowIso,
  };

  return {
    event,
    write: buildUpdateWrite('courierTrackingEvents', eventId, payload),
  };
}

function handleStoreError(err: unknown, fallback: string): CourierOperationError {
  if (err instanceof FirestoreRestError) {
    if (err.status === 403) {
      return {
        ok: false,
        status: 403,
        error: 'You do not have permission to perform this courier tracking action.',
      };
    }
    return {
      ok: false,
      status: err.status >= 400 ? err.status : 500,
      error: toSafeUserMessage(err, fallback),
    };
  }
  return { ok: false, status: 500, error: toSafeUserMessage(err, fallback) };
}

export async function listCourierData(
  actor: VerifiedCourierActor,
  store: CourierRestStore = defaultCourierRestStore
): Promise<
  | {
      ok: true;
      providers: CourierProvider[];
      shipments: CourierShipment[];
      events: CourierTrackingEvent[];
    }
  | CourierOperationError
> {
  if (!actorHasCourierPermission(actor, 'view')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to view Courier & Tracking records.',
    };
  }
  try {
    const [providersRaw, shipmentsRaw, eventsRaw] = await Promise.all([
      store.runQuery(actor.idToken, {
        from: [{ collectionId: 'courierProviders' }],
        orderBy: [{ field: { fieldPath: 'name' }, direction: 'ASCENDING' }],
        limit: 100,
      }),
      store.runQuery(actor.idToken, {
        from: [{ collectionId: 'courierShipments' }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 300,
      }),
      store.runQuery(actor.idToken, {
        from: [{ collectionId: 'courierTrackingEvents' }],
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        limit: 500,
      }),
    ]);

    return {
      ok: true,
      providers: providersRaw.map((d) => ({ ...(d.data as unknown as CourierProvider), id: d.id })),
      shipments: shipmentsRaw.map((d) => ({ ...(d.data as unknown as CourierShipment), id: d.id })),
      events: eventsRaw.map((d) => ({ ...(d.data as unknown as CourierTrackingEvent), id: d.id })),
    };
  } catch (err) {
    return handleStoreError(err, 'Unable to load Courier & Tracking data.');
  }
}

export async function executeSaveCourierProvider(
  actor: VerifiedCourierActor,
  input: {
    providerId?: string;
    name: unknown;
    code: unknown;
    contactPerson?: unknown;
    phone?: unknown;
    email?: unknown;
    websiteUrl?: unknown;
    trackingUrlTemplate?: unknown;
    trackingUrlVerified?: unknown;
    notes?: unknown;
    active?: unknown;
  },
  store: CourierRestStore = defaultCourierRestStore
): Promise<{ ok: true; provider: CourierProvider } | CourierOperationError> {
  const isUpdate = typeof input.providerId === 'string' && input.providerId.trim().length > 0;
  const requiredPerm: PermissionAction = isUpdate ? 'edit' : 'create';
  if (!actorHasCourierPermission(actor, requiredPerm)) {
    return {
      ok: false,
      status: 403,
      error: `You do not have permission to ${isUpdate ? 'edit' : 'create'} courier providers.`,
    };
  }

  const name = sanitizeSingleLine(String(input.name ?? ''), 100);
  if (name.length < 2) {
    return { ok: false, error: 'Courier name must be at least 2 characters.', status: 400 };
  }

  const code = normalizeCourierCode(input.code);
  if (!COURIER_CODE_RE.test(code)) {
    return {
      ok: false,
      status: 400,
      error: 'Courier code must be 2–30 uppercase letters, digits, hyphens, or underscores.',
    };
  }

  const contactPerson = sanitizeSingleLine(String(input.contactPerson ?? ''), 100);
  const phone = sanitizeSingleLine(String(input.phone ?? ''), 40);
  const email = sanitizeSingleLine(String(input.email ?? ''), 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid contact email address.' };
  }

  const websiteRaw = typeof input.websiteUrl === 'string' ? input.websiteUrl.trim() : '';
  let websiteUrl = '';
  if (websiteRaw) {
    const check = validateSafeHttpUrl(websiteRaw, 300);
    if (!check.ok) return { ok: false, status: 400, error: `Website URL: ${check.error}` };
    websiteUrl = check.value;
  }

  const templateRaw =
    typeof input.trackingUrlTemplate === 'string' ? input.trackingUrlTemplate.trim() : '';
  let trackingUrlTemplate = '';
  if (templateRaw) {
    const check = validateTrackingUrlTemplate(templateRaw);
    if (!check.ok) return { ok: false, status: 400, error: check.error };
    trackingUrlTemplate = check.value;
  }

  const trackingUrlVerified = Boolean(trackingUrlTemplate && input.trackingUrlVerified === true);
  const active = input.active !== false;
  const notes = sanitizePlainText(String(input.notes ?? ''), 600);

  const providerId = isUpdate ? input.providerId!.trim() : makeId('cour');
  if (!VALID_COURIER_ID_RE.test(providerId)) {
    return { ok: false, status: 400, error: 'Invalid courier provider ID.' };
  }

  try {
    const existingList = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'courierProviders' }],
      limit: 100,
    });
    const duplicateCode = existingList.find(
      (d) => d.id !== providerId && String(d.data.code || '').toUpperCase() === code
    );
    if (duplicateCode) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_PROVIDER_CODE',
        error: `Courier code "${code}" is already used by ${String(duplicateCode.data.name || 'another provider')}.`,
      };
    }

    const tx = await store.beginTransaction(actor.idToken);
    try {
      const existingSnap = isUpdate
        ? await store.getDoc(actor.idToken, `courierProviders/${providerId}`, tx)
        : null;
      if (isUpdate && !existingSnap?.exists) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 404, error: 'Courier provider not found.' };
      }

      const existing = existingSnap?.data as Record<string, unknown> | undefined;
      const nowIso = new Date().toISOString();

      const payload: Record<string, unknown> = {
        id: providerId,
        name,
        code,
        trackingUrlVerified,
        active,
        createdByUid: isUpdate ? String(existing?.createdByUid || actor.uid) : actor.uid,
        createdByEmail: isUpdate
          ? String(existing?.createdByEmail || actor.email)
          : actor.email.slice(0, 160),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        createdAt:
          isUpdate && existing?.createdAt
            ? preserveTimestamps({ createdAt: existing.createdAt }).createdAt
            : SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };
      if (contactPerson) payload.contactPerson = contactPerson;
      if (phone) payload.phone = phone;
      if (email) payload.email = email;
      if (websiteUrl) payload.websiteUrl = websiteUrl;
      if (trackingUrlTemplate) payload.trackingUrlTemplate = trackingUrlTemplate;
      if (notes) payload.notes = notes;

      await store.commitTransaction(
        actor.idToken,
        [
          buildUpdateWrite('courierProviders', providerId, payload),
          buildAuditWrite({
            actor,
            action: isUpdate ? 'courier_provider_updated' : 'courier_provider_created',
            entityType: 'courierProviders',
            entityId: providerId,
            summary: `${isUpdate ? 'Updated' : 'Created'} courier provider ${name} (${code}) [${active ? 'active' : 'disabled'}]`,
          }),
        ],
        tx
      );

      const provider: CourierProvider = {
        id: providerId,
        name,
        code,
        ...(contactPerson ? { contactPerson } : {}),
        ...(phone ? { phone } : {}),
        ...(email ? { email } : {}),
        ...(websiteUrl ? { websiteUrl } : {}),
        ...(trackingUrlTemplate ? { trackingUrlTemplate } : {}),
        trackingUrlVerified,
        ...(notes ? { notes } : {}),
        active,
        createdByUid: String(payload.createdByUid),
        createdByEmail: String(payload.createdByEmail),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        createdAt:
          isUpdate && typeof existing?.createdAt === 'string' ? existing.createdAt : nowIso,
        updatedAt: nowIso,
      };
      return { ok: true, provider };
    } catch (inner) {
      await store.rollbackTransaction(actor.idToken, tx).catch(() => undefined);
      throw inner;
    }
  } catch (err) {
    return handleStoreError(err, 'Unable to save courier provider.');
  }
}

export async function executeToggleCourierProvider(
  actor: VerifiedCourierActor,
  providerId: unknown,
  active: unknown,
  store: CourierRestStore = defaultCourierRestStore
): Promise<{ ok: true; provider: CourierProvider } | CourierOperationError> {
  if (!actorHasCourierPermission(actor, 'edit')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to update courier providers.',
    };
  }
  const cleanId = typeof providerId === 'string' ? providerId.trim() : '';
  if (!VALID_COURIER_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid courier provider ID.' };
  }
  const nextActive = Boolean(active);

  try {
    const tx = await store.beginTransaction(actor.idToken);
    try {
      const snap = await store.getDoc(actor.idToken, `courierProviders/${cleanId}`, tx);
      if (!snap.exists || !snap.data) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 404, error: 'Courier provider not found.' };
      }
      const existing = snap.data;
      const nowIso = new Date().toISOString();
      const updated = preserveTimestamps({
        ...existing,
        active: nextActive,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });

      await store.commitTransaction(
        actor.idToken,
        [
          buildUpdateWrite('courierProviders', cleanId, updated),
          buildAuditWrite({
            actor,
            action: nextActive ? 'courier_provider_enabled' : 'courier_provider_disabled',
            entityType: 'courierProviders',
            entityId: cleanId,
            summary: `${nextActive ? 'Enabled' : 'Disabled'} courier provider ${String(existing.name || cleanId)}`,
          }),
        ],
        tx
      );

      return {
        ok: true,
        provider: {
          ...(existing as unknown as CourierProvider),
          id: cleanId,
          active: nextActive,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email.slice(0, 160),
          updatedAt: nowIso,
        },
      };
    } catch (inner) {
      await store.rollbackTransaction(actor.idToken, tx).catch(() => undefined);
      throw inner;
    }
  } catch (err) {
    return handleStoreError(err, 'Unable to update courier provider status.');
  }
}

export interface CreateCourierShipmentInput {
  requestKey?: unknown;
  orderId: unknown;
  parcelLabel?: unknown;
  courierProviderId: unknown;
  trackingNumber?: unknown;
  manualTrackingUrl?: unknown;
  dispatchDate: unknown;
  expectedDeliveryDate?: unknown;
  status?: unknown;
  notes?: unknown;
}

export async function executeCreateCourierShipment(
  actor: VerifiedCourierActor,
  input: CreateCourierShipmentInput,
  store: CourierRestStore = defaultCourierRestStore
): Promise<
  | {
      ok: true;
      shipment: CourierShipment;
      event: CourierTrackingEvent;
      duplicate?: boolean;
    }
  | CourierOperationError
> {
  if (!actorHasCourierPermission(actor, 'create')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to create courier shipments.',
    };
  }

  const orderId = typeof input.orderId === 'string' ? input.orderId.trim() : '';
  if (!VALID_COURIER_ID_RE.test(orderId)) {
    return { ok: false, status: 400, error: 'Please select a valid existing order.' };
  }

  const courierProviderId =
    typeof input.courierProviderId === 'string' ? input.courierProviderId.trim() : '';
  if (!VALID_COURIER_ID_RE.test(courierProviderId)) {
    return { ok: false, status: 400, error: 'Please select a valid courier provider.' };
  }

  const parcelLabel = normalizeParcelLabel(input.parcelLabel);
  const parcelKey = buildParcelKey(orderId, parcelLabel);

  const initialStatusRaw = input.status ?? 'pending_dispatch';
  if (
    !isValidCourierShipmentStatus(initialStatusRaw) ||
    !INITIAL_ALLOWED_SHIPMENT_STATUSES.includes(initialStatusRaw)
  ) {
    return {
      ok: false,
      status: 400,
      error:
        'Initial shipment status must be Pending Dispatch, Ready for Dispatch, or Handed Over to Courier.',
    };
  }
  const status: CourierShipmentStatus = initialStatusRaw;

  const dispatchCheck = validateIsoDateString(input.dispatchDate, 'Dispatch date');
  if (!dispatchCheck.ok) {
    return { ok: false, status: 400, error: dispatchCheck.error };
  }
  const dispatchDate = dispatchCheck.value;

  let expectedDeliveryDate: string | undefined;
  const expRaw =
    typeof input.expectedDeliveryDate === 'string' ? input.expectedDeliveryDate.trim() : '';
  if (expRaw) {
    const expCheck = validateIsoDateString(expRaw, 'Expected delivery date');
    if (!expCheck.ok) return { ok: false, status: 400, error: expCheck.error };
    if (expCheck.value < dispatchDate) {
      return {
        ok: false,
        status: 400,
        error: 'Expected delivery date cannot be earlier than the dispatch date.',
      };
    }
    expectedDeliveryDate = expCheck.value;
  }

  const trackingRaw = typeof input.trackingNumber === 'string' ? input.trackingNumber.trim() : '';
  let trackingNumber: string | undefined;
  if (trackingRaw) {
    const tnCheck = validateTrackingNumber(trackingRaw);
    if (!tnCheck.ok) return { ok: false, status: 400, error: tnCheck.error };
    trackingNumber = tnCheck.value;
  }

  if (statusRequiresTrackingNumber(status) && !trackingNumber) {
    return {
      ok: false,
      status: 400,
      error: `A valid tracking number is required before marking a parcel as ${COURIER_STATUS_META[status].label}.`,
    };
  }

  const requestKey =
    typeof input.requestKey === 'string' ? sanitizeSingleLine(input.requestKey, 128) : '';
  const notes = sanitizePlainText(String(input.notes ?? ''), 1000);

  try {
    const existingShipments = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'courierShipments' }],
      limit: 300,
    });

    if (requestKey) {
      const idemHit = existingShipments.find((d) => String(d.data.requestKey || '') === requestKey);
      if (idemHit) {
        const events = await store.runQuery(actor.idToken, {
          from: [{ collectionId: 'courierTrackingEvents' }],
          limit: 50,
        });
        const hitEvent = events.find((e) => String(e.data.shipmentId || '') === idemHit.id);
        return {
          ok: true,
          duplicate: true,
          shipment: { ...(idemHit.data as unknown as CourierShipment), id: idemHit.id },
          event: hitEvent
            ? { ...(hitEvent.data as unknown as CourierTrackingEvent), id: hitEvent.id }
            : {
                id: 'idem',
                shipmentId: idemHit.id,
                shipmentNumber: String(idemHit.data.shipmentNumber || ''),
                orderId,
                orderReference: String(idemHit.data.orderReference || orderId),
                status: idemHit.data.status as CourierShipmentStatus,
                eventType: 'created',
                updatedByUid: actor.uid,
                updatedByEmail: actor.email,
                updatedByRole: actor.role,
              },
        };
      }
    }

    const activeParcelDup = existingShipments.find(
      (d) =>
        String(d.data.parcelKey || '') === parcelKey &&
        isValidCourierShipmentStatus(d.data.status) &&
        isActiveCourierShipmentStatus(d.data.status)
    );
    if (activeParcelDup) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_ACTIVE_PARCEL',
        error: `An active dispatch record (${String(activeParcelDup.data.shipmentNumber)}) already exists for this order and parcel "${parcelLabel}". Update it or use a distinct parcel label (e.g., "Parcel 2").`,
      };
    }

    if (trackingNumber) {
      const activeTnDup = existingShipments.find(
        (d) =>
          String(d.data.courierProviderId || '') === courierProviderId &&
          String(d.data.trackingNumber || '').toLowerCase() === trackingNumber!.toLowerCase() &&
          isValidCourierShipmentStatus(d.data.status) &&
          isActiveCourierShipmentStatus(d.data.status)
      );
      if (activeTnDup) {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_TRACKING_NUMBER',
          error: `Tracking number "${trackingNumber}" is already assigned to active shipment ${String(activeTnDup.data.shipmentNumber)}.`,
        };
      }
    }

    const tx = await store.beginTransaction(actor.idToken);
    try {
      const [orderSnap, providerSnap] = await Promise.all([
        store.getDoc(actor.idToken, `orders/${orderId}`, tx),
        store.getDoc(actor.idToken, `courierProviders/${courierProviderId}`, tx),
      ]);

      if (!orderSnap.exists || !orderSnap.data) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 404, error: 'Referenced order could not be found.' };
      }
      const order = orderSnap.data as unknown as OrderRecord;
      if (order.orderStatus === 'cancelled') {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 400,
          error: 'Cannot create a courier dispatch for a cancelled order.',
        };
      }

      if (!providerSnap.exists || !providerSnap.data) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 404, error: 'Selected courier provider could not be found.' };
      }
      const provider = providerSnap.data as unknown as CourierProvider;
      if (!provider.active) {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 400,
          error: `Courier provider "${provider.name}" is currently disabled. Please select an active courier.`,
        };
      }

      const urlResolved = resolveTrackingUrl({
        provider,
        trackingNumber,
        manualTrackingUrl:
          typeof input.manualTrackingUrl === 'string' ? input.manualTrackingUrl : undefined,
      });
      if (!urlResolved.ok) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 400, error: urlResolved.error };
      }

      const shipmentId = makeId('ship');
      const shipmentNumber = makeShipmentNumber(dispatchDate);
      const nowIso = new Date().toISOString();
      const orderReference = sanitizeSingleLine(order.orderId || orderId, 80);
      const lastEventSummary = `Created as ${COURIER_STATUS_META[status].label} via ${provider.name}${
        trackingNumber ? ` (${trackingNumber})` : ''
      }`;

      const payload: Record<string, unknown> = {
        id: shipmentId,
        shipmentNumber,
        orderId,
        orderReference,
        parcelLabel,
        parcelKey,
        customerId: sanitizeSingleLine(order.customerId || orderId, 128),
        customerName: sanitizeSingleLine(order.customerName || 'Customer', 120),
        customerPhone: sanitizeSingleLine(order.customerPhone || '00000', 40),
        deliveryAddress: sanitizeSingleLine(order.addressLine || order.city || 'Sri Lanka', 300),
        city: sanitizeSingleLine(order.city || 'N/A', 80),
        district: sanitizeSingleLine(order.district || 'N/A', 60),
        courierProviderId,
        courierProviderName: sanitizeSingleLine(provider.name, 100),
        trackingUrlSource: urlResolved.source,
        dispatchDate,
        status,
        lastEventSummary: sanitizeSingleLine(lastEventSummary, 400),
        lastEventAt: SERVER_TIMESTAMP_SENTINEL,
        eventCount: 1,
        revision: 1,
        createdByUid: actor.uid,
        createdByEmail: actor.email.slice(0, 160),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        createdAt: SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };
      if (requestKey) payload.requestKey = requestKey;
      if (order.customerEmail) payload.customerEmail = sanitizeSingleLine(order.customerEmail, 160);
      if (order.postalCode) payload.postalCode = sanitizeSingleLine(order.postalCode, 20);
      if (trackingNumber) payload.trackingNumber = trackingNumber;
      if (urlResolved.url) payload.trackingUrl = urlResolved.url;
      if (expectedDeliveryDate) payload.expectedDeliveryDate = expectedDeliveryDate;
      if (notes) payload.notes = notes;

      const { event, write: eventWrite } = buildTrackingEventWrite({
        actor,
        shipmentId,
        shipmentNumber,
        orderId,
        orderReference,
        status,
        eventType: 'created',
        trackingNumber,
        notes: notes || `Shipment prepared for ${parcelLabel} via ${provider.name}.`,
      });

      await store.commitTransaction(
        actor.idToken,
        [
          buildUpdateWrite('courierShipments', shipmentId, payload),
          eventWrite,
          buildAuditWrite({
            actor,
            action: 'courier_shipment_created',
            entityType: 'courierShipments',
            entityId: shipmentId,
            summary: `Created shipment ${shipmentNumber} for order ${orderReference} (${parcelLabel}) via ${provider.name}`,
          }),
        ],
        tx
      );

      const shipment: CourierShipment = {
        id: shipmentId,
        shipmentNumber,
        ...(requestKey ? { requestKey } : {}),
        orderId,
        orderReference,
        parcelLabel,
        parcelKey,
        customerId: String(payload.customerId),
        customerName: String(payload.customerName),
        customerPhone: String(payload.customerPhone),
        ...(payload.customerEmail ? { customerEmail: String(payload.customerEmail) } : {}),
        deliveryAddress: String(payload.deliveryAddress),
        city: String(payload.city),
        district: String(payload.district),
        ...(payload.postalCode ? { postalCode: String(payload.postalCode) } : {}),
        courierProviderId,
        courierProviderName: String(payload.courierProviderName),
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(urlResolved.url ? { trackingUrl: urlResolved.url } : {}),
        trackingUrlSource: urlResolved.source,
        dispatchDate,
        ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
        status,
        ...(notes ? { notes } : {}),
        lastEventSummary: String(payload.lastEventSummary),
        lastEventAt: nowIso,
        eventCount: 1,
        revision: 1,
        createdByUid: actor.uid,
        createdByEmail: actor.email.slice(0, 160),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      return { ok: true, shipment, event };
    } catch (inner) {
      await store.rollbackTransaction(actor.idToken, tx).catch(() => undefined);
      throw inner;
    }
  } catch (err) {
    return handleStoreError(err, 'Unable to create courier shipment.');
  }
}

export async function executeUpdateShipmentDetails(
  actor: VerifiedCourierActor,
  input: {
    shipmentId: unknown;
    expectedRevision: unknown;
    courierProviderId?: unknown;
    trackingNumber?: unknown;
    manualTrackingUrl?: unknown;
    dispatchDate?: unknown;
    expectedDeliveryDate?: unknown;
    notes?: unknown;
  },
  store: CourierRestStore = defaultCourierRestStore
): Promise<
  { ok: true; shipment: CourierShipment; event: CourierTrackingEvent } | CourierOperationError
> {
  if (!actorHasCourierPermission(actor, 'edit')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to edit courier shipments.',
    };
  }

  const shipmentId = typeof input.shipmentId === 'string' ? input.shipmentId.trim() : '';
  if (!VALID_COURIER_ID_RE.test(shipmentId)) {
    return { ok: false, status: 400, error: 'Invalid shipment ID.' };
  }
  const expectedRevision = Number(input.expectedRevision);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const existingShipments = await store.runQuery(actor.idToken, {
        from: [{ collectionId: 'courierShipments' }],
        limit: 300,
      });

      const tx = await store.beginTransaction(actor.idToken);
      try {
        const snap = await store.getDoc(actor.idToken, `courierShipments/${shipmentId}`, tx);
        if (!snap.exists || !snap.data) {
          await store.rollbackTransaction(actor.idToken, tx);
          return { ok: false, status: 404, error: 'Shipment not found.' };
        }
        const existing = snap.data as unknown as CourierShipment;
        if (isTerminalCourierShipmentStatus(existing.status)) {
          await store.rollbackTransaction(actor.idToken, tx);
          return {
            ok: false,
            status: 409,
            error: `Cannot edit a ${COURIER_STATUS_META[existing.status].label} shipment.`,
          };
        }
        if (Number.isFinite(expectedRevision) && existing.revision !== expectedRevision) {
          await store.rollbackTransaction(actor.idToken, tx);
          return {
            ok: false,
            status: 409,
            code: 'REVISION_CONFLICT',
            error: 'This shipment was updated by another user. Please refresh and try again.',
          };
        }

        const nextProviderId =
          typeof input.courierProviderId === 'string' && input.courierProviderId.trim()
            ? input.courierProviderId.trim()
            : existing.courierProviderId;
        if (!VALID_COURIER_ID_RE.test(nextProviderId)) {
          await store.rollbackTransaction(actor.idToken, tx);
          return { ok: false, status: 400, error: 'Invalid courier provider.' };
        }

        const providerSnap = await store.getDoc(
          actor.idToken,
          `courierProviders/${nextProviderId}`,
          tx
        );
        if (!providerSnap.exists || !providerSnap.data) {
          await store.rollbackTransaction(actor.idToken, tx);
          return { ok: false, status: 404, error: 'Selected courier provider not found.' };
        }
        const provider = providerSnap.data as unknown as CourierProvider;
        if (nextProviderId !== existing.courierProviderId && !provider.active) {
          await store.rollbackTransaction(actor.idToken, tx);
          return {
            ok: false,
            status: 400,
            error: `Courier provider "${provider.name}" is disabled.`,
          };
        }

        let trackingNumber = existing.trackingNumber;
        if (input.trackingNumber !== undefined) {
          const tnRaw = typeof input.trackingNumber === 'string' ? input.trackingNumber.trim() : '';
          if (tnRaw) {
            const check = validateTrackingNumber(tnRaw);
            if (!check.ok) {
              await store.rollbackTransaction(actor.idToken, tx);
              return { ok: false, status: 400, error: check.error };
            }
            trackingNumber = check.value;
          } else {
            trackingNumber = undefined;
          }
        }

        if (statusRequiresTrackingNumber(existing.status) && !trackingNumber) {
          await store.rollbackTransaction(actor.idToken, tx);
          return {
            ok: false,
            status: 400,
            error: `Tracking number cannot be cleared while shipment is ${COURIER_STATUS_META[existing.status].label}.`,
          };
        }

        if (trackingNumber) {
          const dupTn = existingShipments.find(
            (d) =>
              d.id !== shipmentId &&
              String(d.data.courierProviderId || '') === nextProviderId &&
              String(d.data.trackingNumber || '').toLowerCase() === trackingNumber!.toLowerCase() &&
              isValidCourierShipmentStatus(d.data.status) &&
              isActiveCourierShipmentStatus(d.data.status)
          );
          if (dupTn) {
            await store.rollbackTransaction(actor.idToken, tx);
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_TRACKING_NUMBER',
              error: `Tracking number "${trackingNumber}" is already assigned to active shipment ${String(dupTn.data.shipmentNumber)}.`,
            };
          }
        }

        const urlResolved = resolveTrackingUrl({
          provider,
          trackingNumber,
          manualTrackingUrl:
            input.manualTrackingUrl !== undefined
              ? String(input.manualTrackingUrl ?? '')
              : existing.trackingUrlSource === 'manual'
              ? existing.trackingUrl
              : undefined,
        });
        if (!urlResolved.ok) {
          await store.rollbackTransaction(actor.idToken, tx);
          return { ok: false, status: 400, error: urlResolved.error };
        }

        let dispatchDate = existing.dispatchDate;
        if (input.dispatchDate !== undefined) {
          const dCheck = validateIsoDateString(input.dispatchDate, 'Dispatch date');
          if (!dCheck.ok) {
            await store.rollbackTransaction(actor.idToken, tx);
            return { ok: false, status: 400, error: dCheck.error };
          }
          dispatchDate = dCheck.value;
        }

        let expectedDeliveryDate = existing.expectedDeliveryDate;
        if (input.expectedDeliveryDate !== undefined) {
          const rawExp =
            typeof input.expectedDeliveryDate === 'string'
              ? input.expectedDeliveryDate.trim()
              : '';
          if (rawExp) {
            const eCheck = validateIsoDateString(rawExp, 'Expected delivery date');
            if (!eCheck.ok) {
              await store.rollbackTransaction(actor.idToken, tx);
              return { ok: false, status: 400, error: eCheck.error };
            }
            if (eCheck.value < dispatchDate) {
              await store.rollbackTransaction(actor.idToken, tx);
              return {
                ok: false,
                status: 400,
                error: 'Expected delivery date cannot be earlier than dispatch date.',
              };
            }
            expectedDeliveryDate = eCheck.value;
          } else {
            expectedDeliveryDate = undefined;
          }
        }

        const notes =
          input.notes !== undefined
            ? sanitizePlainText(String(input.notes ?? ''), 1000)
            : existing.notes;
        const nextRevision = existing.revision + 1;
        const nextEventCount = existing.eventCount + 1;
        const lastEventSummary = `Updated shipment details (${provider.name}${
          trackingNumber ? ` · ${trackingNumber}` : ''
        })`;
        const nowIso = new Date().toISOString();

        const payload: Record<string, unknown> = preserveTimestamps({
          ...(existing as unknown as Record<string, unknown>),
          courierProviderId: nextProviderId,
          courierProviderName: sanitizeSingleLine(provider.name, 100),
          trackingUrlSource: urlResolved.source,
          dispatchDate,
          lastEventSummary: sanitizeSingleLine(lastEventSummary, 400),
          lastEventAt: SERVER_TIMESTAMP_SENTINEL,
          eventCount: nextEventCount,
          revision: nextRevision,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email.slice(0, 160),
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        });
        if (trackingNumber) payload.trackingNumber = trackingNumber;
        else delete payload.trackingNumber;
        if (urlResolved.url) payload.trackingUrl = urlResolved.url;
        else delete payload.trackingUrl;
        if (expectedDeliveryDate) payload.expectedDeliveryDate = expectedDeliveryDate;
        else delete payload.expectedDeliveryDate;
        if (notes) payload.notes = notes;
        else delete payload.notes;

        const { event, write: eventWrite } = buildTrackingEventWrite({
          actor,
          shipmentId,
          shipmentNumber: existing.shipmentNumber,
          orderId: existing.orderId,
          orderReference: existing.orderReference,
          status: existing.status,
          eventType: 'details_updated',
          trackingNumber,
          notes: `Details updated: courier ${provider.name}${trackingNumber ? `, tracking ${trackingNumber}` : ''}.`,
        });

        await store.commitTransaction(
          actor.idToken,
          [
            buildUpdateWrite('courierShipments', shipmentId, payload),
            eventWrite,
            buildAuditWrite({
              actor,
              action: 'courier_shipment_updated',
              entityType: 'courierShipments',
              entityId: shipmentId,
              summary: `Updated details for ${existing.shipmentNumber} (order ${existing.orderReference})`,
            }),
          ],
          tx
        );

        const shipment: CourierShipment = {
          ...existing,
          courierProviderId: nextProviderId,
          courierProviderName: sanitizeSingleLine(provider.name, 100),
          trackingNumber,
          trackingUrl: urlResolved.url,
          trackingUrlSource: urlResolved.source,
          dispatchDate,
          expectedDeliveryDate,
          notes,
          lastEventSummary,
          lastEventAt: nowIso,
          eventCount: nextEventCount,
          revision: nextRevision,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email.slice(0, 160),
          updatedAt: nowIso,
        };
        return { ok: true, shipment, event };
      } catch (inner) {
        await store.rollbackTransaction(actor.idToken, tx).catch(() => undefined);
        throw inner;
      }
    } catch (err) {
      if (isRetryableTransactionError(err) && attempt === 0) continue;
      return handleStoreError(err, 'Unable to update shipment details.');
    }
  }

  return { ok: false, status: 409, error: 'Please retry saving your shipment update.' };
}

export async function executeRecordTrackingStatus(
  actor: VerifiedCourierActor,
  input: {
    shipmentId: unknown;
    expectedRevision: unknown;
    nextStatus: unknown;
    trackingNumber?: unknown;
    manualTrackingUrl?: unknown;
    location?: unknown;
    notes?: unknown;
    actualDeliveryDate?: unknown;
  },
  store: CourierRestStore = defaultCourierRestStore
): Promise<
  { ok: true; shipment: CourierShipment; event: CourierTrackingEvent } | CourierOperationError
> {
  if (!actorHasCourierPermission(actor, 'edit')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to update tracking statuses.',
    };
  }

  const shipmentId = typeof input.shipmentId === 'string' ? input.shipmentId.trim() : '';
  if (!VALID_COURIER_ID_RE.test(shipmentId)) {
    return { ok: false, status: 400, error: 'Invalid shipment ID.' };
  }
  if (!isValidCourierShipmentStatus(input.nextStatus)) {
    return { ok: false, status: 400, error: 'Invalid target shipment status.' };
  }
  const nextStatus: CourierShipmentStatus = input.nextStatus;
  const expectedRevision = Number(input.expectedRevision);
  const location = sanitizeSingleLine(String(input.location ?? ''), 120);
  const notes = sanitizePlainText(String(input.notes ?? ''), 600);

  let actualDeliveryDate: string | undefined;
  if (typeof input.actualDeliveryDate === 'string' && input.actualDeliveryDate.trim()) {
    const check = validateIsoDateString(input.actualDeliveryDate, 'Actual delivery date');
    if (!check.ok) return { ok: false, status: 400, error: check.error };
    actualDeliveryDate = check.value;
  } else if (nextStatus === 'delivered') {
    actualDeliveryDate = new Date().toISOString().slice(0, 10);
  }

  try {
    const existingShipments = await store.runQuery(actor.idToken, {
      from: [{ collectionId: 'courierShipments' }],
      limit: 300,
    });

    const tx = await store.beginTransaction(actor.idToken);
    try {
      const snap = await store.getDoc(actor.idToken, `courierShipments/${shipmentId}`, tx);
      if (!snap.exists || !snap.data) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 404, error: 'Shipment not found.' };
      }
      const existing = snap.data as unknown as CourierShipment;
      if (isTerminalCourierShipmentStatus(existing.status)) {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 409,
          error: `Shipment ${existing.shipmentNumber} is already ${COURIER_STATUS_META[existing.status].label} and cannot transition further.`,
        };
      }
      if (Number.isFinite(expectedRevision) && existing.revision !== expectedRevision) {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 409,
          code: 'REVISION_CONFLICT',
          error: 'This shipment was updated by another user. Please refresh and try again.',
        };
      }
      if (!canTransitionCourierStatus(existing.status, nextStatus)) {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 400,
          code: 'INVALID_STATUS_TRANSITION',
          error: `Cannot transition shipment from ${COURIER_STATUS_META[existing.status].label} to ${COURIER_STATUS_META[nextStatus].label}.`,
        };
      }

      const providerSnap = await store.getDoc(
        actor.idToken,
        `courierProviders/${existing.courierProviderId}`,
        tx
      );
      const provider = providerSnap.exists
        ? (providerSnap.data as unknown as CourierProvider)
        : null;

      let trackingNumber = existing.trackingNumber;
      if (typeof input.trackingNumber === 'string' && input.trackingNumber.trim()) {
        const tnCheck = validateTrackingNumber(input.trackingNumber);
        if (!tnCheck.ok) {
          await store.rollbackTransaction(actor.idToken, tx);
          return { ok: false, status: 400, error: tnCheck.error };
        }
        trackingNumber = tnCheck.value;
      }

      if (statusRequiresTrackingNumber(nextStatus) && !trackingNumber) {
        await store.rollbackTransaction(actor.idToken, tx);
        return {
          ok: false,
          status: 400,
          error: `A valid tracking number is required before transitioning to ${COURIER_STATUS_META[nextStatus].label}.`,
        };
      }

      if (trackingNumber && trackingNumber !== existing.trackingNumber) {
        const dupTn = existingShipments.find(
          (d) =>
            d.id !== shipmentId &&
            String(d.data.courierProviderId || '') === existing.courierProviderId &&
            String(d.data.trackingNumber || '').toLowerCase() === trackingNumber!.toLowerCase() &&
            isValidCourierShipmentStatus(d.data.status) &&
            isActiveCourierShipmentStatus(d.data.status)
        );
        if (dupTn) {
          await store.rollbackTransaction(actor.idToken, tx);
          return {
            ok: false,
            status: 409,
            code: 'DUPLICATE_TRACKING_NUMBER',
            error: `Tracking number "${trackingNumber}" is already used by active shipment ${String(dupTn.data.shipmentNumber)}.`,
          };
        }
      }

      const urlResolved = resolveTrackingUrl({
        provider,
        trackingNumber,
        manualTrackingUrl:
          typeof input.manualTrackingUrl === 'string' && input.manualTrackingUrl.trim()
            ? input.manualTrackingUrl
            : existing.trackingUrlSource === 'manual'
            ? existing.trackingUrl
            : undefined,
      });
      if (!urlResolved.ok) {
        await store.rollbackTransaction(actor.idToken, tx);
        return { ok: false, status: 400, error: urlResolved.error };
      }

      const nextRevision = existing.revision + 1;
      const nextEventCount = existing.eventCount + 1;
      const lastEventSummary = `${COURIER_STATUS_META[nextStatus].label}${
        location ? ` — ${location}` : ''
      }${notes ? `: ${notes.slice(0, 120)}` : ''}`;
      const nowIso = new Date().toISOString();

      const payload: Record<string, unknown> = preserveTimestamps({
        ...(existing as unknown as Record<string, unknown>),
        status: nextStatus,
        trackingUrlSource: urlResolved.source,
        lastEventSummary: sanitizeSingleLine(lastEventSummary, 400),
        lastEventAt: SERVER_TIMESTAMP_SENTINEL,
        eventCount: nextEventCount,
        revision: nextRevision,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });
      if (trackingNumber) payload.trackingNumber = trackingNumber;
      if (urlResolved.url) payload.trackingUrl = urlResolved.url;
      else delete payload.trackingUrl;
      if (actualDeliveryDate) payload.actualDeliveryDate = actualDeliveryDate;

      const { event, write: eventWrite } = buildTrackingEventWrite({
        actor,
        shipmentId,
        shipmentNumber: existing.shipmentNumber,
        orderId: existing.orderId,
        orderReference: existing.orderReference,
        status: nextStatus,
        previousStatus: existing.status,
        eventType: 'status_changed',
        trackingNumber,
        location: location || undefined,
        notes: notes || undefined,
      });

      await store.commitTransaction(
        actor.idToken,
        [
          buildUpdateWrite('courierShipments', shipmentId, payload),
          eventWrite,
          buildAuditWrite({
            actor,
            action: 'courier_status_updated',
            entityType: 'courierShipments',
            entityId: shipmentId,
            summary: `${existing.shipmentNumber}: ${COURIER_STATUS_META[existing.status].label} → ${COURIER_STATUS_META[nextStatus].label}`,
            previousValues: existing.status,
            updatedValues: nextStatus,
          }),
        ],
        tx
      );

      const shipment: CourierShipment = {
        ...existing,
        status: nextStatus,
        trackingNumber,
        trackingUrl: urlResolved.url,
        trackingUrlSource: urlResolved.source,
        ...(actualDeliveryDate ? { actualDeliveryDate } : {}),
        lastEventSummary,
        lastEventAt: nowIso,
        eventCount: nextEventCount,
        revision: nextRevision,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email.slice(0, 160),
        updatedAt: nowIso,
      };
      return { ok: true, shipment, event };
    } catch (inner) {
      await store.rollbackTransaction(actor.idToken, tx).catch(() => undefined);
      throw inner;
    }
  } catch (err) {
    return handleStoreError(err, 'Unable to record tracking status update.');
  }
}

export async function logCourierExport(
  actor: VerifiedCourierActor,
  rowCount: number,
  store: CourierRestStore = defaultCourierRestStore
): Promise<{ ok: true } | CourierOperationError> {
  if (!actorHasCourierPermission(actor, 'export')) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to export courier reports.',
    };
  }
  try {
    const tx = await store.beginTransaction(actor.idToken);
    await store.commitTransaction(
      actor.idToken,
      [
        buildAuditWrite({
          actor,
          action: 'courier_report_exported',
          entityType: 'courierReports',
          entityId: makeId('exp'),
          summary: `Exported courier tracking CSV report (${Math.max(0, Math.round(rowCount))} rows)`,
        }),
      ],
      tx
    );
    return { ok: true };
  } catch (err) {
    return handleStoreError(err, 'Unable to record export audit entry.');
  }
}
