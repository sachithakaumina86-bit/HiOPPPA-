import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  beginFirestoreTransaction,
  commitFirestoreTransaction,
  encodeFirestorePayloadWithTransforms,
  FirestoreCommitWrite,
  FirestoreRestError,
  getDocumentResourceName,
  getFirestoreRestDoc,
  isRetryableTransactionError,
  rawTimestamp,
  RawTimestampSentinel,
  rollbackFirestoreTransaction,
  SERVER_TIMESTAMP_SENTINEL,
} from '@/lib/firestore-rest';
import {
  authenticateInvoiceActor,
  verifyInvoiceReferencesAndNormalize,
} from '@/lib/invoice-server';
import {
  formatSequentialInvoiceNumber,
  generateDraftInvoiceNumber,
  InvoiceValidationInput,
} from '@/lib/invoice-validation';
import { sanitizeSingleLine, toSafeUserMessage } from '@/lib/security';

interface InvoiceSaveRequestBody {
  action: 'save_draft' | 'finalise';
  invoiceId?: string;
  payload: InvoiceValidationInput;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

function buildAuditWrite(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: 'owner' | 'director';
  action: 'create' | 'update' | 'issue';
  invoiceId: string;
  invoiceNumber: string;
  grandTotalLkr: number;
  customerName: string;
  previousValues?: string;
}): FirestoreCommitWrite {
  const auditId = `inv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const updatedValues = `${params.invoiceNumber} • LKR ${params.grandTotalLkr.toFixed(2)} • ${params.customerName}`.slice(
    0,
    500
  );
  const summary =
    params.action === 'issue'
      ? `Finalised & issued invoice ${params.invoiceNumber} for ${params.customerName} (LKR ${params.grandTotalLkr.toFixed(2)})`
      : params.action === 'create'
        ? `Created draft invoice ${params.invoiceNumber} for ${params.customerName}`
        : `Updated draft invoice ${params.invoiceNumber} for ${params.customerName}`;

  const encoded = encodeFirestorePayloadWithTransforms({
    id: auditId,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    module: 'invoices',
    action: params.action,
    entityType: 'invoice',
    entityId: params.invoiceId,
    summary: summary.slice(0, 490),
    ...(params.previousValues ? { previousValues: params.previousValues.slice(0, 500) } : {}),
    updatedValues,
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

function parseTimestampOrSentinel(
  raw: unknown
): RawTimestampSentinel | typeof SERVER_TIMESTAMP_SENTINEL {
  if (typeof raw === 'string' && raw) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      return rawTimestamp(raw);
    }
  }
  return SERVER_TIMESTAMP_SENTINEL;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateInvoiceActor(req, 'create_or_edit');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: InvoiceSaveRequestBody;
  try {
    body = (await req.json()) as InvoiceSaveRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = body?.action === 'finalise' ? 'finalise' : body?.action === 'save_draft' ? 'save_draft' : null;
  if (!action) {
    return NextResponse.json(
      { error: 'Unsupported invoice save action. Expected "save_draft" or "finalise".' },
      { status: 400 }
    );
  }

  const requestedInvoiceId = sanitizeSingleLine(body.invoiceId || '', 128);
  const isUpdatingExisting = Boolean(requestedInvoiceId);
  if (isUpdatingExisting && !VALID_DOC_ID_RE.test(requestedInvoiceId)) {
    return NextResponse.json({ error: 'Invalid invoice document ID.' }, { status: 400 });
  }

  if (isUpdatingExisting && !auth.actor.canEdit) {
    return NextResponse.json(
      { error: 'Permission denied: editing existing draft invoices requires Invoices Edit permission.' },
      { status: 403 }
    );
  }
  if (!isUpdatingExisting && !auth.actor.canCreate) {
    return NextResponse.json(
      { error: 'Permission denied: creating new invoices requires Invoices Create permission.' },
      { status: 403 }
    );
  }

  const actor = auth.actor;
  const targetInvoiceId =
    requestedInvoiceId || `inv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const verified = await verifyInvoiceReferencesAndNormalize({
    payload: body.payload,
    actor,
    excludeInvoiceId: isUpdatingExisting ? requestedInvoiceId : undefined,
  });

  if (!verified.ok) {
    return NextResponse.json(
      {
        error: verified.error,
        errors: verified.errors || [verified.error],
      },
      { status: verified.status }
    );
  }

  const computed = verified.data;

  if (action === 'save_draft') {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let txId: string | undefined;
      try {
        txId = await beginFirestoreTransaction(actor.idToken);
        const existingSnap = await getFirestoreRestDoc(
          actor.idToken,
          `invoices/${targetInvoiceId}`,
          txId
        );

        if (isUpdatingExisting && !existingSnap.exists) {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json(
            { error: 'The draft invoice you are editing could not be found.' },
            { status: 404 }
          );
        }

        if (existingSnap.exists && existingSnap.data?.status !== 'draft') {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json(
            {
              error: `Invoice ${String(existingSnap.data?.invoiceNumber || targetInvoiceId)} has already been finalised and is locked against draft edits.`,
            },
            { status: 409 }
          );
        }

        const draftNumber =
          existingSnap.exists && typeof existingSnap.data?.invoiceNumber === 'string'
            ? existingSnap.data.invoiceNumber
            : generateDraftInvoiceNumber();

        const recordPayload: Record<string, unknown> = {
          id: targetInvoiceId,
          invoiceNumber: draftNumber,
          isDraftNumber: true,
          status: 'draft',
          ...computed,
          createdByUid:
            existingSnap.exists && typeof existingSnap.data?.createdByUid === 'string'
              ? existingSnap.data.createdByUid
              : actor.uid,
          createdByEmail:
            existingSnap.exists && typeof existingSnap.data?.createdByEmail === 'string'
              ? existingSnap.data.createdByEmail
              : actor.email,
          createdByRole:
            existingSnap.exists &&
            (existingSnap.data?.createdByRole === 'owner' ||
              existingSnap.data?.createdByRole === 'director')
              ? existingSnap.data.createdByRole
              : actor.role,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          createdAt: existingSnap.exists
            ? parseTimestampOrSentinel(existingSnap.data?.createdAt)
            : SERVER_TIMESTAMP_SENTINEL,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        };

        const encodedInvoice = encodeFirestorePayloadWithTransforms(recordPayload);
        const invoiceWrite: FirestoreCommitWrite = {
          update: {
            name: getDocumentResourceName(`invoices/${targetInvoiceId}`),
            fields: encodedInvoice.fields,
          },
          currentDocument: existingSnap.exists
            ? { updateTime: existingSnap.updateTime }
            : { exists: false },
          ...(encodedInvoice.updateTransforms.length > 0
            ? { updateTransforms: encodedInvoice.updateTransforms }
            : {}),
        };

        const auditWrite = buildAuditWrite({
          actorUid: actor.uid,
          actorEmail: actor.email,
          actorRole: actor.role,
          action: existingSnap.exists ? 'update' : 'create',
          invoiceId: targetInvoiceId,
          invoiceNumber: draftNumber,
          grandTotalLkr: computed.grandTotalLkr,
          customerName: computed.customerSnapshot.name,
          previousValues:
            existingSnap.exists && existingSnap.data
              ? `Draft ${String(existingSnap.data.invoiceNumber || '')} • LKR ${Number(existingSnap.data.grandTotalLkr || 0).toFixed(2)}`
              : undefined,
        });

        await commitFirestoreTransaction(actor.idToken, [invoiceWrite, auditWrite], txId);

        return NextResponse.json({
          ok: true,
          action: 'save_draft',
          invoiceId: targetInvoiceId,
          invoiceNumber: draftNumber,
          status: 'draft',
          computed,
        });
      } catch (err) {
        if (txId) {
          await rollbackFirestoreTransaction(actor.idToken, txId);
        }
        if (isRetryableTransactionError(err) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 70 * attempt));
          continue;
        }
        const statusCode =
          err instanceof FirestoreRestError && err.status >= 400 && err.status < 600
            ? err.status
            : 500;
        return NextResponse.json(
          { error: toSafeUserMessage(err, 'Unable to save draft invoice right now.') },
          { status: statusCode }
        );
      }
    }
  }

  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let txId: string | undefined;
    try {
      txId = await beginFirestoreTransaction(actor.idToken);

      const [existingInvoiceSnap, counterSnap] = await Promise.all([
        getFirestoreRestDoc(actor.idToken, `invoices/${targetInvoiceId}`, txId),
        getFirestoreRestDoc(actor.idToken, 'invoiceCounters/main', txId),
      ]);

      if (isUpdatingExisting && !existingInvoiceSnap.exists) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: 'The draft invoice selected for finalisation no longer exists.' },
          { status: 404 }
        );
      }

      if (existingInvoiceSnap.exists && existingInvoiceSnap.data?.status !== 'draft') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          {
            error: `Invoice ${String(existingInvoiceSnap.data?.invoiceNumber || targetInvoiceId)} is already finalised and locked.`,
          },
          { status: 409 }
        );
      }

      const prevSeq =
        counterSnap.exists && typeof counterSnap.data?.lastSequence === 'number'
          ? Math.max(0, Math.floor(counterSnap.data.lastSequence))
          : 0;
      const nextSequence = prevSeq + 1;
      const officialInvoiceNumber = formatSequentialInvoiceNumber(
        verified.invoicePrefix,
        nextSequence
      );

      const invoicePayload: Record<string, unknown> = {
        id: targetInvoiceId,
        invoiceNumber: officialInvoiceNumber,
        isDraftNumber: false,
        sequenceNumber: nextSequence,
        status: 'issued',
        ...computed,
        amountPaidLkr: 0,
        outstandingBalanceLkr: computed.grandTotalLkr,
        paymentCount: 0,
        createdByUid:
          existingInvoiceSnap.exists && typeof existingInvoiceSnap.data?.createdByUid === 'string'
            ? existingInvoiceSnap.data.createdByUid
            : actor.uid,
        createdByEmail:
          existingInvoiceSnap.exists && typeof existingInvoiceSnap.data?.createdByEmail === 'string'
            ? existingInvoiceSnap.data.createdByEmail
            : actor.email,
        createdByRole:
          existingInvoiceSnap.exists &&
          (existingInvoiceSnap.data?.createdByRole === 'owner' ||
            existingInvoiceSnap.data?.createdByRole === 'director')
            ? existingInvoiceSnap.data.createdByRole
            : actor.role,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        issuedByUid: actor.uid,
        issuedByEmail: actor.email,
        issuedAt: SERVER_TIMESTAMP_SENTINEL,
        createdAt: existingInvoiceSnap.exists
          ? parseTimestampOrSentinel(existingInvoiceSnap.data?.createdAt)
          : SERVER_TIMESTAMP_SENTINEL,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const counterPayload: Record<string, unknown> = {
        id: 'main',
        prefix: verified.invoicePrefix,
        lastSequence: nextSequence,
        lastInvoiceId: targetInvoiceId,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedInvoice = encodeFirestorePayloadWithTransforms(invoicePayload);
      const encodedCounter = encodeFirestorePayloadWithTransforms(counterPayload);

      const invoiceWrite: FirestoreCommitWrite = {
        update: {
          name: getDocumentResourceName(`invoices/${targetInvoiceId}`),
          fields: encodedInvoice.fields,
        },
        currentDocument: existingInvoiceSnap.exists
          ? { updateTime: existingInvoiceSnap.updateTime }
          : { exists: false },
        updateTransforms: encodedInvoice.updateTransforms,
      };

      const counterWrite: FirestoreCommitWrite = {
        update: {
          name: getDocumentResourceName('invoiceCounters/main'),
          fields: encodedCounter.fields,
        },
        currentDocument: counterSnap.exists
          ? { updateTime: counterSnap.updateTime }
          : { exists: false },
        updateTransforms: encodedCounter.updateTransforms,
      };

      const auditWrite = buildAuditWrite({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'issue',
        invoiceId: targetInvoiceId,
        invoiceNumber: officialInvoiceNumber,
        grandTotalLkr: computed.grandTotalLkr,
        customerName: computed.customerSnapshot.name,
        previousValues:
          existingInvoiceSnap.exists && existingInvoiceSnap.data
            ? `Draft ${String(existingInvoiceSnap.data.invoiceNumber || '')}`
            : undefined,
      });

      await commitFirestoreTransaction(
        actor.idToken,
        [counterWrite, invoiceWrite, auditWrite],
        txId
      );

      return NextResponse.json({
        ok: true,
        action: 'finalise',
        invoiceId: targetInvoiceId,
        invoiceNumber: officialInvoiceNumber,
        sequenceNumber: nextSequence,
        status: 'issued',
        computed,
      });
    } catch (err) {
      if (txId) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
      }
      if (isRetryableTransactionError(err) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 80 * attempt));
        continue;
      }
      const statusCode =
        err instanceof FirestoreRestError && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
      return NextResponse.json(
        { error: toSafeUserMessage(err, 'Unable to finalise invoice right now.') },
        { status: statusCode }
      );
    }
  }

  return NextResponse.json(
    { error: 'Invoice numbering experienced high concurrency. Please try finalising again.' },
    { status: 409 }
  );
}
