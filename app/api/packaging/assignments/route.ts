import { NextRequest, NextResponse } from 'next/server';
import {
  executeRemoveProductPackagingAssignment,
  executeSaveProductPackagingAssignment,
} from '@/lib/packaging-phase2-server';
import { authenticatePackagingActor } from '@/lib/packaging-server';
import { ProductPackagingAssignmentMode } from '@/lib/types';

type AssignmentRequestBody =
  | {
      action: 'assign';
      productId: string;
      assignmentMode: ProductPackagingAssignmentMode;
      profileId?: string;
    }
  | { action: 'remove'; productId: string };

export async function POST(req: NextRequest) {
  let body: AssignmentRequestBody;
  try {
    body = (await req.json()) as AssignmentRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing packaging assignment action.' }, { status: 400 });
  }

  const requiredAction = body.action === 'remove' ? 'delete' : 'create_or_edit';
  const auth = await authenticatePackagingActor(req, requiredAction);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'assign') {
    const result = await executeSaveProductPackagingAssignment(auth.actor, {
      productId: body.productId,
      assignmentMode: body.assignmentMode,
      profileId: body.profileId,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'remove') {
    const result = await executeRemoveProductPackagingAssignment(auth.actor, body.productId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported packaging assignment action.' }, { status: 400 });
}
