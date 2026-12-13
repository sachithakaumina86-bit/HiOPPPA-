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
  rollbackFirestoreTransaction,
  SERVER_TIMESTAMP_SENTINEL,
} from '@/lib/firestore-rest';
import { authenticateInvoiceActor } from '@/lib/invoice-server';
import { getInvoiceAmountPaid } from '@/lib/invoice-validation';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from '@/lib/security';
import { InvoiceRecord } from '@/lib/types';

interface InvoiceStatusBody {
  action: 'mark_sent' | 'cancel';
  invoiceId: string;
  reason?: string;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

function preserveInvoiceTimestamps(data: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...data };
  for (const field of ['createdAt', 'updatedAt', 'issuedAt', 'sentAt', 'cancelledAt', 'lastPaymentAt']) {
    const val = copy[field];
    if (typeof val === 'string' && val) {
      const dt = new Date(val);
      if (!Number.isNaN(dt.getTime())) {
        copy[field] = rawTimestamp(val);
      }
    }
  }
  return copy;
}

export async function POST(req: NextRequest) {
  let body: InvoiceStatusBody;
  try {
    body = (await req.json()) as InvoiceStatusBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action =
    body?.action === 'mark_sent'
      ? 'mark_sent'
      : body?.action === 'cancel'
        ? 'cancel'
        : null;
  if (!action) {
    return NextResponse.json(
      { error: 'Unsupported invoice status action. Expected "mark_sent" or "cancel".' },
      { status: 400 }
    );
  }

  const invoiceId = sanitizeSingleLine(body.invoiceId || '', 128);
  if (!VALID_DOC_ID_RE.test(invoiceId)) {
    return NextResponse.json({ error: 'Invalid invoice document ID.' }, { status: 400 });
  }

  const auth = await authenticateInvoiceActor(
    req,
    action === 'cancel' ? 'approve' : 'edit'
  );
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const reason = sanitizePlainText(body.reason || '', 400);
  if (action === 'cancel' && reason.length < 3) {
    return NextResponse.json(
      { error: 'Please provide a clear cancellation reason (minimum 3 characters).' },
      { status: 400 }
    );
  }

  const actor = auth.actor;
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let txId: string | undefined;
    try {
      txId = await beginFirestoreTransaction(actor.idToken);
      const snap = await getFirestoreRestDoc(actor.idToken, `invoices/${invoiceId}`, txId);
      if (!snap.exists || !snap.data) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json({ error: 'Invoice record could not be found.' }, { status: 404 });
      }

      const existing = snap.data as unknown as InvoiceRecord;

      if (action === 'mark_sent') {
        if (existing.status !== 'issued') {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json(
            {
              error:
                existing.status === 'draft'
                  ? 'Finalise this draft invoice before marking it as Sent.'
                  : existing.status === 'sent'
                    ? 'This invoice is already marked as Sent.'
                    : existing.status === 'cancelled'
                      ? 'Cancelled invoices cannot be marked as Sent.'
                      : `Invoice is already in "${existing.status.replace('_', ' ')}" state.`,
            },
            { status: 409 }
          );
        }

        const nextPayload = preserveInvoiceTimestamps({
          ...snap.data,
          status: 'sent',
          sentAt: SERVER_TIMESTAMP_SENTINEL,
          sentByUid: actor.uid,
          sentByEmail: actor.email,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        });

        const encodedInvoice = encodeFirestorePayloadWithTransforms(nextPayload);
        const invoiceWrite: FirestoreCommitWrite = {
          update: {
            name: getDocumentResourceName(`invoices/${invoiceId}`),
            fields: encodedInvoice.fields,
          },
          currentDocument: { updateTime: snap.updateTime },
          updateTransforms: encodedInvoice.updateTransforms,
        };

        const auditId = `inv_sent_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const encodedAudit = encodeFirestorePayloadWithTransforms({
          id: auditId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          actorRole: actor.role,
          module: 'invoices',
          action: 'mark_sent',
          entityType: 'invoice',
          entityId: invoiceId,
          summary: `Marked invoice ${existing.invoiceNumber} (${existing.customerSnapshot?.name || 'Customer'}) as Sent`,
          previousValues: `status: ${existing.status}`,
          updatedValues: 'status: sent',
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        });

        const auditWrite: FirestoreCommitWrite = {
          update: {
            name: getDocumentResourceName(`auditLogs/${auditId}`),
            fields: encodedAudit.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedAudit.updateTransforms,
        };

        await commitFirestoreTransaction(actor.idToken, [invoiceWrite, auditWrite], txId);

        return NextResponse.json({
          ok: true,
          action: 'mark_sent',
          invoiceId,
          status: 'sent',
        });
      }

      // action === 'cancel'
      if (existing.status === 'draft') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: 'Draft invoices should be deleted rather than cancelled.' },
          { status: 409 }
        );
      }
      if (existing.status === 'cancelled') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: `Invoice ${existing.invoiceNumber} is already cancelled.` },
          { status: 409 }
        );
      }

      const paidAmount = getInvoiceAmountPaid(existing);
      if (paidAmount > 0 || existing.status === 'paid' || existing.status === 'partially_paid') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          {
            error: `Cannot cancel invoice ${existing.invoiceNumber} because LKR ${paidAmount.toFixed(2)} in recorded payment(s) is active. Reverse all recorded payments first.`,
          },
          { status: 409 }
        );
      }

      const nextPayload = preserveInvoiceTimestamps({
        ...snap.data,
        status: 'cancelled',
        amountPaidLkr: 0,
        outstandingBalanceLkr: 0,
        cancelledAt: SERVER_TIMESTAMP_SENTINEL,
        cancelledByUid: actor.uid,
        cancelledByEmail: actor.email,
        cancellationReason: reason,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      });

      const encodedInvoice = encodeFirestorePayloadWithTransforms(nextPayload);
      const invoiceWrite: FirestoreCommitWrite = {
        update: {
          name: getDocumentResourceName(`invoices/${invoiceId}`),
          fields: encodedInvoice.fields,
        },
        currentDocument: { updateTime: snap.updateTime },
        updateTransforms: encodedInvoice.updateTransforms,
      };

      const auditId = `inv_cancel_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const encodedAudit = encodeFirestorePayloadWithTransforms({
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'invoices',
        action: 'cancel',
        entityType: 'invoice',
        entityId: invoiceId,
        summary: `Cancelled issued invoice ${existing.invoiceNumber} (${existing.customerSnapshot?.name || 'Customer'}) — Reason: ${reason}`.slice(0, 490),
        previousValues: `status: ${existing.status}`,
        updatedValues: `status: cancelled • ${reason}`.slice(0, 500),
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      });

      const auditWrite: FirestoreCommitWrite = {
        update: {
          name: getDocumentResourceName(`auditLogs/${auditId}`),
          fields: encodedAudit.fields,
        },
        currentDocument: { exists: false },
        updateTransforms: encodedAudit.updateTransforms,
      };

      await commitFirestoreTransaction(actor.idToken, [invoiceWrite, auditWrite], txId);

      return NextResponse.json({
        ok: true,
        action: 'cancel',
        invoiceId,
        status: 'cancelled',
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
        { error: toSafeUserMessage(err, 'Unable to update invoice status right now.') },
        { status: statusCode }
      );
    }
  }

  return NextResponse.json(
    { error: 'Unable to complete status update due to concurrent edits. Please try again.' },
    { status: 409 }
  );
}
