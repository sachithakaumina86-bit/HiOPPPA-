import { NextRequest, NextResponse } from 'next/server';
import {
  authenticatePackagingActor,
  executeCreatePackagingMaterial,
  executeToggleMaterialStatus,
  executeUpdatePackagingMaterial,
} from '@/lib/packaging-server';
import { MaterialInputPayload } from '@/lib/packaging-validation';
import { PackagingMaterialStatus } from '@/lib/types';

type MaterialRequestBody =
  | { action: 'create'; input: MaterialInputPayload }
  | { action: 'update'; materialId: string; input: MaterialInputPayload }
  | { action: 'toggle_status'; materialId: string; status: PackagingMaterialStatus };

export async function POST(req: NextRequest) {
  let body: MaterialRequestBody;
  try {
    body = (await req.json()) as MaterialRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Missing material action.' }, { status: 400 });
  }

  const requiredAction = body.action === 'create' ? 'create' : 'edit';
  const auth = await authenticatePackagingActor(req, requiredAction);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (body.action === 'create') {
    const result = await executeCreatePackagingMaterial(auth.actor, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'update') {
    const result = await executeUpdatePackagingMaterial(auth.actor, body.materialId, body.input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  if (body.action === 'toggle_status') {
    const result = await executeToggleMaterialStatus(auth.actor, body.materialId, body.status);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: result.status });
  }

  return NextResponse.json({ error: 'Unsupported material action.' }, { status: 400 });
}
