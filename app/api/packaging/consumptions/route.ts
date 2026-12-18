import { NextRequest, NextResponse } from 'next/server';
import {
  executeConfirmPackagingConsumption,
  executeReversePackagingConsumption,
} from '@/lib/packaging-phase3-server';
import { ReversalRecoveryInputItem } from '@/lib/packaging-phase3-validation';
import { authenticatePackagingActor } from '@/lib/packaging-server';
import { PackagingConsumptionSourceType } from '@/lib/types';

type ConsumptionRequestBody =
  | {
      action: 'consume';
      sourceType: PackagingConsumptionSourceType;
      sourceId: string;
      notes?: string;
    }
  | {
      action: 'reverse';
      consumptionId: string;
      reason: string;
      recoveredItems: ReversalRecoveryInputItem[];
      notes?: string;
    };

export async function POST(req: NextRequest) {
  let body: ConsumptionRequestBody;
  try {
    body = (await req.json()) as ConsumptionRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing packaging consumption action.' }, { status: 400 });
  }

  if (body.action === 'consume') {
    const auth = await authenticatePackagingActor(req, 'edit');
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const result = await executeConfirmPackagingConsumption(auth.actor, {
      sourceType: body.sourceType,
      sourceId: body.sourceId,
      notes: body.notes,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'reverse') {
    const auth = await authenticatePackagingActor(req, 'delete');
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const result = await executeReversePackagingConsumption(auth.actor, {
      consumptionId: body.consumptionId,
      reason: body.reason,
      recoveredItems: body.recoveredItems,
      notes: body.notes,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported packaging consumption action.' }, { status: 400 });
}
