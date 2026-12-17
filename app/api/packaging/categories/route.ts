import { NextRequest, NextResponse } from 'next/server';
import {
  authenticatePackagingActor,
  executeSavePackagingCategory,
  executeSeedDefaultCategories,
  executeToggleCategoryStatus,
} from '@/lib/packaging-server';
import { CategoryInputPayload } from '@/lib/packaging-validation';

type CategoryRequestBody =
  | { action: 'seed_defaults' }
  | { action: 'create'; input: CategoryInputPayload }
  | { action: 'update'; categoryId: string; input: CategoryInputPayload }
  | { action: 'toggle_status'; categoryId: string; active: boolean };

export async function POST(req: NextRequest) {
  let body: CategoryRequestBody;
  try {
    body = (await req.json()) as CategoryRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing category action.' }, { status: 400 });
  }

  const requiredAction =
    body.action === 'create'
      ? 'create'
      : body.action === 'update' || body.action === 'toggle_status'
        ? 'edit'
        : 'create_or_edit';

  const auth = await authenticatePackagingActor(req, requiredAction);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'seed_defaults') {
    const result = await executeSeedDefaultCategories(auth.actor);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'create') {
    const result = await executeSavePackagingCategory(auth.actor, {
      mode: 'create',
      input: body.input,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'update') {
    const result = await executeSavePackagingCategory(auth.actor, {
      mode: 'update',
      categoryId: body.categoryId,
      input: body.input,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'toggle_status') {
    const result = await executeToggleCategoryStatus(auth.actor, body.categoryId, body.active);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported category action.' }, { status: 400 });
}
