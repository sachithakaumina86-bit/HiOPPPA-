import { NextRequest, NextResponse } from 'next/server';
import {
  executeDeleteProductPackagingRule,
  executeSaveProductPackagingRule,
  executeToggleProductRuleStatus,
} from '@/lib/packaging-phase2-server';
import { ProductPackagingRuleInputPayload } from '@/lib/packaging-phase2-validation';
import { authenticatePackagingActor } from '@/lib/packaging-server';

type RuleRequestBody =
  | { action: 'save'; input: ProductPackagingRuleInputPayload }
  | { action: 'toggle_status'; productId: string; active: boolean }
  | { action: 'delete'; productId: string };

export async function POST(req: NextRequest) {
  let body: RuleRequestBody;
  try {
    body = (await req.json()) as RuleRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing product packaging rule action.' }, { status: 400 });
  }

  const requiredAction =
    body.action === 'save'
      ? 'create_or_edit'
      : body.action === 'delete'
        ? 'delete'
        : 'edit';

  const auth = await authenticatePackagingActor(req, requiredAction);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'save') {
    const result = await executeSaveProductPackagingRule(auth.actor, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'toggle_status') {
    const result = await executeToggleProductRuleStatus(auth.actor, body.productId, body.active);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'delete') {
    const result = await executeDeleteProductPackagingRule(auth.actor, body.productId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported product packaging rule action.' }, { status: 400 });
}
