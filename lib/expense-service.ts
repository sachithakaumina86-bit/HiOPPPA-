import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { normalizeDoc, stripUndefined, toSafeId } from './cms-service';
import {
  computeExpensePaymentState,
  computeExpenseTotals,
  computeNextDueDate,
  DEFAULT_EXPENSE_CATEGORIES,
  generateExpenseNumber,
  inferExpenseCostScope,
  normalizeExpenseRecord,
  normalizePaymentMethod,
} from './expense-validation';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  createSystemNotification,
  ManagementActor,
  writeAuditLog,
} from './management-service';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import {
  ExpenseAttachmentRecord,
  ExpenseCategoryRecord,
  ExpenseCostScope,
  ExpensePaymentMethod,
  ExpensePaymentRecord,
  ExpensePaymentStatus,
  ExpenseRecord,
  RecurringExpenseConfig,
  RecurringFrequency,
} from './types';

function makeSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'category';
}

function isAuthorizedExpenseActor(actor: ManagementActor): boolean {
  return actor.role === 'owner' || actor.role === 'director';
}

async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read receipt file contents.'));
    };
    reader.onerror = () => reject(new Error('Unable to read receipt file contents.'));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackType: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = /^data:([^;]+);base64/i.exec(header);
  const mimeType = mimeMatch?.[1] || fallbackType || 'application/octet-stream';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function subscribeExpenseCategories(
  callback: (items: ExpenseCategoryRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'expenseCategories'),
    orderBy('displayOrder', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<ExpenseCategoryRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load expense categories.'));
    }
  );
}

export function subscribeExpensePayments(
  callback: (items: ExpensePaymentRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'expensePayments'),
    orderBy('createdAt', 'desc'),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<ExpensePaymentRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load expense payments.'));
    }
  );
}

export function subscribeExpenseAttachments(
  callback: (items: ExpenseAttachmentRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'expenseAttachments'),
    orderBy('createdAt', 'desc'),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<ExpenseAttachmentRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load expense receipts.'));
    }
  );
}

export function subscribeRecurringExpenses(
  callback: (items: RecurringExpenseConfig[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'recurringExpenses'),
    orderBy('nextDueDate', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<RecurringExpenseConfig>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load recurring expense schedules.'));
    }
  );
}

export async function ensureDefaultExpenseCategories(
  existingCategories: ExpenseCategoryRecord[],
  actor: ManagementActor
): Promise<number> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can initialize expense categories.');
  }
  const existingIds = new Set(existingCategories.map((c) => c.id));
  const missing = DEFAULT_EXPENSE_CATEGORIES.filter((def) => !existingIds.has(def.id));
  if (missing.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const def of missing) {
      batch.set(doc(db, 'expenseCategories', def.id), {
        id: def.id,
        name: def.name,
        slug: def.slug,
        description: def.description,
        active: true,
        isDefault: true,
        displayOrder: def.displayOrder,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'seed_categories',
      entityType: 'expenseCategories',
      entityId: 'defaults',
      summary: `Initialized ${missing.length} default company expense categories.`,
    });
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'expenseCategories');
  }
}

export async function saveExpenseCategory(
  input: {
    id?: string;
    name: string;
    description?: string;
    active: boolean;
    displayOrder?: number;
  },
  existingCategories: ExpenseCategoryRecord[],
  actor: ManagementActor
): Promise<string> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can manage expense categories.');
  }
  const name = sanitizeSingleLine(input.name, 80);
  if (name.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }
  const slug = makeSlug(name);
  const duplicate = existingCategories.find(
    (c) =>
      c.id !== input.id &&
      (c.name.toLowerCase() === name.toLowerCase() || c.slug === slug)
  );
  if (duplicate) {
    throw new Error(`A category named "${duplicate.name}" already exists.`);
  }

  const safeId = input.id
    ? toSafeId(input.id, 'cat')
    : toSafeId(`cat_${slug}_${Date.now().toString(36).slice(-4)}`, 'cat');
  const refDoc = doc(db, 'expenseCategories', safeId);

  try {
    const snap = await getDoc(refDoc);
    const prev = snap.exists() ? (snap.data() as ExpenseCategoryRecord) : null;
    await setDoc(
      refDoc,
      stripUndefined({
        id: safeId,
        name,
        slug: prev?.isDefault ? prev.slug : slug,
        description: sanitizePlainText(input.description || '', 300),
        active: Boolean(input.active),
        isDefault: Boolean(prev?.isDefault),
        displayOrder: Math.max(
          1,
          Math.round(input.displayOrder ?? prev?.displayOrder ?? existingCategories.length + 1)
        ),
        createdByUid: prev?.createdByUid || actor.uid,
        createdAt: prev?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: snap.exists() ? 'update_category' : 'create_category',
      entityType: 'expenseCategories',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Created'} expense category "${name}" (${input.active ? 'active' : 'inactive'}).`,
      previousValues: prev ? `name=${prev.name}, active=${prev.active}` : undefined,
      updatedValues: `name=${name}, active=${Boolean(input.active)}`,
    });
    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenseCategories/${safeId}`);
  }
}

export async function toggleExpenseCategoryActive(
  category: ExpenseCategoryRecord,
  active: boolean,
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can update expense categories.');
  }
  const safeId = toSafeId(category.id, 'cat');
  try {
    await updateDoc(doc(db, 'expenseCategories', safeId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'toggle_category',
      entityType: 'expenseCategories',
      entityId: safeId,
      summary: `${active ? 'Activated' : 'Deactivated'} expense category "${category.name}".`,
      previousValues: `active=${category.active}`,
      updatedValues: `active=${Boolean(active)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenseCategories/${safeId}`);
  }
}

export interface SaveCompanyExpenseInput {
  id?: string;
  expenseNumber?: string;
  title: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  description?: string;
  expenseDate: string;
  vendor?: string;
  referenceNumber?: string;
  baseAmountLkr: number;
  additionalChargesLkr?: number;
  taxLkr?: number;
  discountLkr?: number;
  paymentMethod: ExpensePaymentMethod;
  paymentStatus: ExpensePaymentStatus;
  amountPaidLkr?: number;
  paymentDate?: string;
  paymentReference?: string;
  paymentNotes?: string;
  costScope?: ExpenseCostScope;
  notes?: string;
}

export async function saveCompanyExpense(
  input: SaveCompanyExpenseInput,
  actor: ManagementActor
): Promise<{ expenseId: string; expenseNumber: string }> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can record or edit company expenses.');
  }

  const title = sanitizeSingleLine(input.title, 160);
  if (title.length < 2) {
    throw new Error('Expense title must be at least 2 characters.');
  }
  const expenseDate = sanitizeSingleLine(input.expenseDate, 30);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
    throw new Error('Please provide a valid expense date (YYYY-MM-DD).');
  }

  const totals = computeExpenseTotals({
    baseAmountLkr: input.baseAmountLkr,
    additionalChargesLkr: input.additionalChargesLkr,
    taxLkr: input.taxLkr,
    discountLkr: input.discountLkr,
  });

  if (totals.finalAmountLkr <= 0) {
    throw new Error('Final expense amount must be greater than LKR 0.');
  }

  const safeId = input.id
    ? toSafeId(input.id, 'exp')
    : toSafeId(`exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'exp');
  const expenseRef = doc(db, 'expenses', safeId);
  const categorySlug = sanitizeSingleLine(input.categorySlug || input.categoryId, 80) || 'other';
  const categoryId = sanitizeSingleLine(input.categoryId, 80) || undefined;
  const categoryName = sanitizeSingleLine(input.categoryName, 100) || 'Other Expenses';
  const costScope = inferExpenseCostScope(categorySlug, categoryId, input.costScope);
  const paymentMethod = normalizePaymentMethod(input.paymentMethod);

  let resolvedNumber = sanitizeSingleLine(input.expenseNumber || '', 40) || generateExpenseNumber();
  let isEdit = false;
  let prevSummaryForAudit = '';

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(expenseRef);
      isEdit = snap.exists();
      const prevRaw = snap.exists() ? (snap.data() as ExpenseRecord) : null;
      const prevNorm = prevRaw ? normalizeExpenseRecord(prevRaw) : null;

      if (prevNorm) {
        resolvedNumber = prevNorm.expenseNumber || resolvedNumber;
        prevSummaryForAudit = `total=${prevNorm.finalAmountLkr}, paid=${prevNorm.amountPaidLkr}, status=${prevNorm.paymentStatus}, category=${prevNorm.categoryName}`;
      }

      // Preserve existing follow-up payment totals on edit so payments are never silently wiped or bypassed
      let payState = computeExpensePaymentState(
        totals.finalAmountLkr,
        input.amountPaidLkr ?? 0,
        input.paymentStatus
      );

      let shouldCreateInitialPayment = false;
      if (!prevNorm) {
        shouldCreateInitialPayment = payState.amountPaidLkr > 0;
      } else {
        if (totals.finalAmountLkr < prevNorm.amountPaidLkr) {
          throw new Error(
            `Final amount cannot be reduced below already paid total (Rs. ${prevNorm.amountPaidLkr.toLocaleString()}).`
          );
        }
        if (prevNorm.amountPaidLkr > 0) {
          // Keep existing recorded payments authoritative; use Record Payment modal for additional payments
          payState = computeExpensePaymentState(totals.finalAmountLkr, prevNorm.amountPaidLkr);
        } else {
          // Previously unpaid expense: Owner can keep unpaid or record initial payment here
          shouldCreateInitialPayment = payState.amountPaidLkr > 0;
        }
      }

      const cleanPaymentDate =
        payState.amountPaidLkr > 0
          ? sanitizeSingleLine(input.paymentDate || expenseDate, 30)
          : '';

      tx.set(
        expenseRef,
        stripUndefined({
          id: safeId,
          expenseNumber: resolvedNumber,
          title,
          category: categorySlug,
          categoryId,
          categoryName,
          description: sanitizePlainText(input.description || '', 800),
          baseAmountLkr: totals.baseAmountLkr,
          additionalChargesLkr: totals.additionalChargesLkr,
          taxLkr: totals.taxLkr,
          discountLkr: totals.discountLkr,
          finalAmountLkr: totals.finalAmountLkr,
          amountLkr: totals.finalAmountLkr,
          vendor: sanitizeSingleLine(input.vendor || 'Direct / Unspecified Vendor', 120),
          referenceNumber: sanitizeSingleLine(input.referenceNumber || '', 80),
          expenseDate,
          paymentMethod,
          paymentStatus: payState.paymentStatus,
          amountPaidLkr: payState.amountPaidLkr,
          outstandingBalanceLkr: payState.outstandingBalanceLkr,
          paymentDate: cleanPaymentDate,
          paymentReference: sanitizeSingleLine(input.paymentReference || '', 100),
          paymentNotes: sanitizePlainText(input.paymentNotes || '', 400),
          attachmentCount: prevNorm ? prevNorm.attachmentCount : 0,
          recurringConfigId: prevRaw?.recurringConfigId,
          recurringDueDate: prevRaw?.recurringDueDate,
          costScope,
          notes: sanitizePlainText(input.notes || input.description || '', 400),
          recordedByUid: prevRaw?.recordedByUid || actor.uid,
          recordedByEmail: prevRaw?.recordedByEmail || actor.email,
          updatedByEmail: actor.email,
          createdAt: prevRaw?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      if (shouldCreateInitialPayment && payState.amountPaidLkr > 0) {
        const payId = `epay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        tx.set(
          doc(db, 'expensePayments', payId),
          stripUndefined({
            id: payId,
            expenseId: safeId,
            expenseNumber: resolvedNumber,
            expenseTitle: title,
            amountLkr: payState.amountPaidLkr,
            paymentMethod,
            paymentDate: cleanPaymentDate || expenseDate,
            referenceNumber: sanitizeSingleLine(
              input.paymentReference || input.referenceNumber || `INIT-${resolvedNumber}`,
              100
            ),
            notes: sanitizePlainText(
              input.paymentNotes || 'Initial payment recorded with expense entry',
              400
            ),
            recordedByUid: actor.uid,
            recordedByEmail: actor.email,
            createdAt: serverTimestamp(),
          })
        );
      }
    });

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: isEdit ? 'update' : 'create',
      entityType: 'expenses',
      entityId: safeId,
      summary: `${isEdit ? 'Updated' : 'Recorded'} expense ${resolvedNumber} "${title}" (Rs. ${totals.finalAmountLkr.toLocaleString()}).`,
      previousValues: prevSummaryForAudit || undefined,
      updatedValues: `total=${totals.finalAmountLkr}, category=${categoryName}, date=${expenseDate}`,
    });

    return { expenseId: safeId, expenseNumber: resolvedNumber };
  } catch (err) {
    if (err instanceof Error && err.message.includes('cannot be reduced')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `expenses/${safeId}`);
  }
}

export async function recordExpenseFollowUpPayment(
  params: {
    expenseId: string;
    amountLkr: number;
    paymentMethod: ExpensePaymentMethod;
    paymentDate: string;
    referenceNumber?: string;
    notes?: string;
    idempotencyKey?: string;
  },
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can record expense payments.');
  }

  const safeExpId = toSafeId(params.expenseId, 'exp');
  const payAmount = Math.round(Number(params.amountLkr) || 0);
  if (payAmount <= 0) {
    throw new Error('Payment amount must be greater than LKR 0.');
  }
  const paymentDate = sanitizeSingleLine(params.paymentDate, 30);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
    throw new Error('Please choose a valid payment date.');
  }

  const paymentMethod = normalizePaymentMethod(params.paymentMethod);
  const safeKey = params.idempotencyKey
    ? toSafeId(`epay_${safeExpId}_${params.idempotencyKey}`, 'epay')
    : toSafeId(`epay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'epay');

  const expRef = doc(db, 'expenses', safeExpId);
  const payRef = doc(db, 'expensePayments', safeKey);

  let auditPrev = '';
  let auditNext = '';
  let resolvedNumber = safeExpId;
  let resolvedTitle = '';

  try {
    await runTransaction(db, async (tx) => {
      const [expSnap, dupPaySnap] = await Promise.all([tx.get(expRef), tx.get(payRef)]);
      if (dupPaySnap.exists()) {
        throw new Error('This payment submission has already been recorded.');
      }
      if (!expSnap.exists()) {
        throw new Error('Expense record not found.');
      }

      const raw = expSnap.data() as ExpenseRecord;
      const norm = normalizeExpenseRecord(raw);
      resolvedNumber = norm.expenseNumber;
      resolvedTitle = norm.title;

      if (norm.outstandingBalanceLkr <= 0) {
        throw new Error('This expense has no remaining outstanding balance.');
      }
      if (payAmount > norm.outstandingBalanceLkr) {
        throw new Error(
          `Payment of Rs. ${payAmount.toLocaleString()} exceeds outstanding balance of Rs. ${norm.outstandingBalanceLkr.toLocaleString()}.`
        );
      }

      const nextPaid = norm.amountPaidLkr + payAmount;
      const nextState = computeExpensePaymentState(norm.finalAmountLkr, nextPaid);

      auditPrev = `paid=${norm.amountPaidLkr}, balance=${norm.outstandingBalanceLkr}, status=${norm.paymentStatus}`;
      auditNext = `paid=${nextState.amountPaidLkr}, balance=${nextState.outstandingBalanceLkr}, status=${nextState.paymentStatus}`;

      tx.set(
        payRef,
        stripUndefined({
          id: safeKey,
          expenseId: safeExpId,
          expenseNumber: resolvedNumber,
          expenseTitle: norm.title,
          amountLkr: payAmount,
          paymentMethod,
          paymentDate,
          referenceNumber: sanitizeSingleLine(params.referenceNumber || '', 100),
          notes: sanitizePlainText(params.notes || '', 400),
          idempotencyKey: params.idempotencyKey ? sanitizeSingleLine(params.idempotencyKey, 80) : undefined,
          recordedByUid: actor.uid,
          recordedByEmail: actor.email,
          createdAt: serverTimestamp(),
        })
      );

      tx.update(
        expRef,
        stripUndefined({
          amountPaidLkr: nextState.amountPaidLkr,
          outstandingBalanceLkr: nextState.outstandingBalanceLkr,
          paymentStatus: nextState.paymentStatus,
          paymentMethod,
          paymentDate,
          paymentReference: sanitizeSingleLine(
            params.referenceNumber || norm.paymentReference || '',
            100
          ),
          paymentNotes: sanitizePlainText(params.notes || norm.paymentNotes || '', 400),
          updatedByEmail: actor.email,
          updatedAt: serverTimestamp(),
        })
      );
    });

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'payment',
      entityType: 'expenses',
      entityId: safeExpId,
      summary: `Recorded payment of Rs. ${payAmount.toLocaleString()} against ${resolvedNumber} "${resolvedTitle}".`,
      previousValues: auditPrev,
      updatedValues: auditNext,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('exceeds') ||
        err.message.includes('outstanding balance') ||
        err.message.includes('already been recorded') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `expensePayments/${safeKey}`);
  }
}

export async function deleteCompanyExpense(
  expenseId: string,
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can delete expense records.');
  }
  const safeId = toSafeId(expenseId, 'exp');

  try {
    const [attSnap, paySnap] = await Promise.all([
      getDocs(query(collection(db, 'expenseAttachments'), where('expenseId', '==', safeId), limit(50))),
      getDocs(query(collection(db, 'expensePayments'), where('expenseId', '==', safeId), limit(100))),
    ]);

    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
    for (const attDoc of attSnap.docs) {
      const storagePath = (attDoc.data() as ExpenseAttachmentRecord).storagePath;
      if (storagePath && storagePath.startsWith('blob:')) {
        const blobId = toSafeId(storagePath.slice(5), 'att');
        await deleteDoc(doc(db, 'expenseReceiptBlobs', blobId)).catch(() => {});
      } else if (idToken && storagePath) {
        await fetch(
          `/api/admin/expense-receipt?path=${encodeURIComponent(storagePath)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` },
          }
        ).catch(() => {});
      }
    }

    const batch = writeBatch(db);
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    paySnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'expenses', safeId));
    await batch.commit();

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'delete',
      entityType: 'expenses',
      entityId: safeId,
      summary: `Deleted expense ${safeId} along with ${paySnap.size} payment log(s) and ${attSnap.size} receipt(s).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${safeId}`);
  }
}

const CLIENT_ALLOWED_RECEIPT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

export async function uploadExpenseReceipt(
  expenseId: string,
  file: File,
  actor: ManagementActor
): Promise<ExpenseAttachmentRecord> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can upload expense receipts.');
  }
  const safeExpId = toSafeId(expenseId, 'exp');
  const mimeType = (file.type || '').trim().toLowerCase();
  if (!CLIENT_ALLOWED_RECEIPT_TYPES.has(mimeType)) {
    throw new Error('Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG receipt.');
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('Receipt file must be under 10 MB.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Management authentication session expired. Please sign in again.');
  }
  const idToken = await currentUser.getIdToken();

  const attId = `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const safeFileName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 120) ||
    `receipt_${attId}`;
  const storagePath = `expense-receipts/${safeExpId}/${attId}_${safeFileName}`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('storagePath', storagePath);

  const res = await fetch('/api/admin/expense-receipt', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  const payload = (await res.json()) as {
    uploaded?: boolean;
    storageDeniedForDirector?: boolean;
    storagePath?: string;
    contentType?: string;
    sizeBytes?: number;
    error?: string;
  };

  let resolvedStoragePath = payload.storagePath || '';
  const resolvedContentType = payload.contentType || mimeType;
  const resolvedSizeBytes = payload.sizeBytes || file.size;

  if (!res.ok || !payload.uploaded || !resolvedStoragePath) {
    if (res.status === 403 && payload.storageDeniedForDirector && actor.role === 'director') {
      if (file.size > 650 * 1024) {
        throw new Error(
          'Director receipt uploads up to 650 KB are stored in Firestore when Storage rules restrict Director bucket access.'
        );
      }
      const dataUrl = await readFileAsDataUrl(file);
      try {
        await setDoc(doc(db, 'expenseReceiptBlobs', attId), {
          id: attId,
          contentType: resolvedContentType === 'image/jpg' ? 'image/jpeg' : resolvedContentType,
          sizeBytes: file.size,
          dataUrl,
          uploadedByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (blobErr) {
        handleFirestoreError(blobErr, OperationType.CREATE, `expenseReceiptBlobs/${attId}`);
      }
      resolvedStoragePath = `blob:${attId}`;
    } else {
      throw new Error(payload.error || 'Failed to upload receipt file.');
    }
  }

  const attRef = doc(db, 'expenseAttachments', attId);
  const expRef = doc(db, 'expenses', safeExpId);

  try {
    await runTransaction(db, async (tx) => {
      const expSnap = await tx.get(expRef);
      tx.set(
        attRef,
        stripUndefined({
          id: attId,
          expenseId: safeExpId,
          fileName: sanitizeSingleLine(file.name, 160) || safeFileName,
          contentType: resolvedContentType,
          sizeBytes: resolvedSizeBytes,
          storagePath: resolvedStoragePath,
          uploadedByUid: actor.uid,
          uploadedByEmail: actor.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      if (expSnap.exists()) {
        const curCount = Math.max(0, Number(expSnap.data().attachmentCount || 0));
        tx.update(expRef, {
          attachmentCount: curCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'upload_receipt',
      entityType: 'expenseAttachments',
      entityId: attId,
      summary: `Uploaded receipt "${file.name}" for expense ${safeExpId}.`,
    });

    return {
      id: attId,
      expenseId: safeExpId,
      fileName: file.name,
      contentType: resolvedContentType,
      sizeBytes: resolvedSizeBytes,
      storagePath: resolvedStoragePath,
      uploadedByUid: actor.uid,
      uploadedByEmail: actor.email,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenseAttachments/${attId}`);
  }
}

export async function replaceExpenseReceipt(
  existingAttachment: ExpenseAttachmentRecord,
  newFile: File,
  actor: ManagementActor
): Promise<ExpenseAttachmentRecord> {
  const uploaded = await uploadExpenseReceipt(existingAttachment.expenseId, newFile, actor);
  await deleteExpenseReceipt(existingAttachment, actor);
  return uploaded;
}

export async function deleteExpenseReceipt(
  attachment: ExpenseAttachmentRecord,
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can delete expense receipts.');
  }
  const safeAttId = toSafeId(attachment.id, 'att');
  const safeExpId = toSafeId(attachment.expenseId, 'exp');

  if (attachment.storagePath && attachment.storagePath.startsWith('blob:')) {
    const blobId = toSafeId(attachment.storagePath.slice(5), 'att');
    await deleteDoc(doc(db, 'expenseReceiptBlobs', blobId)).catch(() => {});
  } else {
    const currentUser = auth.currentUser;
    if (currentUser && attachment.storagePath) {
      const idToken = await currentUser.getIdToken();
      const res = await fetch(
        `/api/admin/expense-receipt?path=${encodeURIComponent(attachment.storagePath)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      if (!res.ok) {
        throw new Error('Unable to remove receipt file from storage.');
      }
    }
  }

  try {
    await runTransaction(db, async (tx) => {
      const expRef = doc(db, 'expenses', safeExpId);
      const expSnap = await tx.get(expRef);
      tx.delete(doc(db, 'expenseAttachments', safeAttId));
      if (expSnap.exists()) {
        const curCount = Math.max(0, Number(expSnap.data().attachmentCount || 0));
        tx.update(expRef, {
          attachmentCount: Math.max(0, curCount - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'delete_receipt',
      entityType: 'expenseAttachments',
      entityId: safeAttId,
      summary: `Deleted receipt "${attachment.fileName}" from expense ${safeExpId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenseAttachments/${safeAttId}`);
  }
}

export async function fetchExpenseReceiptBlobUrl(
  attachment: ExpenseAttachmentRecord,
  download = false
): Promise<{ blobUrl: string; contentType: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Management authentication required to access receipts.');
  }

  if (attachment.storagePath.startsWith('blob:')) {
    const blobId = toSafeId(attachment.storagePath.slice(5), 'att');
    const snap = await getDoc(doc(db, 'expenseReceiptBlobs', blobId));
    if (!snap.exists()) {
      throw new Error('Receipt document could not be found.');
    }
    const data = snap.data() as { dataUrl?: string; contentType?: string };
    if (!data.dataUrl) {
      throw new Error('Stored receipt data is unavailable.');
    }
    const blob = dataUrlToBlob(data.dataUrl, data.contentType || attachment.contentType);
    const blobUrl = URL.createObjectURL(blob);
    return { blobUrl, contentType: blob.type || attachment.contentType };
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch(
    `/api/admin/expense-receipt?path=${encodeURIComponent(attachment.storagePath)}&name=${encodeURIComponent(attachment.fileName)}&download=${download ? '1' : '0'}`,
    {
      headers: { Authorization: `Bearer ${idToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Unable to retrieve receipt file.');
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, contentType: blob.type || attachment.contentType };
}

export interface SaveRecurringExpenseInput {
  id?: string;
  name: string;
  categoryId: string;
  categoryName: string;
  vendor?: string;
  description?: string;
  amountLkr: number;
  costScope?: ExpenseCostScope;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  active: boolean;
  notes?: string;
}

export async function saveRecurringExpenseConfig(
  input: SaveRecurringExpenseInput,
  actor: ManagementActor
): Promise<string> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can configure recurring expenses.');
  }
  const name = sanitizeSingleLine(input.name, 140);
  if (name.length < 2) {
    throw new Error('Recurring expense name is required.');
  }
  const amountLkr = Math.max(0, Math.round(Number(input.amountLkr) || 0));
  if (amountLkr <= 0) {
    throw new Error('Recurring expense amount must be greater than LKR 0.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.nextDueDate)) {
    throw new Error('Valid Start Date and Next Due Date are required.');
  }

  const safeId = input.id
    ? toSafeId(input.id, 'rec')
    : toSafeId(`rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, 'rec');
  const refDoc = doc(db, 'recurringExpenses', safeId);

  try {
    const snap = await getDoc(refDoc);
    const prev = snap.exists() ? (snap.data() as RecurringExpenseConfig) : null;
    await setDoc(
      refDoc,
      stripUndefined({
        id: safeId,
        name,
        categoryId: sanitizeSingleLine(input.categoryId, 80),
        categoryName: sanitizeSingleLine(input.categoryName, 100),
        vendor: sanitizeSingleLine(input.vendor || '', 120),
        description: sanitizePlainText(input.description || '', 400),
        baseAmountLkr: amountLkr,
        amountLkr,
        costScope: inferExpenseCostScope(input.categoryId, input.categoryId, input.costScope),
        frequency: input.frequency,
        startDate: input.startDate,
        nextDueDate: input.nextDueDate,
        lastGeneratedDate: prev?.lastGeneratedDate,
        active: Boolean(input.active),
        notes: sanitizePlainText(input.notes || '', 400),
        createdByUid: prev?.createdByUid || actor.uid,
        createdByEmail: prev?.createdByEmail || actor.email,
        createdAt: prev?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await writeAuditLog({
      actor,
      module: 'expenses',
      action: snap.exists() ? 'update_recurring' : 'create_recurring',
      entityType: 'recurringExpenses',
      entityId: safeId,
      summary: `${snap.exists() ? 'Updated' : 'Configured'} recurring expense "${name}" (Rs. ${amountLkr.toLocaleString()} / ${input.frequency}).`,
    });

    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `recurringExpenses/${safeId}`);
  }
}

export async function toggleRecurringExpenseActive(
  config: RecurringExpenseConfig,
  active: boolean,
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can update recurring schedules.');
  }
  const safeId = toSafeId(config.id, 'rec');
  try {
    await updateDoc(doc(db, 'recurringExpenses', safeId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'toggle_recurring',
      entityType: 'recurringExpenses',
      entityId: safeId,
      summary: `${active ? 'Activated' : 'Paused'} recurring expense "${config.name}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `recurringExpenses/${safeId}`);
  }
}

export async function deleteRecurringExpenseConfig(
  id: string,
  actor: ManagementActor
): Promise<void> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can delete recurring schedules.');
  }
  const safeId = toSafeId(id, 'rec');
  try {
    await runTransaction(db, async (tx) => {
      tx.delete(doc(db, 'recurringExpenses', safeId));
    });
    await writeAuditLog({
      actor,
      module: 'expenses',
      action: 'delete_recurring',
      entityType: 'recurringExpenses',
      entityId: safeId,
      summary: `Deleted recurring expense template ${safeId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recurringExpenses/${safeId}`);
  }
}

/**
 * Generates due expense entries for active recurring templates up to `todayIso`.
 * Strictly creates entries as `unpaid` (`amountPaidLkr = 0`) with deterministic IDs
 * so duplicate recurring entries cannot be generated for the same due date and
 * recurring bills are NEVER auto-marked as paid.
 */
export async function generateDueRecurringExpenses(
  configs: RecurringExpenseConfig[],
  actor: ManagementActor,
  todayIso: string = new Date().toISOString().slice(0, 10)
): Promise<{ generatedCount: number; skippedDuplicates: number }> {
  if (!isAuthorizedExpenseActor(actor)) {
    throw new Error('Only authorized staff can generate recurring expenses.');
  }

  let generatedCount = 0;
  let skippedDuplicates = 0;

  const dueConfigs = configs.filter((c) => c.active && c.nextDueDate && c.nextDueDate <= todayIso);

  try {
    for (const cfg of dueConfigs) {
      let cursorDueDate = cfg.nextDueDate;
      // Cap catch-up loops per click at 12 periods to avoid runaway schedules
      let safety = 0;
      while (cursorDueDate && cursorDueDate <= todayIso && safety < 12) {
        safety += 1;
        const dueTag = cursorDueDate.replace(/-/g, '');
        const expId = toSafeId(`exp_rec_${cfg.id.slice(0, 40)}_${dueTag}`, 'exp');
        const recRef = doc(db, 'recurringExpenses', cfg.id);
        const expRef = doc(db, 'expenses', expId);
        const nextDate = computeNextDueDate(cursorDueDate, cfg.frequency);

        const createdThisIteration = await runTransaction(db, async (tx) => {
          const [recSnap, expSnap] = await Promise.all([tx.get(recRef), tx.get(expRef)]);
          if (!recSnap.exists()) return 'stop' as const;
          const liveRec = recSnap.data() as RecurringExpenseConfig;
          if (!liveRec.active || liveRec.nextDueDate !== cursorDueDate) {
            return 'stop' as const;
          }

          if (expSnap.exists()) {
            // Advance nextDueDate so schedule doesn't stay stuck on an already-generated date
            tx.update(recRef, {
              nextDueDate: nextDate,
              lastGeneratedDate: cursorDueDate,
              updatedAt: serverTimestamp(),
            });
            return 'duplicate' as const;
          }

          const amount = Math.max(1, Math.round(liveRec.amountLkr || 0));
          const expNum = `EXP-REC-${dueTag.slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

          tx.set(
            expRef,
            stripUndefined({
              id: expId,
              expenseNumber: expNum,
              title: sanitizeSingleLine(liveRec.name, 160),
              category: makeSlug(liveRec.categoryName || liveRec.categoryId),
              categoryId: liveRec.categoryId,
              categoryName: liveRec.categoryName,
              description: sanitizePlainText(
                liveRec.description || `Scheduled ${liveRec.frequency} recurring expense (${cursorDueDate})`,
                800
              ),
              baseAmountLkr: amount,
              additionalChargesLkr: 0,
              taxLkr: 0,
              discountLkr: 0,
              finalAmountLkr: amount,
              amountLkr: amount,
              vendor: sanitizeSingleLine(liveRec.vendor || 'Recurring Payee', 120),
              referenceNumber: `REC-${dueTag}`,
              expenseDate: cursorDueDate,
              paymentMethod: 'bank_transfer',
              paymentStatus: 'unpaid',
              amountPaidLkr: 0,
              outstandingBalanceLkr: amount,
              paymentDate: '',
              paymentReference: '',
              paymentNotes: 'Generated from recurring schedule — awaiting Owner payment confirmation.',
              attachmentCount: 0,
              recurringConfigId: cfg.id,
              recurringDueDate: cursorDueDate,
              costScope: inferExpenseCostScope(liveRec.categoryId, liveRec.categoryId, liveRec.costScope),
              notes: sanitizePlainText(liveRec.notes || '', 400),
              recordedByUid: actor.uid,
              recordedByEmail: actor.email,
              updatedByEmail: actor.email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );

          tx.update(recRef, {
            nextDueDate: nextDate,
            lastGeneratedDate: cursorDueDate,
            updatedAt: serverTimestamp(),
          });

          return 'created' as const;
        });

        if (createdThisIteration === 'stop') break;
        if (createdThisIteration === 'duplicate') {
          skippedDuplicates += 1;
        } else {
          generatedCount += 1;
        }
        cursorDueDate = nextDate;
      }
    }

    if (generatedCount > 0) {
      await writeAuditLog({
        actor,
        module: 'expenses',
        action: 'generate_recurring',
        entityType: 'recurringExpenses',
        entityId: 'batch',
        summary: `Generated ${generatedCount} unpaid recurring expense entry/entries due up to ${todayIso}.`,
      });
      await createSystemNotification({
        title: `${generatedCount} Recurring Expense(s) Due`,
        message: `${generatedCount} scheduled company expense(s) were logged as Unpaid. Review and confirm payment when settled.`,
        category: 'payment',
        severity: 'warning',
        targetRole: 'all',
        linkHref: '/expenses',
      });
    }

    return { generatedCount, skippedDuplicates };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'recurringExpenses');
  }
}
