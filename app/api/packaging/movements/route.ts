import { NextRequest, NextResponse } from 'next/server';
import {
  authenticatePackagingActor,
  executePackagingStockAdjustment,
  executePackagingStockReceive,
} from '@/lib/packaging-server';
import {
  StockAdjustmentInputPayload,
  StockReceivingInputPayload,
} from '@/lib/packaging-validation';

type MovementRequestBody =
  | { action: 'receive'; input: StockReceivingInputPayload }
  | { action: 'adjust'; input: StockAdjustmentInputPayload };

export async function POST(req: NextRequest) {
  let body: MovementRequestBody;
  try {
    body = (await req.json()) as MovementRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing stock movement action.' }, { status: 400 });
  }

  const auth = await authenticatePackagingActor(
    req,
    body.action === 'receive' ? 'create_or_edit' : 'edit'
  );
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'receive') {
    const result = await executePackagingStockReceive(auth.actor, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'adjust') {
    const result = await executePackagingStockAdjustment(auth.actor, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported stock movement action.' }, { status: 400 });
}
