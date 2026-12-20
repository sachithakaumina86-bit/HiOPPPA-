import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateLandedCostActor,
  executeCancelShipment,
  executeCreateCostCategory,
  executeCreateShipment,
  executeFinalizeShipment,
  executeToggleCostCategory,
  executeUpdateShipment,
  listLandedCostData,
  logLandedCostExport,
  previewLandedCostCalculation,
  ShipmentWriteInput,
} from '@/lib/landed-cost-server';
import { toSafeUserMessage } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateLandedCostActor(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const result = await listLandedCostData(auth.actor);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      ok: true,
      role: auth.actor.role,
      shipments: result.shipments,
      categories: result.categories,
    });
  } catch (err) {
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Failed to load Landed Cost data.') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateLandedCostActor(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
    }

    const { actor } = auth;
    const action = body.action;

    if (action === 'calculate_preview') {
      const res = previewLandedCostCalculation(actor, {
        currency: body.currency,
        exchangeRateToLkr: body.exchangeRateToLkr,
        items: body.items,
        expenses: body.expenses,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'create_shipment') {
      const res = await executeCreateShipment(actor, body as unknown as ShipmentWriteInput);
      if (!res.ok) return NextResponse.json({ error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'update_shipment') {
      const res = await executeUpdateShipment(actor, body as unknown as ShipmentWriteInput);
      if (!res.ok) return NextResponse.json({ error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'finalize_shipment') {
      const res = await executeFinalizeShipment(actor, {
        shipmentId: body.shipmentId,
        expectedRevision: body.expectedRevision,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'cancel_shipment') {
      const res = await executeCancelShipment(actor, {
        shipmentId: body.shipmentId,
        reason: body.reason,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'create_category') {
      const res = await executeCreateCostCategory(actor, {
        group: body.group,
        label: body.label,
        description: body.description,
        defaultAllocationMethod: body.defaultAllocationMethod,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'toggle_category') {
      const res = await executeToggleCostCategory(actor, {
        categoryId: body.categoryId,
        active: body.active,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    if (action === 'log_export') {
      const res = await logLandedCostExport(actor, {
        reportType: body.reportType,
        format: body.format,
        shipmentReference: body.shipmentReference,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: 'Unsupported Landed Cost action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Landed Cost operation failed.') },
      { status: 500 }
    );
  }
}
