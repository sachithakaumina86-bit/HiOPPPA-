import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCourierShipmentsCsv,
  buildCustomerNotificationMessage,
  buildCustomerWhatsAppUrl,
  canTransitionCourierStatus,
  computeCourierDashboardStats,
  resolveTrackingUrl,
  validateSafeHttpUrl,
  validateTrackingNumber,
  validateTrackingUrlTemplate,
} from '../courier-engine';
import {
  actorHasCourierPermission,
  CourierRestStore,
  executeCreateCourierShipment,
  executeRecordTrackingStatus,
  executeSaveCourierProvider,
  executeUpdateShipmentDetails,
  listCourierData,
  logCourierExport,
  VerifiedCourierActor,
} from '../courier-server';
import { decodeFirestoreFields, FirestoreCommitWrite } from '../firestore-rest';
import { createDefaultDirectorPermissions } from '../rbac';
import { CourierProvider, CourierShipment, CourierTrackingEvent } from '../types';

function createMemoryStore(seed?: Record<string, Record<string, Record<string, unknown>>>) {
  const db: Record<string, Record<string, Record<string, unknown>>> = {
    orders: {},
    courierProviders: {},
    courierShipments: {},
    courierTrackingEvents: {},
    auditLogs: {},
    ...(seed || {}),
  };
  const writtenCollections: string[] = [];
  let txSeq = 0;

  const store: CourierRestStore = {
    async beginTransaction() {
      txSeq += 1;
      return `tx_${txSeq}`;
    },
    async rollbackTransaction() {
      return;
    },
    async getDoc(_idToken, relativePath) {
      const [collectionId, docId] = relativePath.split('/');
      const data = db[collectionId]?.[docId];
      if (!data) {
        return { exists: false, data: null };
      }
      return { exists: true, data: structuredClone(data) };
    },
    async runQuery(_idToken, structuredQuery) {
      const fromArr = structuredQuery.from as Array<{ collectionId: string }> | undefined;
      const collectionId = fromArr?.[0]?.collectionId || '';
      const limit = typeof structuredQuery.limit === 'number' ? structuredQuery.limit : 100;
      const col = db[collectionId] || {};
      return Object.entries(col)
        .slice(0, limit)
        .map(([id, data]) => ({ id, data: structuredClone(data) }));
    },
    async commitTransaction(_idToken, writes: FirestoreCommitWrite[]) {
      const nowIso = new Date().toISOString();
      for (const w of writes) {
        const name = w.update?.name || '';
        const parts = name.split('/documents/')[1]?.split('/') || [];
        if (parts.length !== 2) continue;
        const [colId, docId] = parts;
        writtenCollections.push(colId);
        if (!db[colId]) db[colId] = {};
        const decoded = w.update?.fields ? decodeFirestoreFields(w.update.fields) : {};
        for (const tf of w.updateTransforms || []) {
          if (tf.setToServerValue === 'REQUEST_TIME') {
            decoded[tf.fieldPath] = nowIso;
          }
        }
        db[colId][docId] = decoded;
      }
      return { commitTime: nowIso };
    },
  };

  return { db, store, writtenCollections };
}

function makeOwner(): VerifiedCourierActor {
  return {
    uid: 'owner_uid_1',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'tok_owner',
    permissions: null,
  };
}

function makeDirector(overrides?: Partial<{ view: boolean; create: boolean; edit: boolean; export: boolean }>): VerifiedCourierActor {
  const perms = createDefaultDirectorPermissions();
  perms.courierTracking = {
    view: Boolean(overrides?.view),
    create: Boolean(overrides?.create),
    edit: Boolean(overrides?.edit),
    delete: false,
    approve: false,
    export: Boolean(overrides?.export),
  };
  return {
    uid: 'dir_uid_1',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'tok_dir',
    permissions: perms,
  };
}

function seedOrder(id = 'ORD-1001', status = 'processing') {
  return {
    orderId: id,
    customerId: 'cust_1',
    customerName: 'Nimal Perera',
    customerEmail: 'nimal@example.com',
    customerPhone: '0771234567',
    addressLine: '42 Galle Road',
    city: 'Matara',
    district: 'Matara',
    postalCode: '81000',
    subtotal: 6500,
    shippingFee: 450,
    discount: 0,
    total: 6950,
    paymentMethod: 'cod',
    paymentStatus: 'cash_on_delivery',
    orderStatus: status,
    itemCount: 2,
    items: [{ id: 'it1', orderId: id, customerId: 'cust_1', productId: 'p1', productName: 'Ramen', variantLabel: 'Pack', unitPrice: 3250, quantity: 2, lineTotal: 6500 }],
    createdAt: '2026-12-10T08:00:00.000Z',
    updatedAt: '2026-12-10T08:00:00.000Z',
  };
}

describe('Courier & Tracking Management', () => {
  it('1. Validates tracking numbers and safe HTTP/HTTPS tracking URLs strictly', () => {
    assert.equal(validateTrackingNumber('PX-2026/001_A').ok, true);
    assert.equal(validateTrackingNumber('ab').ok, false);
    assert.equal(validateTrackingNumber('bad tracking id').ok, false);
    assert.equal(validateTrackingNumber('<script>123').ok, false);

    assert.equal(validateSafeHttpUrl('https://track.example.lk/parcel?id=123').ok, true);
    assert.equal(validateSafeHttpUrl('http://track.example.lk/123').ok, true);
    assert.equal(validateSafeHttpUrl('javascript:alert(1)').ok, false);
    assert.equal(validateSafeHttpUrl('data:text/html,hi').ok, false);
    assert.equal(validateSafeHttpUrl('https://user:pass@track.example.lk/123').ok, false);

    assert.equal(
      validateTrackingUrlTemplate('https://track.example.lk/?id={trackingNumber}').ok,
      true
    );
    assert.equal(validateTrackingUrlTemplate('javascript:foo({trackingNumber})').ok, false);

    const verifiedProvider: Pick<CourierProvider, 'trackingUrlTemplate' | 'trackingUrlVerified'> = {
      trackingUrlTemplate: 'https://track.example.lk/q?tn={trackingNumber}',
      trackingUrlVerified: true,
    };
    const resolved = resolveTrackingUrl({
      provider: verifiedProvider,
      trackingNumber: 'PX/2026 99',
    });
    assert.equal(resolved.ok, true);
    if (resolved.ok) {
      assert.equal(resolved.source, 'template');
      assert.equal(resolved.url, 'https://track.example.lk/q?tn=PX%2F2026%2099');
    }

    // Unverified templates must NOT fabricate tracking links
    const unverified = resolveTrackingUrl({
      provider: { ...verifiedProvider, trackingUrlVerified: false },
      trackingNumber: 'PX-123',
    });
    assert.equal(unverified.ok, true);
    if (unverified.ok) {
      assert.equal(unverified.source, 'none');
      assert.equal(unverified.url, undefined);
    }

    // Manual override rejects unsafe scheme
    const badManual = resolveTrackingUrl({
      provider: verifiedProvider,
      trackingNumber: 'PX-123',
      manualTrackingUrl: 'javascript:alert(1)',
    });
    assert.equal(badManual.ok, false);
  });

  it('2. Creates shipments from existing orders and enforces handover/date/provider validations', async () => {
    const owner = makeOwner();
    const { db, store } = createMemoryStore({
      orders: {
        'ORD-1001': seedOrder('ORD-1001', 'processing'),
        'ORD-CANCEL': seedOrder('ORD-CANCEL', 'cancelled'),
      },
    });

    const provRes = await executeSaveCourierProvider(
      owner,
      {
        name: 'Prompt Express',
        code: 'prompt_exp',
        phone: '+94 11 234 5678',
        trackingUrlTemplate: 'https://prompt.example/track?id={trackingNumber}',
        trackingUrlVerified: true,
        active: true,
      },
      store
    );
    assert.equal(provRes.ok, true);
    if (!provRes.ok) return;

    const disabledRes = await executeSaveCourierProvider(
      owner,
      { name: 'Disabled Courier', code: 'DISABLED_C', active: false },
      store
    );
    assert.equal(disabledRes.ok, true);
    if (!disabledRes.ok) return;

    // Reject cancelled order
    const cancelledAttempt = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-CANCEL',
        courierProviderId: provRes.provider.id,
        dispatchDate: '2026-12-20',
        status: 'pending_dispatch',
      },
      store
    );
    assert.equal(cancelledAttempt.ok, false);

    // Reject disabled courier
    const disabledAttempt = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-1001',
        courierProviderId: disabledRes.provider.id,
        dispatchDate: '2026-12-20',
        status: 'pending_dispatch',
      },
      store
    );
    assert.equal(disabledAttempt.ok, false);

    // Reject handed_over without tracking number
    const missingTn = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-1001',
        courierProviderId: provRes.provider.id,
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(missingTn.ok, false);

    // Reject expectedDeliveryDate earlier than dispatchDate
    const badDate = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-1001',
        courierProviderId: provRes.provider.id,
        dispatchDate: '2026-12-20',
        expectedDeliveryDate: '2026-12-19',
        status: 'pending_dispatch',
      },
      store
    );
    assert.equal(badDate.ok, false);

    // Valid draft dispatch succeeds
    const created = await executeCreateCourierShipment(
      owner,
      {
        requestKey: 'req_1001_p1',
        orderId: 'ORD-1001',
        parcelLabel: 'Parcel 1',
        courierProviderId: provRes.provider.id,
        dispatchDate: '2026-12-20',
        expectedDeliveryDate: '2026-12-22',
        status: 'pending_dispatch',
        notes: 'Fragile ramen pack',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.shipment.orderReference, 'ORD-1001');
    assert.equal(created.shipment.revision, 1);
    assert.equal(created.shipment.eventCount, 1);
    assert.equal(Object.keys(db.courierTrackingEvents).length, 1);
  });

  it('3. Prevents duplicate active parcel dispatches & duplicate tracking numbers while supporting idempotent requestKey and split parcels', async () => {
    const owner = makeOwner();
    const { store } = createMemoryStore({
      orders: { 'ORD-2001': seedOrder('ORD-2001', 'confirmed') },
    });

    const prov = await executeSaveCourierProvider(
      owner,
      { name: 'Koombiyo', code: 'KOOMBIYO', active: true },
      store
    );
    assert.equal(prov.ok, true);
    if (!prov.ok) return;

    const first = await executeCreateCourierShipment(
      owner,
      {
        requestKey: 'idem_key_1',
        orderId: 'ORD-2001',
        parcelLabel: 'Parcel 1',
        courierProviderId: prov.provider.id,
        trackingNumber: 'KB-10001',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(first.ok, true);
    if (!first.ok) return;

    // Idempotent retry returns existing record
    const retry = await executeCreateCourierShipment(
      owner,
      {
        requestKey: 'idem_key_1',
        orderId: 'ORD-2001',
        parcelLabel: 'Parcel 1',
        courierProviderId: prov.provider.id,
        trackingNumber: 'KB-10001',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(retry.ok, true);
    if (retry.ok) {
      assert.equal(retry.duplicate, true);
      assert.equal(retry.shipment.id, first.shipment.id);
    }

    // Duplicate active parcel blocked
    const dupParcel = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-2001',
        parcelLabel: 'parcel 1',
        courierProviderId: prov.provider.id,
        trackingNumber: 'KB-10002',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(dupParcel.ok, false);
    if (!dupParcel.ok) assert.equal(dupParcel.code, 'DUPLICATE_ACTIVE_PARCEL');

    // Duplicate active tracking number blocked even on Parcel 2
    const dupTn = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-2001',
        parcelLabel: 'Parcel 2',
        courierProviderId: prov.provider.id,
        trackingNumber: 'kb-10001',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(dupTn.ok, false);
    if (!dupTn.ok) assert.equal(dupTn.code, 'DUPLICATE_TRACKING_NUMBER');

    // Split shipment Parcel 2 with unique tracking number succeeds
    const secondParcel = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-2001',
        parcelLabel: 'Parcel 2',
        courierProviderId: prov.provider.id,
        trackingNumber: 'KB-10002',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(secondParcel.ok, true);
  });

  it('4. Enforces tracking status transitions and preserves immutable chronological tracking history', async () => {
    const owner = makeOwner();
    const { db, store } = createMemoryStore({
      orders: { 'ORD-3001': seedOrder('ORD-3001', 'ready_for_dispatch') },
    });

    const prov = await executeSaveCourierProvider(
      owner,
      {
        name: 'Domex',
        code: 'DOMEX',
        trackingUrlTemplate: 'https://domex.example/t/{trackingNumber}',
        trackingUrlVerified: true,
        active: true,
      },
      store
    );
    assert.equal(prov.ok, true);
    if (!prov.ok) return;

    const created = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-3001',
        courierProviderId: prov.provider.id,
        dispatchDate: '2026-12-20',
        status: 'pending_dispatch',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    // Invalid jump pending_dispatch -> delivered rejected
    assert.equal(canTransitionCourierStatus('pending_dispatch', 'delivered'), false);
    const badJump = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: 1,
        nextStatus: 'delivered',
        trackingNumber: 'DM-900',
      },
      store
    );
    assert.equal(badJump.ok, false);

    // Valid handover without tracking rejected
    const missingTn = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: 1,
        nextStatus: 'handed_over',
      },
      store
    );
    assert.equal(missingTn.ok, false);

    // Valid handover -> in_transit -> out_for_delivery -> delivered
    const s2 = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: 1,
        nextStatus: 'handed_over',
        trackingNumber: 'DM-900',
        location: 'Matara Branch',
      },
      store
    );
    assert.equal(s2.ok, true);
    if (!s2.ok) return;
    assert.equal(s2.shipment.trackingUrl, 'https://domex.example/t/DM-900');

    // Update details preserves previous events
    const det = await executeUpdateShipmentDetails(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: s2.shipment.revision,
        notes: 'Call customer before arrival',
      },
      store
    );
    assert.equal(det.ok, true);
    if (!det.ok) return;

    const s3 = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: det.shipment.revision,
        nextStatus: 'in_transit',
        location: 'Colombo Hub',
      },
      store
    );
    assert.equal(s3.ok, true);
    if (!s3.ok) return;

    const s4 = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: s3.shipment.revision,
        nextStatus: 'out_for_delivery',
        location: 'Matara Depot',
      },
      store
    );
    assert.equal(s4.ok, true);
    if (!s4.ok) return;

    const sDelivered = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: s4.shipment.revision,
        nextStatus: 'delivered',
        notes: 'Left with recipient',
      },
      store
    );
    assert.equal(sDelivered.ok, true);
    if (!sDelivered.ok) return;

    const sReturned = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: sDelivered.shipment.revision,
        nextStatus: 'returned',
        notes: 'Post-delivery return requested',
      },
      store
    );
    assert.equal(sReturned.ok, true);
    if (!sReturned.ok) return;

    // Terminal state blocks further transitions
    const afterTerminal = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: sReturned.shipment.revision,
        nextStatus: 'in_transit',
      },
      store
    );
    assert.equal(afterTerminal.ok, false);

    // Every step created a distinct immutable event
    const events = Object.values(db.courierTrackingEvents) as unknown as CourierTrackingEvent[];
    assert.equal(events.length, 7);
    assert.ok(events.some((e) => e.eventType === 'created' && e.status === 'pending_dispatch'));
    assert.ok(events.some((e) => e.eventType === 'status_changed' && e.previousStatus === 'pending_dispatch' && e.status === 'handed_over'));
    assert.ok(events.some((e) => e.eventType === 'details_updated'));
    assert.ok(events.some((e) => e.status === 'delivered'));
    assert.ok(events.some((e) => e.status === 'returned'));
  });

  it('5. Strictly enforces Owner and Director RBAC (default NO_ACCESS)', async () => {
    const defaultPerms = createDefaultDirectorPermissions();
    assert.deepEqual(defaultPerms.courierTracking, {
      view: false,
      create: false,
      edit: false,
      delete: false,
      approve: false,
      export: false,
    });

    const owner = makeOwner();
    const noAccessDir = makeDirector();
    const viewOnlyDir = makeDirector({ view: true });
    const createDir = makeDirector({ view: true, create: true });
    const editExportDir = makeDirector({ view: true, edit: true, export: true });

    const { store } = createMemoryStore({
      orders: { 'ORD-4001': seedOrder('ORD-4001', 'processing') },
    });

    assert.equal(actorHasCourierPermission(owner, 'export'), true);
    assert.equal(actorHasCourierPermission(noAccessDir, 'view'), false);

    assert.equal((await listCourierData(noAccessDir, store)).ok, false);
    assert.equal((await executeSaveCourierProvider(viewOnlyDir, { name: 'Test', code: 'TST', active: true }, store)).ok, false);
    assert.equal((await logCourierExport(viewOnlyDir, 5, store)).ok, false);

    // Director with view + create can create provider, but cannot edit
    const prov = await executeSaveCourierProvider(
      createDir,
      { name: 'Certis', code: 'CERTIS', active: true },
      store
    );
    assert.equal(prov.ok, true);
    if (!prov.ok) return;

    const editDenied = await executeSaveCourierProvider(
      createDir,
      { providerId: prov.provider.id, name: 'Certis Edited', code: 'CERTIS', active: true },
      store
    );
    assert.equal(editDenied.ok, false);

    // Director with edit + export can edit provider and log export
    const editAllowed = await executeSaveCourierProvider(
      editExportDir,
      { providerId: prov.provider.id, name: 'Certis Lanka', code: 'CERTIS', active: true },
      store
    );
    assert.equal(editAllowed.ok, true);
    assert.equal((await logCourierExport(editExportDir, 3, store)).ok, true);
  });

  it('6. Never modifies existing order, payment, financial, or inventory records', async () => {
    const owner = makeOwner();
    const originalOrder = seedOrder('ORD-5001', 'processing');
    const { db, store, writtenCollections } = createMemoryStore({
      orders: { 'ORD-5001': structuredClone(originalOrder) },
    });

    const prov = await executeSaveCourierProvider(
      owner,
      { name: 'SL Post', code: 'SLPOST', active: true },
      store
    );
    assert.equal(prov.ok, true);
    if (!prov.ok) return;

    const created = await executeCreateCourierShipment(
      owner,
      {
        orderId: 'ORD-5001',
        courierProviderId: prov.provider.id,
        trackingNumber: 'SP-55511',
        dispatchDate: '2026-12-20',
        status: 'handed_over',
      },
      store
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const delivered = await executeRecordTrackingStatus(
      owner,
      {
        shipmentId: created.shipment.id,
        expectedRevision: created.shipment.revision,
        nextStatus: 'delivered',
      },
      store
    );
    assert.equal(delivered.ok, true);

    // Assert NO forbidden collections were touched
    const forbidden = ['orders', 'payments', 'salesTransactions', 'inventory', 'products', 'invoices'];
    for (const col of forbidden) {
      assert.equal(writtenCollections.includes(col), false, `Must never write to ${col}`);
    }
    assert.deepEqual(db.orders['ORD-5001'], originalOrder);
  });

  it('7. Builds accurate WhatsApp drafts, dashboard stats, and formula-safe CSV exports', () => {
    const sampleShipment: CourierShipment = {
      id: 'ship_1',
      shipmentNumber: 'SHP-20261220-AB12',
      orderId: 'ORD-6001',
      orderReference: 'ORD-6001',
      parcelLabel: 'Parcel 1',
      parcelKey: 'ord-6001::parcel 1',
      customerId: 'cust_1',
      customerName: '=CMD|calc!A0',
      customerPhone: '077 987 6543',
      deliveryAddress: '+123 Main St',
      city: 'Colombo',
      district: 'Colombo',
      courierProviderId: 'cour_1',
      courierProviderName: 'Prompt Express',
      trackingNumber: 'PX-9988',
      trackingUrl: 'https://prompt.example/track?id=PX-9988',
      trackingUrlSource: 'template',
      dispatchDate: '2026-12-20',
      expectedDeliveryDate: '2026-12-22',
      status: 'out_for_delivery',
      notes: '@HYPERLINK("https://evil.test")',
      lastEventSummary: 'Out for delivery',
      eventCount: 2,
      revision: 2,
      createdByUid: 'u1',
      createdByEmail: 'hioppa.lk@gmail.com',
      updatedByUid: 'u1',
      updatedByEmail: 'hioppa.lk@gmail.com',
    };

    const msg = buildCustomerNotificationMessage(sampleShipment, 'out_for_delivery');
    assert.ok(msg.includes('ORD-6001'));
    assert.ok(msg.includes('Prompt Express'));
    assert.ok(msg.includes('PX-9988'));
    assert.ok(msg.includes('https://prompt.example/track?id=PX-9988'));

    const wa = buildCustomerWhatsAppUrl(sampleShipment, 'dispatched');
    assert.equal(wa.configured, true);
    assert.ok(wa.url?.startsWith('https://wa.me/94779876543?text='));

    const invalidWa = buildCustomerWhatsAppUrl({ ...sampleShipment, customerPhone: 'N/A' }, 'delivered');
    assert.equal(invalidWa.configured, false);
    assert.equal(invalidWa.url, null);

    const stats = computeCourierDashboardStats([
      sampleShipment,
      { ...sampleShipment, id: 'ship_2', status: 'delivered' },
      { ...sampleShipment, id: 'ship_3', status: 'delivery_failed' },
      { ...sampleShipment, id: 'ship_4', status: 'returned' },
      { ...sampleShipment, id: 'ship_5', status: 'pending_dispatch' },
    ]);
    assert.equal(stats.total, 5);
    assert.equal(stats.pendingDispatch, 1);
    assert.equal(stats.outForDelivery, 1);
    assert.equal(stats.delivered, 1);
    assert.equal(stats.failedDeliveries, 1);
    assert.equal(stats.returned, 1);

    const csv = buildCourierShipmentsCsv([sampleShipment]);
    assert.ok(csv.includes("'=CMD|calc!A0"));
    assert.ok(csv.includes("'+123 Main St"));
    assert.ok(csv.includes("'@HYPERLINK"));
  });
});
