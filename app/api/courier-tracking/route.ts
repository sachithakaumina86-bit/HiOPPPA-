import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateCourierActor,
  executeCreateCourierShipment,
  executeRecordTrackingStatus,
  executeSaveCourierProvider,
  executeToggleCourierProvider,
  executeUpdateShipmentDetails,
  listCourierData,
  logCourierExport,
} from '@/lib/courier-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authenticateCourierActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const result = await listCourierData(auth.actor);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    ok: true,
    role: auth.actor.role,
    providers: result.providers,
    shipments: result.shipments,
    events: result.events,
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCourierActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';

  switch (action) {
    case 'save_provider': {
      const result = await executeSaveCourierProvider(auth.actor, {
        providerId: typeof body.providerId === 'string' ? body.providerId : undefined,
        name: body.name,
        code: body.code,
        contactPerson: body.contactPerson,
        phone: body.phone,
        email: body.email,
        websiteUrl: body.websiteUrl,
        trackingUrlTemplate: body.trackingUrlTemplate,
        trackingUrlVerified: body.trackingUrlVerified,
        notes: body.notes,
        active: body.active,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, ...(result.code ? { code: result.code } : {}) },
          { status: result.status }
        );
      }
      return NextResponse.json({ ok: true, provider: result.provider });
    }

    case 'toggle_provider': {
      const result = await executeToggleCourierProvider(auth.actor, body.providerId, body.active);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json({ ok: true, provider: result.provider });
    }

    case 'create_shipment': {
      const result = await executeCreateCourierShipment(auth.actor, {
        requestKey: body.requestKey,
        orderId: body.orderId,
        parcelLabel: body.parcelLabel,
        courierProviderId: body.courierProviderId,
        trackingNumber: body.trackingNumber,
        manualTrackingUrl: body.manualTrackingUrl,
        dispatchDate: body.dispatchDate,
        expectedDeliveryDate: body.expectedDeliveryDate,
        status: body.status,
        notes: body.notes,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, ...(result.code ? { code: result.code } : {}) },
          { status: result.status }
        );
      }
      return NextResponse.json({
        ok: true,
        shipment: result.shipment,
        event: result.event,
        ...(result.duplicate ? { duplicate: true } : {}),
      });
    }

    case 'update_shipment': {
      const result = await executeUpdateShipmentDetails(auth.actor, {
        shipmentId: body.shipmentId,
        expectedRevision: body.expectedRevision,
        courierProviderId: body.courierProviderId,
        trackingNumber: body.trackingNumber,
        manualTrackingUrl: body.manualTrackingUrl,
        dispatchDate: body.dispatchDate,
        expectedDeliveryDate: body.expectedDeliveryDate,
        notes: body.notes,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, ...(result.code ? { code: result.code } : {}) },
          { status: result.status }
        );
      }
      return NextResponse.json({ ok: true, shipment: result.shipment, event: result.event });
    }

    case 'update_status': {
      const result = await executeRecordTrackingStatus(auth.actor, {
        shipmentId: body.shipmentId,
        expectedRevision: body.expectedRevision,
        nextStatus: body.nextStatus,
        trackingNumber: body.trackingNumber,
        manualTrackingUrl: body.manualTrackingUrl,
        location: body.location,
        notes: body.notes,
        actualDeliveryDate: body.actualDeliveryDate,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, ...(result.code ? { code: result.code } : {}) },
          { status: result.status }
        );
      }
      return NextResponse.json({ ok: true, shipment: result.shipment, event: result.event });
    }

    case 'log_export': {
      const result = await logCourierExport(auth.actor, Number(body.rowCount) || 0);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json({ ok: true });
    }

    default:
      return NextResponse.json({ error: 'Unsupported courier tracking action.' }, { status: 400 });
  }
}
