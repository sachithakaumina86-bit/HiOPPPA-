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
  runFirestoreRestQuery,
  SERVER_TIMESTAMP_SENTINEL,
} from '@/lib/firestore-rest';
import { authenticateInvoiceActor } from '@/lib/invoice-server';
import {
  computePostPaymentInvoiceState,
  generateReceiptNumber,
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  InvoicePaymentMethod,
  normalizeRegisteredCustomerId,
  validateInvoicePaymentInput,
} from '@/lib/invoice-validation';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from '@/lib/security';
import { InvoiceRecord, PaymentRecord } from '@/lib/types';

interface RecordInvoicePaymentBody {
  action: 'record';
  invoiceId: string;
  amountLkr: number;
  method: InvoicePaymentMethod;
  paymentDate: string;
  referenceNumber?: string;
  notes?: string;
  idempotencyKey: string;
}

interface ReverseInvoicePaymentBody {
  action: 'reverse';
  invoiceId: string;
  paymentId: string;
  reason: string;
}

type InvoicePaymentBody = RecordInvoicePaymentBody | ReverseInvoicePaymentBody;

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

function preserveTimestamps(
  data: Record<string, unknown>,
  fields: string[]
): Record<string, unknown> {
  const copy = { ...data };
  for (const field of fields) {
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

export async function GET(req: NextRequest) {
  const auth = await authenticateInvoiceActor(req, 'view');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const scope = sanitizeSingleLine(req.nextUrl.searchParams.get('scope') || '', 20);
  const invoiceId = sanitizeSingleLine(req.nextUrl.searchParams.get('invoiceId') || '', 128);

  if (scope !== 'all' && !VALID_DOC_ID_RE.test(invoiceId)) {
    return NextResponse.json({ error: 'Valid invoiceId parameter is required.' }, { status: 400 });
  }

  try {
    const rows =
      scope === 'all'
        ? await runFirestoreRestQuery(auth.actor.idToken, {
            from: [{ collectionId: 'payments' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'invoiceId' },
                op: 'GREATER_THAN',
                value: { stringValue: '' },
              },
            },
            limit: 400,
          })
        : await runFirestoreRestQuery(auth.actor.idToken, {
            from: [{ collectionId: 'payments' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'invoiceId' },
                op: 'EQUAL',
                value: { stringValue: invoiceId },
              },
            },
            limit: 100,
          });

    const payments: PaymentRecord[] = rows
      .map((row) => ({
        ...(row.data as unknown as PaymentRecord),
        id: row.id,
      }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return NextResponse.json({ ok: true, payments });
  } catch (err) {
    const statusCode =
      err instanceof FirestoreRestError && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Unable to load invoice payment history.') },
      { status: statusCode }
    );
  }
}

export async function POST(req: NextRequest) {
  let body: InvoicePaymentBody;
  try {
    body = (await req.json()) as InvoicePaymentBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (body?.action !== 'record' && body?.action !== 'reverse') {
    return NextResponse.json(
      { error: 'Unsupported action. Expected "record" or "reverse".' },
      { status: 400 }
    );
  }

  const invoiceId = sanitizeSingleLine(body.invoiceId || '', 128);
  if (!VALID_DOC_ID_RE.test(invoiceId)) {
    return NextResponse.json({ error: 'Invalid invoice document ID.' }, { status: 400 });
  }

  const auth = await authenticateInvoiceActor(
    req,
    body.action === 'reverse' ? 'approve' : 'create_or_edit'
  );
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const actor = auth.actor;

  if (body.action === 'record') {
    const rawKey = sanitizeSingleLine(body.idempotencyKey || '', 72).replace(/[^a-zA-Z0-9_-]/g, '');
    if (rawKey.length < 8) {
      return NextResponse.json(
        { error: 'Missing valid payment idempotency key.' },
        { status: 400 }
      );
    }

    const paymentDocId = `pay_inv_${rawKey}`;
    const maxAttempts = 4;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let txId: string | undefined;
      try {
        txId = await beginFirestoreTransaction(actor.idToken);

        const [invSnap, paySnap] = await Promise.all([
          getFirestoreRestDoc(actor.idToken, `invoices/${invoiceId}`, txId),
          getFirestoreRestDoc(actor.idToken, `payments/${paymentDocId}`, txId),
        ]);

        if (!invSnap.exists || !invSnap.data) {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json({ error: 'Invoice record could not be found.' }, { status: 404 });
        }

        const existingInvoice = invSnap.data as unknown as InvoiceRecord;

        // Idempotent replay protection
        if (paySnap.exists && paySnap.data) {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json({
            ok: true,
            idempotentReplay: true,
            payment: {
              ...(paySnap.data as unknown as PaymentRecord),
              id: paymentDocId,
            },
            invoice: existingInvoice,
          });
        }

        if (existingInvoice.status === 'draft') {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json(
            { error: 'Finalise this draft invoice before recording payments.' },
            { status: 409 }
          );
        }
        if (existingInvoice.status === 'cancelled') {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json(
            { error: 'Payments cannot be recorded on a cancelled invoice.' },
            { status: 409 }
          );
        }

        const currentPaidLkr = getInvoiceAmountPaid(existingInvoice);
        const outstandingBalanceLkr = getInvoiceOutstandingBalance(existingInvoice);

        const validated = validateInvoicePaymentInput({
          amountLkr: body.amountLkr,
          method: body.method,
          paymentDate: body.paymentDate,
          referenceNumber: body.referenceNumber,
          notes: body.notes,
          outstandingBalanceLkr,
        });

        if (!validated.valid) {
          await rollbackFirestoreTransaction(actor.idToken, txId);
          return NextResponse.json({ error: validated.error }, { status: 400 });
        }

        const projection = computePostPaymentInvoiceState({
          grandTotalLkr: Number(existingInvoice.grandTotalLkr || 0),
          currentAmountPaidLkr: currentPaidLkr,
          paymentDeltaLkr: validated.data.amountLkr,
          wasSentPreviously: Boolean(existingInvoice.sentAt || existingInvoice.status === 'sent'),
        });

        const receiptNumber = generateReceiptNumber();
        const prevCount = Math.max(0, Number(existingInvoice.paymentCount || 0));

        const validCustomerId = normalizeRegisteredCustomerId(
          existingInvoice.customerId || existingInvoice.customerSnapshot?.customerId
        );
        const paymentPayload: Record<string, unknown> = {
          id: paymentDocId,
          invoiceId,
          invoiceNumber: existingInvoice.invoiceNumber,
          receiptNumber,
          ...(validCustomerId ? { customerId: validCustomerId } : {}),
          customerName: existingInvoice.customerSnapshot?.name || 'Customer',
          direction: 'inbound',
          method: validated.data.method,
          amountLkr: validated.data.amountLkr,
          status: 'verified',
          referenceNumber: validated.data.referenceNumber,
          paymentDate: validated.data.paymentDate,
          ...(validated.data.notes ? { notes: validated.data.notes } : {}),
          verifiedByEmail: actor.email,
          recordedByUid: actor.uid,
          recordedByEmail: actor.email,
          idempotencyKey: rawKey,
          createdAt: SERVER_TIMESTAMP_SENTINEL,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        };

        const invoicePayload = preserveTimestamps(
          {
            ...invSnap.data,
            status: projection.nextStatus,
            amountPaidLkr: projection.amountPaidLkr,
            outstandingBalanceLkr: projection.outstandingBalanceLkr,
            paymentCount: prevCount + 1,
            lastPaymentAt: SERVER_TIMESTAMP_SENTINEL,
            updatedByUid: actor.uid,
            updatedByEmail: actor.email,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          },
          ['createdAt', 'issuedAt', 'sentAt', 'cancelledAt']
        );

        const auditId = `inv_pay_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const auditPayload = {
          id: auditId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          actorRole: actor.role,
          module: 'invoices',
          action: 'record_payment',
          entityType: 'invoice',
          entityId: invoiceId,
          summary: `Recorded ${validated.data.method.replace('_', ' ')} payment ${receiptNumber} of ${existingInvoice.currency || 'LKR'} ${validated.data.amountLkr.toFixed(2)} for invoice ${existingInvoice.invoiceNumber}`.slice(
            0,
            490
          ),
          previousValues: `Paid ${currentPaidLkr.toFixed(2)} • Balance ${outstandingBalanceLkr.toFixed(2)}`,
          updatedValues: `Paid ${projection.amountPaidLkr.toFixed(2)} • Balance ${projection.outstandingBalanceLkr.toFixed(2)} • Status ${projection.nextStatus}`,
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        };

        const encodedPay = encodeFirestorePayloadWithTransforms(paymentPayload);
        const encodedInv = encodeFirestorePayloadWithTransforms(invoicePayload);
        const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

        const writes: FirestoreCommitWrite[] = [
          {
            update: {
              name: getDocumentResourceName(`payments/${paymentDocId}`),
              fields: encodedPay.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedPay.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`invoices/${invoiceId}`),
              fields: encodedInv.fields,
            },
            currentDocument: { updateTime: invSnap.updateTime },
            updateTransforms: encodedInv.updateTransforms,
          },
          {
            update: {
              name: getDocumentResourceName(`auditLogs/${auditId}`),
              fields: encodedAudit.fields,
            },
            currentDocument: { exists: false },
            updateTransforms: encodedAudit.updateTransforms,
          },
        ];

        await commitFirestoreTransaction(actor.idToken, writes, txId);

        const nowIso = new Date().toISOString();
        return NextResponse.json({
          ok: true,
          idempotentReplay: false,
          payment: {
            ...paymentPayload,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          invoiceUpdate: {
            id: invoiceId,
            status: projection.nextStatus,
            amountPaidLkr: projection.amountPaidLkr,
            outstandingBalanceLkr: projection.outstandingBalanceLkr,
            paymentCount: prevCount + 1,
          },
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
          { error: toSafeUserMessage(err, 'Unable to record invoice payment right now.') },
          { status: statusCode }
        );
      }
    }

    return NextResponse.json(
      { error: 'Unable to record payment due to concurrent invoice updates. Please retry.' },
      { status: 409 }
    );
  }

  // action === 'reverse'
  const paymentId = sanitizeSingleLine(body.paymentId || '', 128);
  const reason = sanitizePlainText(body.reason || '', 400);
  if (!VALID_DOC_ID_RE.test(paymentId)) {
    return NextResponse.json({ error: 'Invalid payment document ID.' }, { status: 400 });
  }
  if (reason.length < 3) {
    return NextResponse.json(
      { error: 'Provide a clear reason (at least 3 characters) to reverse a payment.' },
      { status: 400 }
    );
  }

  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let txId: string | undefined;
    try {
      txId = await beginFirestoreTransaction(actor.idToken);

      const [invSnap, paySnap] = await Promise.all([
        getFirestoreRestDoc(actor.idToken, `invoices/${invoiceId}`, txId),
        getFirestoreRestDoc(actor.idToken, `payments/${paymentId}`, txId),
      ]);

      if (!invSnap.exists || !invSnap.data) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json({ error: 'Invoice record could not be found.' }, { status: 404 });
      }
      if (!paySnap.exists || !paySnap.data) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json({ error: 'Payment record could not be found.' }, { status: 404 });
      }

      const existingInvoice = invSnap.data as unknown as InvoiceRecord;
      const existingPayment = paySnap.data as unknown as PaymentRecord;

      if (existingPayment.invoiceId !== invoiceId) {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: 'Selected payment record does not belong to this invoice.' },
          { status: 400 }
        );
      }
      if (existingPayment.status !== 'verified') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: 'This payment has already been reversed or voided.' },
          { status: 409 }
        );
      }
      if (existingInvoice.status === 'draft' || existingInvoice.status === 'cancelled') {
        await rollbackFirestoreTransaction(actor.idToken, txId);
        return NextResponse.json(
          { error: 'Payments can only be reversed on active finalised invoices.' },
          { status: 409 }
        );
      }

      const currentPaidLkr = getInvoiceAmountPaid(existingInvoice);
      const paymentAmount = Math.max(0, Number(existingPayment.amountLkr || 0));

      const projection = computePostPaymentInvoiceState({
        grandTotalLkr: Number(existingInvoice.grandTotalLkr || 0),
        currentAmountPaidLkr: currentPaidLkr,
        paymentDeltaLkr: -paymentAmount,
        wasSentPreviously: Boolean(existingInvoice.sentAt),
      });

      const reversedPayPayload = preserveTimestamps(
        {
          ...paySnap.data,
          status: 'refunded',
          reversalReason: reason,
          reversedAt: SERVER_TIMESTAMP_SENTINEL,
          reversedByUid: actor.uid,
          reversedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt']
      );

      const nextCount = Math.max(0, Number(existingInvoice.paymentCount || 1) - 1);
      const updatedInvPayload = preserveTimestamps(
        {
          ...invSnap.data,
          status: projection.nextStatus,
          amountPaidLkr: projection.amountPaidLkr,
          outstandingBalanceLkr: projection.outstandingBalanceLkr,
          paymentCount: nextCount,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
        ['createdAt', 'issuedAt', 'sentAt', 'cancelledAt', 'lastPaymentAt']
      );

      const auditId = `inv_rev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const auditPayload = {
        id: auditId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        module: 'invoices',
        action: 'reverse_payment',
        entityType: 'invoice',
        entityId: invoiceId,
        summary: `Reversed payment ${existingPayment.receiptNumber || existingPayment.referenceNumber} (${existingInvoice.currency || 'LKR'} ${paymentAmount.toFixed(2)}) on invoice ${existingInvoice.invoiceNumber} — Reason: ${reason}`.slice(
          0,
          490
        ),
        previousValues: `Paid ${currentPaidLkr.toFixed(2)} • Status ${existingInvoice.status}`,
        updatedValues: `Paid ${projection.amountPaidLkr.toFixed(2)} • Balance ${projection.outstandingBalanceLkr.toFixed(2)} • Status ${projection.nextStatus}`,
        createdAt: SERVER_TIMESTAMP_SENTINEL,
      };

      const encodedPay = encodeFirestorePayloadWithTransforms(reversedPayPayload);
      const encodedInv = encodeFirestorePayloadWithTransforms(updatedInvPayload);
      const encodedAudit = encodeFirestorePayloadWithTransforms(auditPayload);

      const writes: FirestoreCommitWrite[] = [
        {
          update: {
            name: getDocumentResourceName(`payments/${paymentId}`),
            fields: encodedPay.fields,
          },
          currentDocument: { updateTime: paySnap.updateTime },
          updateTransforms: encodedPay.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`invoices/${invoiceId}`),
            fields: encodedInv.fields,
          },
          currentDocument: { updateTime: invSnap.updateTime },
          updateTransforms: encodedInv.updateTransforms,
        },
        {
          update: {
            name: getDocumentResourceName(`auditLogs/${auditId}`),
            fields: encodedAudit.fields,
          },
          currentDocument: { exists: false },
          updateTransforms: encodedAudit.updateTransforms,
        },
      ];

      await commitFirestoreTransaction(actor.idToken, writes, txId);

      return NextResponse.json({
        ok: true,
        paymentId,
        invoiceId,
        status: projection.nextStatus,
        amountPaidLkr: projection.amountPaidLkr,
        outstandingBalanceLkr: projection.outstandingBalanceLkr,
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
        { error: toSafeUserMessage(err, 'Unable to reverse invoice payment right now.') },
        { status: statusCode }
      );
    }
  }

  return NextResponse.json(
    { error: 'Unable to reverse payment due to concurrent updates. Please try again.' },
    { status: 409 }
  );
}
