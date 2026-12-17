import {
  formatPackagingQuantity,
  getPackagingUnitMeta,
  roundPackagingQty,
  validateUnitQuantityPrecision,
} from './packaging-validation';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  PackagingRequirementLine,
  PackagingRequirementPreviewResult,
  PackagingRuleItem,
  PackagingUnit,
  Product,
  ProductPackagingAssignmentMode,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  ResolvedProductPackagingConfig,
} from './types';

export const PACKAGING_RULE_MAX_ITEMS = 50;
export const PACKAGING_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface PackagingRuleItemInput {
  materialId: string;
  quantityPerUnit: number | string;
}

export interface PackagingProfileInputPayload {
  code: string;
  name: string;
  description?: string;
  active?: boolean;
  items: PackagingRuleItemInput[];
}

export interface ProductPackagingRuleInputPayload {
  productId: string;
  active?: boolean;
  notes?: string;
  items: PackagingRuleItemInput[];
  setAsActiveMode?: boolean;
}

export function normalizeProfileCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');
}

export function normalizeProfileName(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function validatePackagingRuleItems(
  rawItems: PackagingRuleItemInput[],
  materialsMap: Map<string, PackagingMaterialRecord>,
  options: { requireActiveMaterials: boolean; contextLabel: string }
): { ok: true; value: PackagingRuleItem[] } | { ok: false; error: string } {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      ok: false,
      error: `At least one packaging material is required for ${options.contextLabel}.`,
    };
  }
  if (rawItems.length > PACKAGING_RULE_MAX_ITEMS) {
    return {
      ok: false,
      error: `A ${options.contextLabel} cannot exceed ${PACKAGING_RULE_MAX_ITEMS} packaging materials.`,
    };
  }

  const seenMaterialIds = new Set<string>();
  const normalized: PackagingRuleItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const row = rawItems[i];
    const materialId = String(row?.materialId || '').trim();
    if (!materialId || !PACKAGING_DOC_ID_RE.test(materialId)) {
      return {
        ok: false,
        error: `Row ${i + 1}: Please select a valid packaging material.`,
      };
    }

    if (seenMaterialIds.has(materialId)) {
      const mat = materialsMap.get(materialId);
      return {
        ok: false,
        error: `Duplicate packaging material detected: "${
          mat ? `${mat.name} (${mat.sku})` : materialId
        }" can only appear once.`,
      };
    }
    seenMaterialIds.add(materialId);

    const material = materialsMap.get(materialId);
    if (!material) {
      return {
        ok: false,
        error: `Row ${i + 1}: Selected packaging material (${materialId}) could not be found in the catalogue.`,
      };
    }

    if (options.requireActiveMaterials && material.status !== 'active') {
      return {
        ok: false,
        error: `Cannot activate ${options.contextLabel} because "${material.name}" (${material.sku}) is inactive. Activate the material or remove/deactivate it first.`,
      };
    }

    const qtyCheck = validateUnitQuantityPrecision(
      row.quantityPerUnit,
      material.unit,
      `Quantity per unit (${material.name})`,
      { allowZero: false }
    );
    if (!qtyCheck.ok) {
      return qtyCheck;
    }

    normalized.push({
      materialId,
      quantityPerUnit: qtyCheck.value,
      unitSnapshot: material.unit,
    });
  }

  return { ok: true, value: normalized };
}

export function validatePackagingProfileInput(
  input: PackagingProfileInputPayload,
  materialsMap: Map<string, PackagingMaterialRecord>
):
  | {
      ok: true;
      value: {
        code: string;
        normalizedCode: string;
        name: string;
        normalizedName: string;
        description: string;
        active: boolean;
        items: PackagingRuleItem[];
        itemCount: number;
      };
    }
  | { ok: false; error: string } {
  const code = (input.code || '').trim().replace(/\s+/g, '-').toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(code)) {
    return {
      ok: false,
      error:
        'Profile Code must be 2–40 characters using uppercase letters, numbers, hyphens, or underscores.',
    };
  }

  const name = (input.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: 'Profile Name must be between 2 and 100 characters.' };
  }

  const description = (input.description || '').trim().slice(0, 400);
  const active = input.active !== undefined ? Boolean(input.active) : true;

  const itemsResult = validatePackagingRuleItems(input.items, materialsMap, {
    requireActiveMaterials: active,
    contextLabel: 'packaging profile',
  });
  if (!itemsResult.ok) return itemsResult;

  return {
    ok: true,
    value: {
      code,
      normalizedCode: normalizeProfileCode(code),
      name,
      normalizedName: normalizeProfileName(name),
      description,
      active,
      items: itemsResult.value,
      itemCount: itemsResult.value.length,
    },
  };
}

export function validateProductPackagingRuleInput(
  input: ProductPackagingRuleInputPayload,
  materialsMap: Map<string, PackagingMaterialRecord>
):
  | {
      ok: true;
      value: {
        productId: string;
        active: boolean;
        notes: string;
        items: PackagingRuleItem[];
        itemCount: number;
        setAsActiveMode: boolean;
      };
    }
  | { ok: false; error: string } {
  const productId = (input.productId || '').trim();
  if (!PACKAGING_DOC_ID_RE.test(productId)) {
    return { ok: false, error: 'Please select a valid ERP product.' };
  }

  const active = input.active !== undefined ? Boolean(input.active) : true;
  const notes = (input.notes || '').trim().slice(0, 500);
  const setAsActiveMode = input.setAsActiveMode !== undefined ? Boolean(input.setAsActiveMode) : true;

  const itemsResult = validatePackagingRuleItems(input.items, materialsMap, {
    requireActiveMaterials: active,
    contextLabel: 'product packaging rule',
  });
  if (!itemsResult.ok) return itemsResult;

  return {
    ok: true,
    value: {
      productId,
      active,
      notes,
      items: itemsResult.value,
      itemCount: itemsResult.value.length,
      setAsActiveMode,
    },
  };
}

export function inspectRuleItemsHealth(
  items: PackagingRuleItem[],
  materialsMap: Map<string, PackagingMaterialRecord>
): {
  missingMaterials: PackagingRuleItem[];
  inactiveMaterials: Array<{ item: PackagingRuleItem; material: PackagingMaterialRecord }>;
  warnings: string[];
} {
  const missingMaterials: PackagingRuleItem[] = [];
  const inactiveMaterials: Array<{ item: PackagingRuleItem; material: PackagingMaterialRecord }> = [];
  const warnings: string[] = [];

  for (const item of items) {
    const mat = materialsMap.get(item.materialId);
    if (!mat) {
      missingMaterials.push(item);
      warnings.push(
        `Referenced material (${item.materialId}) is no longer present in the packaging catalogue.`
      );
      continue;
    }
    if (mat.status !== 'active') {
      inactiveMaterials.push({ item, material: mat });
      warnings.push(`Material "${mat.name}" (${mat.sku}) is currently inactive.`);
    }
  }

  return { missingMaterials, inactiveMaterials, warnings };
}

/**
 * Deterministic Single-Source Precedence Strategy:
 * 1. If productPackagingAssignments/{productId} specifies `profile`, use the linked profile ONLY.
 * 2. If productPackagingAssignments/{productId} specifies `individual_rule`, use the individual rule ONLY.
 * 3. If no assignment record exists yet, fallback to individual rule ONLY if present.
 * Never merges/sums profile items + individual rule items.
 */
export function resolveProductPackagingConfig(params: {
  productId: string;
  assignmentsMap: Map<string, ProductPackagingAssignmentRecord>;
  rulesMap: Map<string, ProductPackagingRuleRecord>;
  profilesMap: Map<string, PackagingProfileRecord>;
  materialsMap: Map<string, PackagingMaterialRecord>;
}): ResolvedProductPackagingConfig {
  const { productId, assignmentsMap, rulesMap, profilesMap, materialsMap } = params;
  const assignment = assignmentsMap.get(productId) || null;
  const rule = rulesMap.get(productId) || null;
  const warnings: string[] = [];

  if (assignment?.assignmentMode === 'profile') {
    const profile = assignment.profileId ? profilesMap.get(assignment.profileId) || null : null;
    const hasConflictWarning = Boolean(rule && rule.active);

    if (!profile) {
      warnings.push(
        `Assigned packaging profile "${assignment.profileNameSnapshot || assignment.profileId || 'Unknown'}" could not be found.`
      );
      return {
        productId,
        sourceType: 'assigned_profile',
        assignmentMode: 'profile',
        assignment,
        profile: null,
        rule,
        effectiveItems: [],
        isConfigured: false,
        hasConflictWarning,
        warnings,
      };
    }

    if (hasConflictWarning) {
      warnings.push(
        `An individual rule also exists for this product, but assigned profile "${profile.name}" (${profile.code}) takes exclusive precedence.`
      );
    }

    if (!profile.active) {
      warnings.push(
        `Assigned packaging profile "${profile.name}" (${profile.code}) is currently inactive.`
      );
    }

    const health = inspectRuleItemsHealth(profile.items, materialsMap);
    warnings.push(...health.warnings);

    return {
      productId,
      sourceType: 'assigned_profile',
      assignmentMode: 'profile',
      assignment,
      profile,
      rule,
      effectiveItems: profile.items,
      isConfigured: profile.active && profile.items.length > 0,
      hasConflictWarning,
      warnings,
    };
  }

  if (assignment?.assignmentMode === 'individual_rule' || (!assignment && rule)) {
    const sourceType =
      assignment?.assignmentMode === 'individual_rule'
        ? 'assigned_individual_rule'
        : 'fallback_individual_rule';
    const assignmentMode: ProductPackagingAssignmentMode = 'individual_rule';

    if (!rule) {
      warnings.push('Assigned individual packaging rule could not be found.');
      return {
        productId,
        sourceType,
        assignmentMode,
        assignment,
        profile: null,
        rule: null,
        effectiveItems: [],
        isConfigured: false,
        hasConflictWarning: false,
        warnings,
      };
    }

    if (!rule.active) {
      warnings.push('Individual packaging rule is currently inactive.');
    }

    const health = inspectRuleItemsHealth(rule.items, materialsMap);
    warnings.push(...health.warnings);

    return {
      productId,
      sourceType,
      assignmentMode,
      assignment,
      profile: null,
      rule,
      effectiveItems: rule.items,
      isConfigured: rule.active && rule.items.length > 0,
      hasConflictWarning: false,
      warnings,
    };
  }

  return {
    productId,
    sourceType: 'none',
    assignmentMode: null,
    assignment: null,
    profile: null,
    rule: null,
    effectiveItems: [],
    isConfigured: false,
    hasConflictWarning: false,
    warnings: [],
  };
}

/**
 * Pure Read-Only Packaging Requirement Preview Simulation.
 * Does NOT mutate inventory stock, packagingMovements, or any Firestore state.
 */
export function computePackagingRequirementPreview(params: {
  product: Pick<Product, 'id' | 'sku' | 'name'>;
  productQuantity: number;
  materialsMap: Map<string, PackagingMaterialRecord>;
  rulesMap: Map<string, ProductPackagingRuleRecord>;
  profilesMap: Map<string, PackagingProfileRecord>;
  assignmentsMap: Map<string, ProductPackagingAssignmentRecord>;
}): PackagingRequirementPreviewResult {
  const { product, productQuantity, materialsMap, rulesMap, profilesMap, assignmentsMap } = params;

  const qty = Number.isFinite(productQuantity) && productQuantity > 0 ? Math.floor(productQuantity) : 1;

  const resolved = resolveProductPackagingConfig({
    productId: product.id,
    assignmentsMap,
    rulesMap,
    profilesMap,
    materialsMap,
  });

  if (resolved.sourceType === 'none' || resolved.effectiveItems.length === 0) {
    return {
      productId: product.id,
      productSku: product.sku,
      productName: product.name,
      productQuantity: qty,
      resolved,
      lines: [],
      hasShortage: false,
      hasInactiveOrMissingMaterial: false,
      overallStatus: 'unconfigured',
    };
  }

  const lines: PackagingRequirementLine[] = [];
  let hasShortage = false;
  let hasInactiveOrMissingMaterial = false;

  for (const item of resolved.effectiveItems) {
    const mat = materialsMap.get(item.materialId);
    const unit: PackagingUnit = mat ? mat.unit : item.unitSnapshot;
    const totalRequiredQty = roundPackagingQty(item.quantityPerUnit * qty, unit);

    if (!mat) {
      hasInactiveOrMissingMaterial = true;
      lines.push({
        materialId: item.materialId,
        materialSku: 'MISSING',
        materialName: 'Missing Packaging Material',
        categoryName: 'Unavailable',
        unit,
        materialStatus: 'missing',
        quantityPerUnit: item.quantityPerUnit,
        totalRequiredQty,
        availableStock: 0,
        estimatedRemainingStock: roundPackagingQty(-totalRequiredQty, unit),
        shortageQty: totalRequiredQty,
        status: 'missing_material',
        warningMessage: 'Material record was removed or is missing from the catalogue.',
      });
      continue;
    }

    const availableStock = roundPackagingQty(mat.currentStock, unit);
    const estimatedRemainingStock = roundPackagingQty(availableStock - totalRequiredQty, unit);
    const shortageQty =
      estimatedRemainingStock < 0 ? roundPackagingQty(Math.abs(estimatedRemainingStock), unit) : 0;

    if (mat.status !== 'active') {
      hasInactiveOrMissingMaterial = true;
      lines.push({
        materialId: mat.id,
        materialSku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit,
        materialStatus: mat.status,
        quantityPerUnit: item.quantityPerUnit,
        totalRequiredQty,
        availableStock,
        estimatedRemainingStock,
        shortageQty,
        status: 'inactive_material',
        warningMessage:
          shortageQty > 0
            ? `Material is inactive and short by ${formatPackagingQuantity(shortageQty, unit)}.`
            : 'Material is currently marked inactive in the catalogue.',
      });
      continue;
    }

    if (shortageQty > 0) {
      hasShortage = true;
      lines.push({
        materialId: mat.id,
        materialSku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit,
        materialStatus: mat.status,
        quantityPerUnit: item.quantityPerUnit,
        totalRequiredQty,
        availableStock,
        estimatedRemainingStock,
        shortageQty,
        status: 'shortage',
        warningMessage: `Short by ${formatPackagingQuantity(shortageQty, unit)} (available: ${formatPackagingQuantity(
          availableStock,
          unit
        )}).`,
      });
      continue;
    }

    lines.push({
      materialId: mat.id,
      materialSku: mat.sku,
      materialName: mat.name,
      categoryName: mat.categoryName,
      unit,
      materialStatus: mat.status,
      quantityPerUnit: item.quantityPerUnit,
      totalRequiredQty,
      availableStock,
      estimatedRemainingStock,
      shortageQty: 0,
      status: 'sufficient',
    });
  }

  const isSourceInactive =
    (resolved.sourceType === 'assigned_profile' && resolved.profile && !resolved.profile.active) ||
    ((resolved.sourceType === 'assigned_individual_rule' ||
      resolved.sourceType === 'fallback_individual_rule') &&
      resolved.rule &&
      !resolved.rule.active);

  const overallStatus = isSourceInactive
    ? 'inactive_source'
    : hasInactiveOrMissingMaterial
      ? 'invalid_materials'
      : hasShortage
        ? 'shortage'
        : 'ready';

  return {
    productId: product.id,
    productSku: product.sku,
    productName: product.name,
    productQuantity: qty,
    resolved,
    lines,
    hasShortage,
    hasInactiveOrMissingMaterial,
    overallStatus,
  };
}

export function formatRuleItemPreviewSummary(
  items: PackagingRuleItem[],
  materialsMap: Map<string, PackagingMaterialRecord>
): string {
  if (!items.length) return 'No materials configured';
  return items
    .map((item) => {
      const mat = materialsMap.get(item.materialId);
      const unitMeta = getPackagingUnitMeta(mat?.unit || item.unitSnapshot);
      const label = mat ? mat.name : item.materialId;
      return `${label}: ${item.quantityPerUnit} ${unitMeta.shortLabel}`;
    })
    .join(' · ');
}
