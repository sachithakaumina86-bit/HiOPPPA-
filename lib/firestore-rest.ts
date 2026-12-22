import firebaseConfig from '../firebase-applet-config.json';

export const SERVER_TIMESTAMP_SENTINEL = { __serverTimestamp: true } as const;

export interface RawTimestampSentinel {
  __rawTimestamp: string;
}

export function rawTimestamp(isoString: string): RawTimestampSentinel {
  return { __rawTimestamp: isoString };
}

export interface FirestoreRestValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

export interface FirestoreCommitWrite {
  update?: {
    name: string;
    fields: Record<string, FirestoreRestValue>;
  };
  delete?: string;
  currentDocument?: {
    exists?: boolean;
    updateTime?: string;
  };
  updateTransforms?: Array<{
    fieldPath: string;
    setToServerValue: 'REQUEST_TIME';
  }>;
}

export class FirestoreRestError extends Error {
  status: number;
  firestoreStatus?: string;

  constructor(message: string, status: number, firestoreStatus?: string) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.firestoreStatus = firestoreStatus;
  }
}

export function getDatabaseResourcePrefix(): string {
  return `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}`;
}

export function getDocumentResourceName(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${getDatabaseResourcePrefix()}/documents/${clean}`;
}

function getFirestoreRestBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/${getDatabaseResourcePrefix()}`;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val) && !(val instanceof Date);
}

function isServerTimestampSentinel(val: unknown): boolean {
  return (
    typeof val === 'object' &&
    val !== null &&
    '__serverTimestamp' in val &&
    (val as { __serverTimestamp?: unknown }).__serverTimestamp === true
  );
}

function isRawTimestampSentinel(val: unknown): val is RawTimestampSentinel {
  return (
    typeof val === 'object' &&
    val !== null &&
    '__rawTimestamp' in val &&
    typeof (val as { __rawTimestamp?: unknown }).__rawTimestamp === 'string'
  );
}

export function encodeFirestoreValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { doubleValue: 0 };
    }
    if (Number.isInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (isRawTimestampSentinel(value)) {
    return { timestampValue: value.__rawTimestamp };
  }
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value
          .filter((item) => item !== undefined)
          .map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (isPlainObject(value)) {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || isServerTimestampSentinel(v)) continue;
      fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function encodeFirestorePayloadWithTransforms(
  record: Record<string, unknown>
): {
  fields: Record<string, FirestoreRestValue>;
  updateTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }>;
} {
  const fields: Record<string, FirestoreRestValue> = {};
  const updateTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [];

  for (const [key, val] of Object.entries(record)) {
    if (val === undefined) continue;
    if (isServerTimestampSentinel(val)) {
      updateTransforms.push({
        fieldPath: key,
        setToServerValue: 'REQUEST_TIME',
      });
      continue;
    }
    if (isRawTimestampSentinel(val)) {
      fields[key] = { timestampValue: val.__rawTimestamp };
      continue;
    }
    fields[key] = encodeFirestoreValue(val);
  }

  return { fields, updateTransforms };
}

export function decodeFirestoreValue(val?: FirestoreRestValue): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((entry) => decodeFirestoreValue(entry));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

export function decodeFirestoreFields(
  fields?: Record<string, FirestoreRestValue>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [key, val] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(val);
  }
  return out;
}

async function parseErrorResponse(res: Response): Promise<FirestoreRestError> {
  try {
    const raw = (await res.json()) as unknown;
    const body = (Array.isArray(raw) ? raw[0] : raw) as
      | { error?: { message?: string; status?: string; code?: number } }
      | undefined;
    const msg = body?.error?.message || `Firestore REST request failed (${res.status}).`;
    const fsStatus = body?.error?.status;
    return new FirestoreRestError(msg, res.status, fsStatus);
  } catch {
    return new FirestoreRestError(`Firestore REST request failed (${res.status}).`, res.status);
  }
}

export async function getFirestoreRestDoc(
  idToken: string,
  relativePath: string,
  transactionId?: string
): Promise<{
  exists: boolean;
  data: Record<string, unknown> | null;
  updateTime?: string;
}> {
  const base = `${getFirestoreRestBaseUrl()}/documents/${relativePath.replace(/^\/+/, '')}`;
  const url = transactionId
    ? `${base}?transaction=${encodeURIComponent(transactionId)}`
    : base;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    cache: 'no-store',
  });

  if (res.status === 404) {
    return { exists: false, data: null };
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const doc = (await res.json()) as FirestoreRestDocument;
  return {
    exists: true,
    data: decodeFirestoreFields(doc.fields),
    updateTime: doc.updateTime,
  };
}

export async function beginFirestoreTransaction(idToken: string): Promise<string> {
  const res = await fetch(`${getFirestoreRestBaseUrl()}/documents:beginTransaction`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      options: {
        readWrite: {},
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const json = (await res.json()) as { transaction?: string };
  if (!json.transaction) {
    throw new FirestoreRestError('Failed to start Firestore read-write transaction.', 500);
  }
  return json.transaction;
}

export async function rollbackFirestoreTransaction(
  idToken: string,
  transactionId: string
): Promise<void> {
  try {
    await fetch(`${getFirestoreRestBaseUrl()}/documents:rollback`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ transaction: transactionId }),
      cache: 'no-store',
    });
  } catch {
    // Best-effort rollback cleanup
  }
}

export async function commitFirestoreTransaction(
  idToken: string,
  writes: FirestoreCommitWrite[],
  transactionId?: string
): Promise<{ commitTime?: string }> {
  const payload: Record<string, unknown> = { writes };
  if (transactionId) {
    payload.transaction = transactionId;
  }

  const res = await fetch(`${getFirestoreRestBaseUrl()}/documents:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as { commitTime?: string };
}

export async function runFirestoreRestQuery(
  idToken: string,
  structuredQuery: Record<string, unknown>
): Promise<Array<{ id: string; data: Record<string, unknown>; createTime?: string; updateTime?: string }>> {
  const res = await fetch(`${getFirestoreRestBaseUrl()}/documents:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreRestDocument }>;
  const results: Array<{
    id: string;
    data: Record<string, unknown>;
    createTime?: string;
    updateTime?: string;
  }> = [];

  for (const row of rows) {
    if (!row.document?.name) continue;
    const segments = row.document.name.split('/');
    const docId = segments[segments.length - 1] || '';
    if (!docId) continue;
    results.push({
      id: docId,
      data: decodeFirestoreFields(row.document.fields),
      createTime: row.document.createTime,
      updateTime: row.document.updateTime,
    });
  }

  return results;
}

export function isRetryableTransactionError(err: unknown): boolean {
  if (!(err instanceof FirestoreRestError)) return false;
  return (
    err.status === 409 ||
    err.status === 412 ||
    err.firestoreStatus === 'ABORTED' ||
    err.firestoreStatus === 'FAILED_PRECONDITION'
  );
}
