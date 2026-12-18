import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { normalizeDoc } from './cms-service';
import { auth, db } from './firebase';
import {
  PackagingProfileInputPayload,
  ProductPackagingRuleInputPayload,
} from './packaging-phase2-validation';
import {
  CategoryInputPayload,
  MaterialInputPayload,
  StockAdjustmentInputPayload,
  StockReceivingInputPayload,
} from './packaging-validation';
import { toSafeUserMessage } from './security';
import { ReversalRecoveryInputItem } from './packaging-phase3-validation';
import {
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingMaterialStatus,
  PackagingMovementRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentMode,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from './types';

export function subscribePackagingCategories(
  callback: (items: PackagingCategoryRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingCategories'),
    orderBy('displayOrder', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<PackagingCategoryRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging categories.'));
    }
  );
}

export function subscribePackagingMaterials(
  callback: (items: PackagingMaterialRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingMaterials'),
    orderBy('updatedAt', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<PackagingMaterialRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging materials.'));
    }
  );
}

export function subscribePackagingMovements(
  callback: (items: PackagingMovementRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingMovements'),
    orderBy('createdAt', 'desc'),
    limit(600)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<PackagingMovementRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging stock movements.'));
    }
  );
}

export function subscribePackagingProfiles(
  callback: (items: PackagingProfileRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingProfiles'),
    orderBy('updatedAt', 'desc'),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const normalized = normalizeDoc<PackagingProfileRecord>(d.data(), d.id);
          return {
            ...normalized,
            items: Array.isArray(normalized.items) ? normalized.items : [],
          };
        })
      );
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging profiles.'));
    }
  );
}

export function subscribeProductPackagingRules(
  callback: (items: ProductPackagingRuleRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'productPackagingRules'),
    orderBy('updatedAt', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const normalized = normalizeDoc<ProductPackagingRuleRecord>(d.data(), d.id);
          return {
            ...normalized,
            items: Array.isArray(normalized.items) ? normalized.items : [],
          };
        })
      );
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load product packaging rules.'));
    }
  );
}

export function subscribeProductPackagingAssignments(
  callback: (items: ProductPackagingAssignmentRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'productPackagingAssignments'),
    orderBy('updatedAt', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => normalizeDoc<ProductPackagingAssignmentRecord>(d.data(), d.id)));
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load product packaging assignments.'));
    }
  );
}

async function getCallerBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return user.getIdToken();
}

async function postPackagingApi<T>(url: string, payload: unknown): Promise<T> {
  const token = await getCallerBearerToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status}).`);
  }
  return json;
}

export function generatePackagingIdempotencyKey(prefix = 'pkg'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`.slice(0, 96);
}

export async function seedDefaultPackagingCategoriesApi(): Promise<{ seededCount: number }> {
  return postPackagingApi<{ seededCount: number }>('/api/packaging/categories', {
    action: 'seed_defaults',
  });
}

export async function createPackagingCategoryApi(
  input: CategoryInputPayload
): Promise<{ category: PackagingCategoryRecord }> {
  return postPackagingApi<{ category: PackagingCategoryRecord }>('/api/packaging/categories', {
    action: 'create',
    input,
  });
}

export async function updatePackagingCategoryApi(
  categoryId: string,
  input: CategoryInputPayload
): Promise<{ category: PackagingCategoryRecord }> {
  return postPackagingApi<{ category: PackagingCategoryRecord }>('/api/packaging/categories', {
    action: 'update',
    categoryId,
    input,
  });
}

export async function togglePackagingCategoryStatusApi(
  categoryId: string,
  active: boolean
): Promise<{ categoryId: string; active: boolean }> {
  return postPackagingApi<{ categoryId: string; active: boolean }>(
    '/api/packaging/categories',
    {
      action: 'toggle_status',
      categoryId,
      active,
    }
  );
}

export async function createPackagingMaterialApi(input: MaterialInputPayload): Promise<{
  material: PackagingMaterialRecord;
  openingMovement?: PackagingMovementRecord;
}> {
  return postPackagingApi<{
    material: PackagingMaterialRecord;
    openingMovement?: PackagingMovementRecord;
  }>('/api/packaging/materials', {
    action: 'create',
    input,
  });
}

export async function updatePackagingMaterialApi(
  materialId: string,
  input: MaterialInputPayload
): Promise<{ material: PackagingMaterialRecord }> {
  return postPackagingApi<{ material: PackagingMaterialRecord }>('/api/packaging/materials', {
    action: 'update',
    materialId,
    input,
  });
}

export async function togglePackagingMaterialStatusApi(
  materialId: string,
  status: PackagingMaterialStatus
): Promise<{ materialId: string; status: PackagingMaterialStatus }> {
  return postPackagingApi<{ materialId: string; status: PackagingMaterialStatus }>(
    '/api/packaging/materials',
    {
      action: 'toggle_status',
      materialId,
      status,
    }
  );
}

export async function receivePackagingStockApi(input: StockReceivingInputPayload): Promise<{
  material: PackagingMaterialRecord;
  movement: PackagingMovementRecord;
}> {
  return postPackagingApi<{
    material: PackagingMaterialRecord;
    movement: PackagingMovementRecord;
  }>('/api/packaging/movements', {
    action: 'receive',
    input,
  });
}

export async function adjustPackagingStockApi(input: StockAdjustmentInputPayload): Promise<{
  material: PackagingMaterialRecord;
  movement: PackagingMovementRecord;
}> {
  return postPackagingApi<{
    material: PackagingMaterialRecord;
    movement: PackagingMovementRecord;
  }>('/api/packaging/movements', {
    action: 'adjust',
    input,
  });
}

export async function createPackagingProfileApi(
  input: PackagingProfileInputPayload
): Promise<{ profile: PackagingProfileRecord }> {
  return postPackagingApi<{ profile: PackagingProfileRecord }>('/api/packaging/profiles', {
    action: 'create',
    input,
  });
}

export async function updatePackagingProfileApi(
  profileId: string,
  input: PackagingProfileInputPayload
): Promise<{ profile: PackagingProfileRecord }> {
  return postPackagingApi<{ profile: PackagingProfileRecord }>('/api/packaging/profiles', {
    action: 'update',
    profileId,
    input,
  });
}

export async function togglePackagingProfileStatusApi(
  profileId: string,
  active: boolean
): Promise<{ profileId: string; active: boolean }> {
  return postPackagingApi<{ profileId: string; active: boolean }>('/api/packaging/profiles', {
    action: 'toggle_status',
    profileId,
    active,
  });
}

export async function deletePackagingProfileApi(
  profileId: string
): Promise<{ profileId: string }> {
  return postPackagingApi<{ profileId: string }>('/api/packaging/profiles', {
    action: 'delete',
    profileId,
  });
}

export async function assignProductsToProfileApi(
  profileId: string,
  productIds: string[]
): Promise<{
  profileId: string;
  assignedCount: number;
  assignments: ProductPackagingAssignmentRecord[];
}> {
  return postPackagingApi<{
    profileId: string;
    assignedCount: number;
    assignments: ProductPackagingAssignmentRecord[];
  }>('/api/packaging/profiles', {
    action: 'assign_products',
    profileId,
    productIds,
  });
}

export async function saveProductPackagingRuleApi(
  input: ProductPackagingRuleInputPayload
): Promise<{
  rule: ProductPackagingRuleRecord;
  assignment?: ProductPackagingAssignmentRecord;
}> {
  return postPackagingApi<{
    rule: ProductPackagingRuleRecord;
    assignment?: ProductPackagingAssignmentRecord;
  }>('/api/packaging/rules', {
    action: 'save',
    input,
  });
}

export async function toggleProductRuleStatusApi(
  productId: string,
  active: boolean
): Promise<{ productId: string; active: boolean }> {
  return postPackagingApi<{ productId: string; active: boolean }>('/api/packaging/rules', {
    action: 'toggle_status',
    productId,
    active,
  });
}

export async function deleteProductPackagingRuleApi(
  productId: string
): Promise<{ productId: string }> {
  return postPackagingApi<{ productId: string }>('/api/packaging/rules', {
    action: 'delete',
    productId,
  });
}

export async function saveProductPackagingAssignmentApi(params: {
  productId: string;
  assignmentMode: ProductPackagingAssignmentMode;
  profileId?: string;
}): Promise<{ assignment: ProductPackagingAssignmentRecord }> {
  return postPackagingApi<{ assignment: ProductPackagingAssignmentRecord }>(
    '/api/packaging/assignments',
    {
      action: 'assign',
      ...params,
    }
  );
}

export async function removeProductPackagingAssignmentApi(
  productId: string
): Promise<{ productId: string }> {
  return postPackagingApi<{ productId: string }>('/api/packaging/assignments', {
    action: 'remove',
    productId,
  });
}

export function subscribePackagingConsumptions(
  callback: (items: PackagingConsumptionRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingConsumptions'),
    orderBy('createdAt', 'desc'),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const normalized = normalizeDoc<PackagingConsumptionRecord>(d.data(), d.id);
          return {
            ...normalized,
            sourceItems: Array.isArray(normalized.sourceItems) ? normalized.sourceItems : [],
            consumedMaterials: Array.isArray(normalized.consumedMaterials)
              ? normalized.consumedMaterials
              : [],
            movementIds: Array.isArray(normalized.movementIds) ? normalized.movementIds : [],
          };
        })
      );
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging consumption records.'));
    }
  );
}

export function subscribePackagingConsumptionReversals(
  callback: (items: PackagingConsumptionReversalRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'packagingConsumptionReversals'),
    orderBy('createdAt', 'desc'),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const normalized = normalizeDoc<PackagingConsumptionReversalRecord>(d.data(), d.id);
          return {
            ...normalized,
            recoveredMaterials: Array.isArray(normalized.recoveredMaterials)
              ? normalized.recoveredMaterials
              : [],
            movementIds: Array.isArray(normalized.movementIds) ? normalized.movementIds : [],
          };
        })
      );
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load packaging reversal records.'));
    }
  );
}

export async function confirmPackagingConsumptionApi(params: {
  sourceType: PackagingConsumptionSourceType;
  sourceId: string;
  notes?: string;
}): Promise<{
  consumption: PackagingConsumptionRecord;
  alreadyConsumed: boolean;
}> {
  return postPackagingApi<{
    consumption: PackagingConsumptionRecord;
    alreadyConsumed: boolean;
  }>('/api/packaging/consumptions', {
    action: 'consume',
    ...params,
  });
}

export async function reversePackagingConsumptionApi(params: {
  consumptionId: string;
  reason: string;
  recoveredItems: ReversalRecoveryInputItem[];
  notes?: string;
}): Promise<{
  reversal: PackagingConsumptionReversalRecord;
}> {
  return postPackagingApi<{
    reversal: PackagingConsumptionReversalRecord;
  }>('/api/packaging/consumptions', {
    action: 'reverse',
    ...params,
  });
}

function escapeSafeCsvCell(raw: unknown): string {
  const str = String(raw ?? '').replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function downloadPackagingCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const lines = [
    headers.map((h) => escapeSafeCsvCell(h)).join(','),
    ...rows.map((row) => row.map((cell) => escapeSafeCsvCell(cell)).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
