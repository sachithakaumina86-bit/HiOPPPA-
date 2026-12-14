import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  commitFirestoreTransaction,
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  getFirestoreRestDoc,
  rawTimestamp,
  runFirestoreRestQuery,
  SERVER_TIMESTAMP_SENTINEL,
} from '@/lib/firestore-rest';
import { validatePromotionalCampaignInput } from '@/lib/promotional-campaigns';
import { sanitizeSingleLine, toSafeUserMessage } from '@/lib/security';
import { PromotionalCampaign, PromotionalCampaignStatus } from '@/lib/types';
import {
  extractBearerToken,
  isVerifiedOwner,
  verifyFirebaseIdToken,
} from '@/lib/verify-owner-token';

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

interface VerifiedOwnerContext {
  uid: string;
  email: string;
  idToken: string;
}

async function authenticateOwner(
  req: NextRequest
): Promise<
  | { ok: true; owner: VerifiedOwnerContext }
  | { ok: false; status: number; error: string }
> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to manage promotional campaigns.',
    };
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status === 'invalid') {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired authentication session.',
    };
  }
  if (verification.status === 'error') {
    return {
      ok: false,
      status: 503,
      error: 'Authentication verification service is temporarily unavailable.',
    };
  }

  if (!isVerifiedOwner(verification.user)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the authorized HI OPPA Owner can manage promotional campaigns.',
    };
  }

  return {
    ok: true,
    owner: {
      uid: verification.user.uid,
      email: verification.user.email || 'hioppa.lk@gmail.com',
      idToken,
    },
  };
}

function buildAuditWrite(params: {
  owner: VerifiedOwnerContext;
  action: 'create' | 'update' | 'delete';
  campaignId: string;
  summary: string;
  previousValues?: string;
  updatedValues?: string;
}): FirestoreCommitWrite {
  const auditId = `promo_audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const encoded = encodeFirestorePayloadWithTransforms({
    id: auditId,
    actorUid: params.owner.uid,
    actorEmail: params.owner.email,
    actorRole: 'owner',
    module: 'promotionalCampaigns',
    action: params.action,
    entityType: 'promotionalCampaign',
    entityId: params.campaignId,
    summary: params.summary.slice(0, 490),
    ...(params.previousValues ? { previousValues: params.previousValues.slice(0, 500) } : {}),
    ...(params.updatedValues ? { updatedValues: params.updatedValues.slice(0, 500) } : {}),
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  });

  return {
    update: {
      name: getDocumentResourceName(`auditLogs/${auditId}`),
      fields: encoded.fields,
    },
    currentDocument: { exists: false },
    updateTransforms: encoded.updateTransforms,
  };
}

function normalizeCampaignRow(id: string, data: Record<string, unknown>): PromotionalCampaign {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    description: typeof data.description === 'string' ? data.description : '',
    status: (typeof data.status === 'string' ? data.status : 'draft') as PromotionalCampaignStatus,
    countdownEnabled: Boolean(data.countdownEnabled),
    startAt: typeof data.startAt === 'string' ? data.startAt : '',
    endAt: typeof data.endAt === 'string' ? data.endAt : '',
    ctaLabel: typeof data.ctaLabel === 'string' ? data.ctaLabel : '',
    ctaHref: typeof data.ctaHref === 'string' ? data.ctaHref : '/shop?collection=offers',
    priority: Number.isFinite(Number(data.priority)) ? Number(data.priority) : 100,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticateOwner(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const rows = await runFirestoreRestQuery(auth.owner.idToken, {
      from: [{ collectionId: 'promotionalCampaigns' }],
      orderBy: [{ field: { fieldPath: 'priority' }, direction: 'ASCENDING' }],
      limit: 100,
    });

    const campaigns = rows.map((row) => normalizeCampaignRow(row.id, row.data));
    return NextResponse.json({ ok: true, campaigns });
  } catch (err) {
    const status = err instanceof FirestoreRestError ? err.status : 500;
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Unable to load promotional campaigns.') },
      { status }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateOwner(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const validation = validatePromotionalCampaignInput(body);
  if (!validation.valid || !validation.normalized) {
    return NextResponse.json(
      { error: validation.error || 'Invalid promotional campaign details.' },
      { status: 400 }
    );
  }

  const campaignId = `promo_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const normalized = validation.normalized;

  const docRecord: Record<string, unknown> = {
    id: campaignId,
    title: normalized.title,
    description: normalized.description,
    status: normalized.status,
    countdownEnabled: normalized.countdownEnabled,
    startAt: rawTimestamp(normalized.startAt),
    endAt: rawTimestamp(normalized.endAt),
    ctaLabel: normalized.ctaLabel,
    ctaHref: normalized.ctaHref,
    priority: normalized.priority,
    createdAt: SERVER_TIMESTAMP_SENTINEL,
    updatedAt: SERVER_TIMESTAMP_SENTINEL,
  };

  try {
    const encoded = encodeFirestorePayloadWithTransforms(docRecord);
    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`promotionalCampaigns/${campaignId}`),
          fields: encoded.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encoded.updateTransforms,
      },
      buildAuditWrite({
        owner: auth.owner,
        action: 'create',
        campaignId,
        summary: `Created promotional countdown campaign "${normalized.title}" (${normalized.status})`,
        updatedValues: `${normalized.status} | countdown:${normalized.countdownEnabled} | ${normalized.startAt} -> ${normalized.endAt}`,
      }),
    ];

    await commitFirestoreTransaction(auth.owner.idToken, writes);

    return NextResponse.json({
      ok: true,
      campaign: {
        id: campaignId,
        ...normalized,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } satisfies PromotionalCampaign,
    });
  } catch (err) {
    const status = err instanceof FirestoreRestError ? err.status : 500;
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Failed to create promotional campaign.') },
      { status }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await authenticateOwner(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const campaignId = sanitizeSingleLine(typeof body.id === 'string' ? body.id : '', 128);
  if (!VALID_DOC_ID_RE.test(campaignId)) {
    return NextResponse.json({ error: 'Valid campaign ID is required.' }, { status: 400 });
  }

  try {
    const existing = await getFirestoreRestDoc(
      auth.owner.idToken,
      `promotionalCampaigns/${campaignId}`
    );
    if (!existing.exists || !existing.data) {
      return NextResponse.json({ error: 'Promotional campaign not found.' }, { status: 404 });
    }

    const current = normalizeCampaignRow(campaignId, existing.data);
    const mergedCandidate = {
      title: body.title !== undefined ? body.title : current.title,
      description: body.description !== undefined ? body.description : current.description,
      status: body.status !== undefined ? body.status : current.status,
      countdownEnabled:
        body.countdownEnabled !== undefined ? body.countdownEnabled : current.countdownEnabled,
      startAt: body.startAt !== undefined ? body.startAt : current.startAt,
      endAt: body.endAt !== undefined ? body.endAt : current.endAt,
      ctaLabel: body.ctaLabel !== undefined ? body.ctaLabel : current.ctaLabel,
      ctaHref: body.ctaHref !== undefined ? body.ctaHref : current.ctaHref,
      priority: body.priority !== undefined ? body.priority : current.priority,
    };

    const validation = validatePromotionalCampaignInput(mergedCandidate);
    if (!validation.valid || !validation.normalized) {
      return NextResponse.json(
        { error: validation.error || 'Invalid campaign update payload.' },
        { status: 400 }
      );
    }

    const normalized = validation.normalized;
    const createdAtIso = current.createdAt || new Date().toISOString();

    const docRecord: Record<string, unknown> = {
      id: campaignId,
      title: normalized.title,
      description: normalized.description,
      status: normalized.status,
      countdownEnabled: normalized.countdownEnabled,
      startAt: rawTimestamp(normalized.startAt),
      endAt: rawTimestamp(normalized.endAt),
      ctaLabel: normalized.ctaLabel,
      ctaHref: normalized.ctaHref,
      priority: normalized.priority,
      createdAt: rawTimestamp(createdAtIso),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const encoded = encodeFirestorePayloadWithTransforms(docRecord);
    const writes: FirestoreCommitWrite[] = [
      {
        update: {
          name: getDocumentResourceName(`promotionalCampaigns/${campaignId}`),
          fields: encoded.fields,
        },
        currentDocument: { exists: true },
        updateTransforms: encoded.updateTransforms,
      },
      buildAuditWrite({
        owner: auth.owner,
        action: 'update',
        campaignId,
        summary: `Updated promotional campaign "${normalized.title}" (${normalized.status}, timer ${normalized.countdownEnabled ? 'ON' : 'OFF'})`,
        previousValues: `${current.status} | countdown:${current.countdownEnabled} | ${current.startAt} -> ${current.endAt}`,
        updatedValues: `${normalized.status} | countdown:${normalized.countdownEnabled} | ${normalized.startAt} -> ${normalized.endAt}`,
      }),
    ];

    await commitFirestoreTransaction(auth.owner.idToken, writes);

    return NextResponse.json({
      ok: true,
      campaign: {
        id: campaignId,
        ...normalized,
        createdAt: createdAtIso,
        updatedAt: new Date().toISOString(),
      } satisfies PromotionalCampaign,
    });
  } catch (err) {
    const status = err instanceof FirestoreRestError ? err.status : 500;
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Failed to update promotional campaign.') },
      { status }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateOwner(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const campaignId = sanitizeSingleLine(typeof body.id === 'string' ? body.id : '', 128);
  if (!VALID_DOC_ID_RE.test(campaignId)) {
    return NextResponse.json({ error: 'Valid campaign ID is required.' }, { status: 400 });
  }

  try {
    const existing = await getFirestoreRestDoc(
      auth.owner.idToken,
      `promotionalCampaigns/${campaignId}`
    );
    if (!existing.exists || !existing.data) {
      return NextResponse.json({ error: 'Promotional campaign not found.' }, { status: 404 });
    }

    const current = normalizeCampaignRow(campaignId, existing.data);
    const writes: FirestoreCommitWrite[] = [
      {
        delete: getDocumentResourceName(`promotionalCampaigns/${campaignId}`),
        currentDocument: { exists: true },
      },
      buildAuditWrite({
        owner: auth.owner,
        action: 'delete',
        campaignId,
        summary: `Deleted promotional campaign "${current.title}"`,
        previousValues: `${current.title} (${current.status})`,
      }),
    ];

    await commitFirestoreTransaction(auth.owner.idToken, writes);
    return NextResponse.json({ ok: true, id: campaignId });
  } catch (err) {
    const status = err instanceof FirestoreRestError ? err.status : 500;
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Failed to delete promotional campaign.') },
      { status }
    );
  }
}
