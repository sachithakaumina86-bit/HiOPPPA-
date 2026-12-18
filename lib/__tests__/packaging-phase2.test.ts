import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { POST as assignmentsPostRoute } from '@/app/api/packaging/assignments/route';
import { POST as profilesPostRoute } from '@/app/api/packaging/profiles/route';
import { POST as rulesPostRoute } from '@/app/api/packaging/rules/route';
import {
  decodeFirestoreFields,
  FirestoreCommitWrite,
  FirestoreRestError,
} from '@/lib/firestore-rest';
import {
  executeAssignProductsToProfile,
  executeCreatePackagingProfile,
  executeDeletePackagingProfile,
  executeDeleteProductPackagingRule,
  executeRemoveProductPackagingAssignment,
  executeSaveProductPackagingAssignment,
  executeSaveProductPackagingRule,
  executeTogglePackagingProfileStatus,
  executeToggleProductRuleStatus,
  executeUpdatePackagingProfile,
} from '@/lib/packaging-phase2-server';
import {
  computePackagingRequirementPreview,
  resolveProductPackagingConfig,
  validatePackagingProfileInput,
  validatePackagingRuleItems,
  validateProductPackagingRuleInput,
} from '@/lib/packaging-phase2-validation';
import { PackagingRestStore, VerifiedPackagingActor } from '@/lib/packaging-server';
import { createDefaultDirectorPermissions, hasModulePermission } from '@/lib/rbac';
import {
  DirectorProfile,
  PackagingMaterialRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';

function makeOwner(): VerifiedPackagingActor {
  return {
    uid: 'owner-uid-1',
    email: 'hioppa.lk@gmail.com',
    role: 'owner',
    idToken: 'owner-token',
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canExport: true,
  };
}

function makeDirector(overrides: Partial<VerifiedPackagingActor> = {}): VerifiedPackagingActor {
  return {
    uid: 'dir-uid-1',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'dir-token',
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canExport: false,
    ...overrides,
  };
}

interface StoredDoc {
  data: Record<string, unknown>;
  updateTime: string;
}

class InMemoryPhase2Store implements PackagingRestStore {
  docs = new Map<string, StoredDoc>();
  private txSeq = 0;
  private versionSeq = 0;

  seed(path: string, data: Record<string, unknown>) {
    this.versionSeq += 1;
    this.docs.set(path, {
      data: { ...data },
      updateTime: `2026-12-18T00:00:${String(this.versionSeq).padStart(2, '0')}.000Z`,
    });
  }

  getData(path: string): Record<string, unknown> | undefined {
    return this.docs.get(path)?.data;
  }

  listCollection(collectionId: string): Record<string, unknown>[] {
    const prefix = `${collectionId}/`;
    const out: Record<string, unknown>[] = [];
    for (const [path, entry] of this.docs.entries()) {
      if (path.startsWith(prefix)) out.push(entry.data);
    }
    return out;
  }

  beginTransaction = async (): Promise<string> => {
    this.txSeq += 1;
    return `tx_${this.txSeq}`;
  };

  rollbackTransaction = async (): Promise<void> => {};

  getDoc = async (_token: string, relativePath: string) => {
    const entry = this.docs.get(relativePath);
    if (!entry) return { exists: false, data: null };
    return { exists: true, data: { ...entry.data }, updateTime: entry.updateTime };
  };

  runQuery = async (_token: string, q: Record<string, unknown>) => {
    const fromArr = q.from as Array<{ collectionId: string }> | undefined;
    const collectionId = fromArr?.[0]?.collectionId || '';
    const prefix = `${collectionId}/`;
    const whereClause = q.where as
      | {
          fieldFilter?: {
            field?: { fieldPath?: string };
            value?: { stringValue?: string };
          };
        }
      | undefined;
    const filterField = whereClause?.fieldFilter?.field?.fieldPath;
    const filterValue = whereClause?.fieldFilter?.value?.stringValue;
    const limit = typeof q.limit === 'number' ? q.limit : 500;

    const results: Array<{ id: string; data: Record<string, unknown>; updateTime?: string }> = [];
    for (const [path, entry] of this.docs.entries()) {
      if (!path.startsWith(prefix)) continue;
      if (filterField && filterValue !== undefined && entry.data[filterField] !== filterValue) {
        continue;
      }
      results.push({
        id: path.slice(prefix.length),
        data: { ...entry.data },
        updateTime: entry.updateTime,
      });
      if (results.length >= limit) break;
    }
    return results;
  };

  commitTransaction = async (_token: string, writes: FirestoreCommitWrite[]) => {
    const nowIso = new Date().toISOString();
    const staged = new Map<string, StoredDoc>();
    const deletes: string[] = [];

    for (const w of writes) {
      if (w.update) {
        const marker = '/documents/';
        const rel = w.update.name.slice(w.update.name.indexOf(marker) + marker.length);
        const cur = this.docs.get(rel);
        if (w.currentDocument?.exists === false && cur) {
          throw new FirestoreRestError(`Exists: ${rel}`, 409, 'ALREADY_EXISTS');
        }
        if (w.currentDocument?.updateTime && (!cur || cur.updateTime !== w.currentDocument.updateTime)) {
          throw new FirestoreRestError(`Precondition failed: ${rel}`, 409, 'FAILED_PRECONDITION');
        }
        const decoded = decodeFirestoreFields(w.update.fields);
        for (const t of w.updateTransforms || []) {
          if (t.setToServerValue === 'REQUEST_TIME') decoded[t.fieldPath] = nowIso;
        }
        this.versionSeq += 1;
        staged.set(rel, {
          data: decoded,
          updateTime: `2026-12-18T00:00:${String(this.versionSeq).padStart(2, '0')}.000Z`,
        });
      } else if (w.delete) {
        const marker = '/documents/';
        const rel = w.delete.slice(w.delete.indexOf(marker) + marker.length);
        deletes.push(rel);
      }
    }

    for (const [k, v] of staged.entries()) this.docs.set(k, v);
    for (const k of deletes) this.docs.delete(k);
    return { commitTime: nowIso };
  };
}

function makeMaterial(overrides: Partial<PackagingMaterialRecord> = {}): PackagingMaterialRecord {
  return {
    id: 'pmat_box_sm',
    sku: 'BOX-SM',
    normalizedSku: 'BOX-SM',
    name: 'Small Gift Box',
    categoryId: 'pcat_boxes_cartons',
    categoryName: 'Boxes / Cartons',
    unit: 'pieces',
    openingStock: 100,
    currentStock: 100,
    minimumStock: 20,
    reorderLevel: 40,
    unitCostLkr: 50,
    totalInventoryValueLkr: 5000,
    valuationMethod: 'weighted_average',
    storageLocation: 'Rack A1',
    status: 'active',
    createdByUid: 'owner-uid-1',
    createdByEmail: 'hioppa.lk@gmail.com',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ...overrides,
  };
}

function seedBaselineStore(): InMemoryPhase2Store {
  const store = new InMemoryPhase2Store();
  store.seed('products/prod_serum', {
    id: 'prod_serum',
    sku: 'SKN-SRM-01',
    name: 'Test Serum 50ml',
    status: 'published',
  });
  store.seed('products/prod_cream', {
    id: 'prod_cream',
    sku: 'SKN-CRM-02',
    name: 'Test Cream 50ml',
    status: 'published',
  });
  store.seed('websiteSettings/main', { catalogInitialized: true });

  store.seed(
    'packagingMaterials/pmat_box_sm',
    makeMaterial({ id: 'pmat_box_sm', sku: 'BOX-SM', currentStock: 25 }) as unknown as Record<
      string,
      unknown
    >
  );
  store.seed(
    'packagingMaterials/pmat_wrap_m',
    makeMaterial({
      id: 'pmat_wrap_m',
      sku: 'WRP-M',
      normalizedSku: 'WRP-M',
      name: 'Bubble Wrap Roll Meter',
      unit: 'metres',
      currentStock: 12.5,
      totalInventoryValueLkr: 1250,
    }) as unknown as Record<string, unknown>
  );
  store.seed(
    'packagingMaterials/pmat_inactive',
    makeMaterial({
      id: 'pmat_inactive',
      sku: 'LBL-OLD',
      normalizedSku: 'LBL-OLD',
      name: 'Legacy Sticker',
      unit: 'pieces',
      status: 'inactive',
      currentStock: 50,
    }) as unknown as Record<string, unknown>
  );
  return store;
}

describe('HI OPPA Packaging Phase 02 – Validation & Precision', () => {
  const mats = new Map<string, PackagingMaterialRecord>([
    ['pmat_box_sm', makeMaterial({ id: 'pmat_box_sm', unit: 'pieces', currentStock: 20 })],
    ['pmat_wrap_m', makeMaterial({ id: 'pmat_wrap_m', sku: 'WRP-M', unit: 'metres', currentStock: 10 })],
    ['pmat_inactive', makeMaterial({ id: 'pmat_inactive', sku: 'OLD', status: 'inactive' })],
  ]);

  it('enforces whole numbers for pieces and allows up to 3 decimals for metres', () => {
    const badDecimal = validatePackagingRuleItems(
      [{ materialId: 'pmat_box_sm', quantityPerUnit: 1.5 }],
      mats,
      { requireActiveMaterials: true, contextLabel: 'rule' }
    );
    assert.equal(badDecimal.ok, false);
    assert.match(badDecimal.error, /whole number/i);

    const goodMixed = validatePackagingRuleItems(
      [
        { materialId: 'pmat_box_sm', quantityPerUnit: 1 },
        { materialId: 'pmat_wrap_m', quantityPerUnit: 0.755 },
      ],
      mats,
      { requireActiveMaterials: true, contextLabel: 'rule' }
    );
    assert.equal(goodMixed.ok, true);
    if (goodMixed.ok) {
      assert.equal(goodMixed.value[1].quantityPerUnit, 0.755);
    }
  });

  it('blocks duplicate materials and inactive materials in active profiles/rules', () => {
    const dup = validateProductPackagingRuleInput(
      {
        productId: 'prod_serum',
        active: true,
        items: [
          { materialId: 'pmat_box_sm', quantityPerUnit: 1 },
          { materialId: 'pmat_box_sm', quantityPerUnit: 2 },
        ],
      },
      mats
    );
    assert.equal(dup.ok, false);
    assert.match(dup.error, /Duplicate packaging material/i);

    const inactiveActive = validatePackagingProfileInput(
      {
        code: 'PROF-A',
        name: 'Profile A',
        active: true,
        items: [{ materialId: 'pmat_inactive', quantityPerUnit: 1 }],
      },
      mats
    );
    assert.equal(inactiveActive.ok, false);
    assert.match(inactiveActive.error, /inactive/i);

    const inactiveDraft = validatePackagingProfileInput(
      {
        code: 'PROF-DRAFT',
        name: 'Draft Profile',
        active: false,
        items: [{ materialId: 'pmat_inactive', quantityPerUnit: 1 }],
      },
      mats
    );
    assert.equal(inactiveDraft.ok, true);
  });
});

describe('HI OPPA Packaging Phase 02 – Profiles, Rules & Assignments Server Transactions', () => {
  it('supports profile CRUD, duplicate code/name 409, snapshot sync on edit, and safe delete protection', async () => {
    const store = seedBaselineStore();
    const owner = makeOwner();

    const created = await executeCreatePackagingProfile(
      owner,
      {
        code: 'std-skin',
        name: 'Standard Skincare Packaging',
        description: 'Glass bottle protection',
        active: true,
        items: [
          { materialId: 'pmat_box_sm', quantityPerUnit: 1 },
          { materialId: 'pmat_wrap_m', quantityPerUnit: 0.75 },
        ],
      },
      store
    );
    assert.equal(created.ok, true);
    assert.equal(created.status, 201);
    if (!created.ok) return;
    const profileId = created.data.profile.id;
    assert.equal(created.data.profile.code, 'STD-SKIN');

    const dupCode = await executeCreatePackagingProfile(
      owner,
      {
        code: 'STD-SKIN',
        name: 'Different Name',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );
    assert.equal(dupCode.ok, false);
    assert.equal(dupCode.status, 409);

    const dupName = await executeCreatePackagingProfile(
      owner,
      {
        code: 'STD-OTHER',
        name: 'standard skincare packaging',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );
    assert.equal(dupName.ok, false);
    assert.equal(dupName.status, 409);

    const assigned = await executeAssignProductsToProfile(
      owner,
      profileId,
      ['prod_serum', 'prod_cream'],
      store
    );
    assert.equal(assigned.ok, true);
    if (assigned.ok) assert.equal(assigned.data.assignedCount, 2);

    const blockedDelete = await executeDeletePackagingProfile(owner, profileId, store);
    assert.equal(blockedDelete.ok, false);
    assert.equal(blockedDelete.status, 409);

    const updated = await executeUpdatePackagingProfile(
      owner,
      profileId,
      {
        code: 'STD-SKIN-V2',
        name: 'Standard Skincare V2',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 2 }],
      },
      store
    );
    assert.equal(updated.ok, true);
    assert.equal(
      store.getData('productPackagingAssignments/prod_serum')?.profileCodeSnapshot,
      'STD-SKIN-V2'
    );

    await executeRemoveProductPackagingAssignment(owner, 'prod_serum', store);
    await executeRemoveProductPackagingAssignment(owner, 'prod_cream', store);

    const deleted = await executeDeletePackagingProfile(owner, profileId, store);
    assert.equal(deleted.ok, true);
    assert.equal(store.getData(`packagingProfiles/${profileId}`), undefined);
  });

  it('enforces product rule CRUD, status toggle, safe delete, and never touches packaging stock or movements', async () => {
    const store = seedBaselineStore();
    const owner = makeOwner();

    const saved = await executeSaveProductPackagingRule(
      owner,
      {
        productId: 'prod_serum',
        active: true,
        notes: 'Double bubble wrap',
        items: [
          { materialId: 'pmat_box_sm', quantityPerUnit: 1 },
          { materialId: 'pmat_wrap_m', quantityPerUnit: 0.5 },
        ],
      },
      store
    );
    assert.equal(saved.ok, true);
    assert.equal(saved.status, 201);
    assert.equal(
      store.getData('productPackagingAssignments/prod_serum')?.assignmentMode,
      'individual_rule'
    );

    const deactivated = await executeToggleProductRuleStatus(owner, 'prod_serum', false, store);
    assert.equal(deactivated.ok, true);
    assert.equal(store.getData('productPackagingRules/prod_serum')?.active, false);

    // Assigning inactive rule is rejected
    const assignInactive = await executeSaveProductPackagingAssignment(
      owner,
      { productId: 'prod_serum', assignmentMode: 'individual_rule' },
      store
    );
    assert.equal(assignInactive.ok, false);
    assert.equal(assignInactive.status, 400);

    // Re-activate rule
    const reactivated = await executeToggleProductRuleStatus(owner, 'prod_serum', true, store);
    assert.equal(reactivated.ok, true);

    // Safe delete removes individual rule + matching individual_rule assignment
    const del = await executeDeleteProductPackagingRule(owner, 'prod_serum', store);
    assert.equal(del.ok, true);
    assert.equal(store.getData('productPackagingRules/prod_serum'), undefined);
    assert.equal(store.getData('productPackagingAssignments/prod_serum'), undefined);

    // Verify ZERO stock changes and ZERO packaging movements created
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 25);
    assert.equal(store.getData('packagingMaterials/pmat_wrap_m')?.currentStock, 12.5);
    assert.equal(store.listCollection('packagingMovements').length, 0);
  });

  it('enforces single-source precedence without double counting and blocks create-only overwrites', async () => {
    const store = seedBaselineStore();
    const owner = makeOwner();

    const profRes = await executeCreatePackagingProfile(
      owner,
      {
        code: 'GIFT-SET',
        name: 'Gift Set Profile',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 2 }],
      },
      store
    );
    assert.equal(profRes.ok, true);
    if (!profRes.ok) return;
    const profileId = profRes.data.profile.id;

    // Create individual rule first
    await executeSaveProductPackagingRule(
      owner,
      {
        productId: 'prod_serum',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );

    // Create-only Director cannot overwrite existing assignment
    const createOnly = makeDirector({ canCreate: true, canEdit: false });
    const blockedOverwrite = await executeSaveProductPackagingAssignment(
      createOnly,
      { productId: 'prod_serum', assignmentMode: 'profile', profileId },
      store
    );
    assert.equal(blockedOverwrite.ok, false);
    assert.equal(blockedOverwrite.status, 403);

    // Owner switches assignment to profile (individual rule remains saved but overridden)
    const switched = await executeSaveProductPackagingAssignment(
      owner,
      { productId: 'prod_serum', assignmentMode: 'profile', profileId },
      store
    );
    assert.equal(switched.ok, true);

    const materialsMap = new Map(
      store.listCollection('packagingMaterials').map((d) => [String(d.id), d as unknown as PackagingMaterialRecord])
    );
    const rulesMap = new Map(
      store.listCollection('productPackagingRules').map((d) => [String(d.productId), d as unknown as ProductPackagingRuleRecord])
    );
    const profilesMap = new Map(
      store.listCollection('packagingProfiles').map((d) => [String(d.id), d as unknown as PackagingProfileRecord])
    );
    const assignmentsMap = new Map(
      store.listCollection('productPackagingAssignments').map((d) => [String(d.productId), d as unknown as ProductPackagingAssignmentRecord])
    );

    const resolved = resolveProductPackagingConfig({
      productId: 'prod_serum',
      assignmentsMap,
      rulesMap,
      profilesMap,
      materialsMap,
    });
    assert.equal(resolved.sourceType, 'assigned_profile');
    assert.equal(resolved.hasConflictWarning, true);
    assert.equal(resolved.effectiveItems.length, 1);
    assert.equal(resolved.effectiveItems[0].quantityPerUnit, 2); // NOT 2 + 1 = 3!

    // Deleting the overridden individual rule must leave the profile assignment intact
    await executeDeleteProductPackagingRule(owner, 'prod_serum', store);
    assert.equal(
      store.getData('productPackagingAssignments/prod_serum')?.assignmentMode,
      'profile'
    );
  });

  it('computes read-only requirement preview with shortages, decimals, and missing/inactive material flags', async () => {
    const store = seedBaselineStore();
    const owner = makeOwner();

    await executeSaveProductPackagingRule(
      owner,
      {
        productId: 'prod_cream',
        active: true,
        items: [
          { materialId: 'pmat_box_sm', quantityPerUnit: 2 },
          { materialId: 'pmat_wrap_m', quantityPerUnit: 0.75 },
        ],
      },
      store
    );

    const materialsMap = new Map(
      store.listCollection('packagingMaterials').map((d) => [String(d.id), d as unknown as PackagingMaterialRecord])
    );
    const rulesMap = new Map(
      store.listCollection('productPackagingRules').map((d) => [String(d.productId), d as unknown as ProductPackagingRuleRecord])
    );
    const profilesMap = new Map<string, PackagingProfileRecord>();
    const assignmentsMap = new Map(
      store.listCollection('productPackagingAssignments').map((d) => [String(d.productId), d as unknown as ProductPackagingAssignmentRecord])
    );

    // Qty 10 -> Box requires 20 (stock 25 => rem 5), Wrap requires 7.5 (stock 12.5 => rem 5)
    const ready = computePackagingRequirementPreview({
      product: { id: 'prod_cream', sku: 'SKN-CRM-02', name: 'Test Cream 50ml' },
      productQuantity: 10,
      materialsMap,
      rulesMap,
      profilesMap,
      assignmentsMap,
    });
    assert.equal(ready.overallStatus, 'ready');
    assert.equal(ready.lines[0].totalRequiredQty, 20);
    assert.equal(ready.lines[0].estimatedRemainingStock, 5);
    assert.equal(ready.lines[1].totalRequiredQty, 7.5);
    assert.equal(ready.lines[1].estimatedRemainingStock, 5);

    // Qty 20 -> Box requires 40 (stock 25 => short 15), Wrap requires 15 (stock 12.5 => short 2.5)
    const short = computePackagingRequirementPreview({
      product: { id: 'prod_cream', sku: 'SKN-CRM-02', name: 'Test Cream 50ml' },
      productQuantity: 20,
      materialsMap,
      rulesMap,
      profilesMap,
      assignmentsMap,
    });
    assert.equal(short.overallStatus, 'shortage');
    assert.equal(short.hasShortage, true);
    assert.equal(short.lines[0].shortageQty, 15);
    assert.equal(short.lines[1].shortageQty, 2.5);

    // Verify preview mutated ZERO stock and wrote ZERO movements
    assert.equal(store.getData('packagingMaterials/pmat_box_sm')?.currentStock, 25);
    assert.equal(store.getData('packagingMaterials/pmat_wrap_m')?.currentStock, 12.5);
    assert.equal(store.listCollection('packagingMovements').length, 0);

    // Deactivating a referenced material flags preview as invalid_materials
    const matMapInactive = new Map(materialsMap);
    matMapInactive.set('pmat_box_sm', {
      ...materialsMap.get('pmat_box_sm')!,
      status: 'inactive',
    });
    const flagged = computePackagingRequirementPreview({
      product: { id: 'prod_cream', sku: 'SKN-CRM-02', name: 'Test Cream 50ml' },
      productQuantity: 1,
      materialsMap: matMapInactive,
      rulesMap,
      profilesMap,
      assignmentsMap,
    });
    assert.equal(flagged.overallStatus, 'invalid_materials');
    assert.equal(flagged.hasInactiveOrMissingMaterial, true);
  });

  it('enforces RBAC permissions and rejects unauthenticated API calls with 401', async () => {
    const store = seedBaselineStore();
    const viewOnly = makeDirector({ canView: true, canCreate: false, canEdit: false, canDelete: false });

    const cProf = await executeCreatePackagingProfile(
      viewOnly,
      {
        code: 'NO-PERM',
        name: 'Unauthorized Profile',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );
    assert.equal(cProf.ok, false);
    assert.equal(cProf.status, 403);

    const tProf = await executeTogglePackagingProfileStatus(viewOnly, 'pprof_1', false, store);
    assert.equal(tProf.ok, false);
    assert.equal(tProf.status, 403);

    const dRule = await executeDeleteProductPackagingRule(viewOnly, 'prod_serum', store);
    assert.equal(dRule.ok, false);
    assert.equal(dRule.status, 403);

    const defaults = createDefaultDirectorPermissions();
    const defaultDirector: DirectorProfile = {
      uid: 'dir_default',
      email: 'default.director@hioppa.test',
      displayName: 'Default Director',
      role: 'director',
      active: true,
      permissions: defaults,
      createdByUid: 'owner_1',
      createdByEmail: 'owner@hioppa.test',
    };
    assert.equal(hasModulePermission('director', defaultDirector, 'packagingMaterials', 'view'), false);
    assert.equal(hasModulePermission('director', defaultDirector, 'packagingMaterials', 'create'), false);
    assert.equal(hasModulePermission('director', defaultDirector, 'packagingMaterials', 'edit'), false);
    assert.equal(hasModulePermission('director', defaultDirector, 'packagingMaterials', 'delete'), false);
    assert.equal(hasModulePermission('owner', null, 'packagingMaterials', 'delete'), true);

    // Unauthenticated API route checks
    const reqProf = new NextRequest('http://localhost:3000/api/packaging/profiles', {
      method: 'POST',
      body: JSON.stringify({ action: 'create', input: {} }),
    });
    assert.equal((await profilesPostRoute(reqProf)).status, 401);

    const reqRule = new NextRequest('http://localhost:3000/api/packaging/rules', {
      method: 'POST',
      body: JSON.stringify({ action: 'save', input: {} }),
    });
    assert.equal((await rulesPostRoute(reqRule)).status, 401);

    const reqAsg = new NextRequest('http://localhost:3000/api/packaging/assignments', {
      method: 'POST',
      body: JSON.stringify({ action: 'remove', productId: 'prod_serum' }),
    });
    assert.equal((await assignmentsPostRoute(reqAsg)).status, 401);
  });

  it('rejects edit-only Directors from creating new assignments before starting a Firestore transaction', async () => {
    const store = seedBaselineStore();
    const owner = makeOwner();
    const editOnly = makeDirector({ canView: true, canCreate: false, canEdit: true, canDelete: false });
    const createOnly = makeDirector({ canView: true, canCreate: true, canEdit: false, canDelete: false });

    const profRes = await executeCreatePackagingProfile(
      owner,
      {
        code: 'REG-PROF',
        name: 'Regression Profile',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );
    assert.equal(profRes.ok, true);
    if (!profRes.ok) return;
    const profileId = profRes.data.profile.id;

    // Seed an existing rule for prod_serum and remove its assignment to simulate an unassigned existing rule.
    const ruleRes = await executeSaveProductPackagingRule(
      owner,
      {
        productId: 'prod_serum',
        active: true,
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 1 }],
      },
      store
    );
    assert.equal(ruleRes.ok, true);
    const rmAsg = await executeRemoveProductPackagingAssignment(owner, 'prod_serum', store);
    assert.equal(rmAsg.ok, true);

    // Track transaction openings
    let txCalls = 0;
    const origBegin = store.beginTransaction;
    store.beginTransaction = async () => {
      txCalls += 1;
      return origBegin();
    };

    // 1. Bulk profile assign: edit=true, create=false on unassigned product -> 403 before tx
    const bulkEditOnlyBlocked = await executeAssignProductsToProfile(
      editOnly,
      profileId,
      ['prod_cream'],
      store
    );
    assert.equal(bulkEditOnlyBlocked.ok, false);
    assert.equal(bulkEditOnlyBlocked.status, 403);
    assert.equal(txCalls, 0);
    assert.equal(store.getData('productPackagingAssignments/prod_cream'), undefined);

    // 2. Save existing rule without assignment: edit=true, create=false -> 403 before tx
    const ruleAutoAssignBlocked = await executeSaveProductPackagingRule(
      editOnly,
      {
        productId: 'prod_serum',
        active: true,
        notes: 'Attempted auto-assign without create',
        items: [{ materialId: 'pmat_box_sm', quantityPerUnit: 2 }],
      },
      store
    );
    assert.equal(ruleAutoAssignBlocked.ok, false);
    assert.equal(ruleAutoAssignBlocked.status, 403);
    assert.equal(txCalls, 0);
    assert.equal(store.getData('productPackagingAssignments/prod_serum'), undefined);

    // 3. Owner creates assignment via bulk profile assign (still fully functional)
    const ownerAssign = await executeAssignProductsToProfile(
      owner,
      profileId,
      ['prod_cream'],
      store
    );
    assert.equal(ownerAssign.ok, true);
    const txAfterOwner = txCalls;

    // 4. Create-only Director cannot overwrite existing assignment (blocked before tx)
    const bulkCreateOnlyBlocked = await executeAssignProductsToProfile(
      createOnly,
      profileId,
      ['prod_cream'],
      store
    );
    assert.equal(bulkCreateOnlyBlocked.ok, false);
    assert.equal(bulkCreateOnlyBlocked.status, 403);
    assert.equal(txCalls, txAfterOwner);

    // 5. Edit-only Director CAN reassign an already-assigned product
    const editOnlyReassign = await executeAssignProductsToProfile(
      editOnly,
      profileId,
      ['prod_cream'],
      store
    );
    assert.equal(editOnlyReassign.ok, true);
    assert.equal(store.getData('productPackagingAssignments/prod_cream')?.profileId, profileId);
  });
});
