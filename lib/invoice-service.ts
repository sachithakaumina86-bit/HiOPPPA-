import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { normalizeDoc } from './cms-service';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ComputedInvoiceData,
  InvoicePaymentMethod,
  InvoiceValidationInput,
} from './invoice-validation';
import { ManagementActor, writeAuditLog } from './management-service';
import { toSafeUserMessage } from './security';
import { InvoiceRecord, InvoiceStatus, PaymentRecord } from './types';

export interface InvoiceValidateResponse {
  validated: boolean;
  invoicePrefix?: string;
  computed?: ComputedInvoiceData;
  error?: string;
  errors?: string[];
}

export interface InvoiceSaveResponse {
  ok: boolean;
  action: 'save_draft' | 'finalise';
  invoiceId: string;
  invoiceNumber: string;
  sequenceNumber?: number;
  status: InvoiceStatus;
  computed: ComputedInvoiceData;
}

export interface InvoicePaymentResponse {
  ok: boolean;
  idempotentReplay?: boolean;
  payment: PaymentRecord;
  invoiceUpdate?: {
    id: string;
    status: InvoiceStatus;
    amountPaidLkr: number;
    outstandingBalanceLkr: number;
    paymentCount: number;
  };
}

async function getActiveIdToken(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  return currentUser.getIdToken();
}

export function subscribeInvoices(
  callback: (items: InvoiceRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'invoices'),
    orderBy('updatedAt', 'desc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<InvoiceRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load invoices.'));
    }
  );
}

export function subscribeInvoicePayments(
  callback: (items: PaymentRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'payments'),
    where('invoiceId', '>', ''),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeDoc<PaymentRecord>(d.data(), d.id))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load invoice payments.'));
    }
  );
}

export async function validateInvoiceServerSide(
  payload: InvoiceValidationInput,
  excludeInvoiceId?: string
): Promise<InvoiceValidateResponse> {
  const token = await getActiveIdToken();
  const res = await fetch('/api/invoices/validate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(
      excludeInvoiceId ? { ...payload, excludeInvoiceId } : payload
    ),
  });

  const json = (await res.json()) as InvoiceValidateResponse;
  if (!res.ok || !json.validated) {
    throw new Error(json.error || json.errors?.[0] || 'Invoice validation failed.');
  }
  return json;
}

export async function saveOrFinaliseInvoice(params: {
  action: 'save_draft' | 'finalise';
  invoiceId?: string;
  payload: InvoiceValidationInput;
}): Promise<InvoiceSaveResponse> {
  const token = await getActiveIdToken();
  const res = await fetch('/api/invoices/save', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });

  const json = (await res.json()) as Partial<InvoiceSaveResponse> & {
    error?: string;
    errors?: string[];
  };
  if (!res.ok || !json.ok || !json.invoiceId || !json.invoiceNumber || !json.computed) {
    throw new Error(
      json.error ||
        json.errors?.[0] ||
        (params.action === 'finalise'
          ? 'Unable to finalise invoice.'
          : 'Unable to save draft invoice.')
    );
  }

  return json as InvoiceSaveResponse;
}

export async function updateInvoiceLifecycleStatus(params: {
  action: 'mark_sent' | 'cancel';
  invoiceId: string;
  reason?: string;
}): Promise<{ ok: boolean; status: InvoiceStatus }> {
  const token = await getActiveIdToken();
  const res = await fetch('/api/invoices/status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });

  const json = (await res.json()) as { ok?: boolean; status?: InvoiceStatus; error?: string };
  if (!res.ok || !json.ok || !json.status) {
    throw new Error(json.error || 'Unable to update invoice status.');
  }
  return { ok: true, status: json.status };
}

export async function fetchInvoicePaymentsByInvoiceId(
  invoiceId: string
): Promise<PaymentRecord[]> {
  const token = await getActiveIdToken();
  const res = await fetch(
    `/api/invoices/payments?invoiceId=${encodeURIComponent(invoiceId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }
  );
  const json = (await res.json()) as { ok?: boolean; payments?: PaymentRecord[]; error?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Unable to load payment history.');
  }
  return json.payments || [];
}

export async function recordInvoicePayment(params: {
  invoiceId: string;
  amountLkr: number;
  method: InvoicePaymentMethod;
  paymentDate: string;
  referenceNumber?: string;
  notes?: string;
  idempotencyKey: string;
}): Promise<InvoicePaymentResponse> {
  const token = await getActiveIdToken();
  const res = await fetch('/api/invoices/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'record',
      ...params,
    }),
  });
  const json = (await res.json()) as Partial<InvoicePaymentResponse> & { error?: string };
  if (!res.ok || !json.ok || !json.payment) {
    throw new Error(json.error || 'Unable to record invoice payment.');
  }
  return json as InvoicePaymentResponse;
}

export async function reverseInvoicePayment(params: {
  invoiceId: string;
  paymentId: string;
  reason: string;
}): Promise<{
  ok: boolean;
  status: InvoiceStatus;
  amountPaidLkr: number;
  outstandingBalanceLkr: number;
}> {
  const token = await getActiveIdToken();
  const res = await fetch('/api/invoices/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'reverse',
      ...params,
    }),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    status?: InvoiceStatus;
    amountPaidLkr?: number;
    outstandingBalanceLkr?: number;
    error?: string;
  };
  if (!res.ok || !json.ok || !json.status) {
    throw new Error(json.error || 'Unable to reverse payment.');
  }
  return {
    ok: true,
    status: json.status,
    amountPaidLkr: Number(json.amountPaidLkr || 0),
    outstandingBalanceLkr: Number(json.outstandingBalanceLkr || 0),
  };
}

export async function deleteDraftInvoice(
  invoiceId: string,
  actor: ManagementActor
): Promise<void> {
  const ref = doc(db, 'invoices', invoiceId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Draft invoice could not be found.');
    }
    const existing = normalizeDoc<InvoiceRecord>(snap.data(), snap.id);
    if (existing.status !== 'draft') {
      throw new Error('Finalised and issued invoices are permanently locked and cannot be deleted.');
    }

    await deleteDoc(ref);

    await writeAuditLog({
      actor,
      module: 'invoices',
      action: 'delete',
      entityType: 'invoice',
      entityId: invoiceId,
      summary: `Deleted draft invoice ${existing.invoiceNumber} (${existing.customerSnapshot?.name || 'Customer'})`,
      previousValues: `${existing.invoiceNumber} • LKR ${Number(existing.grandTotalLkr || 0).toFixed(2)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invoices/${invoiceId}`);
    throw err;
  }
}
