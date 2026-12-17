import { NextRequest, NextResponse } from 'next/server';
import {
  executeAssignProductsToProfile,
  executeCreatePackagingProfile,
  executeDeletePackagingProfile,
  executeTogglePackagingProfileStatus,
  executeUpdatePackagingProfile,
} from '@/lib/packaging-phase2-server';
import { PackagingProfileInputPayload } from '@/lib/packaging-phase2-validation';
import { authenticatePackagingActor } from '@/lib/packaging-server';

type ProfileRequestBody =
  | { action: 'create'; input: PackagingProfileInputPayload }
  | { action: 'update'; profileId: string; input: PackagingProfileInputPayload }
  | { action: 'toggle_status'; profileId: string; active: boolean }
  | { action: 'delete'; profileId: string }
  | { action: 'assign_products'; profileId: string; productIds: string[] };

export async function POST(req: NextRequest) {
  let body: ProfileRequestBody;
  try {
    body = (await req.json()) as ProfileRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing packaging profile action.' }, { status: 400 });
  }

  const requiredAction =
    body.action === 'create'
      ? 'create'
      : body.action === 'delete'
        ? 'delete'
        : body.action === 'assign_products'
          ? 'create_or_edit'
          : 'edit';

  const auth = await authenticatePackagingActor(req, requiredAction);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'create') {
    const result = await executeCreatePackagingProfile(auth.actor, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'update') {
    const result = await executeUpdatePackagingProfile(auth.actor, body.profileId, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'toggle_status') {
    const result = await executeTogglePackagingProfileStatus(
      auth.actor,
      body.profileId,
      body.active
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'delete') {
    const result = await executeDeletePackagingProfile(auth.actor, body.profileId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'assign_products') {
    const result = await executeAssignProductsToProfile(
      auth.actor,
      body.profileId,
      body.productIds
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported packaging profile action.' }, { status: 400 });
}
