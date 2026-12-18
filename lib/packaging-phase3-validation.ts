import { resolveProductPackagingConfig } from './packaging-phase2-validation';
import {
  formatPackagingQuantity,
  roundCurrencyLkr,
  roundPackagingQty,
  validateUnitQuantityPrecision,
} from './packaging-validation';
import {
  AggregatedPackagingRequirementLine,
  AggregatedPackagingRequirementsResult,
  PackagingConsumptionRecord,
  PackagingConsumptionSourceType,
  PackagingMaterialRecord,
  PackagingProductRequirementBreakdown,
  PackagingProfileRecord,
  PackagingSourceItemInput,
  PackagingUnit,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from './types';

export const VALID_CONSUMPTION_SOURCE_TYPES = new Set<PackagingConsumptionSourceType>([
  'website_order',
  'manual_order',
  'walkin_pos_sale',
]);

export function mapOrderSourceToConsumptionSourceType(
  orderSource?: string
): PackagingConsumptionSourceType {
  return orderSource === 'manual' || orderSource === 'whatsapp'
    ? 'manual_order'
    : 'website_order';
}

export function formatConsumptionSourceLabel(sourceType: PackagingConsumptionSourceType): string {
  switch (sourceType) {
    case 'website_order':
      return 'Website Order';
    case 'manual_order':
      return 'Manual / WhatsApp Order';
    case 'walkin_pos_sale':
      return 'POS / Walk-in Sale';
  }
}

export function generatePackagingConsumptionNumber(prefix = 'PKG-USE', date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

/**
 * Pure read-only multi-item packaging requirement calculator built on top of Phase 02
 * single-source precedence resolution. Never invents defaults and never mutates stock.
 */
export function computeAggregatedPackagingRequirements(params: {
  sourceItems: PackagingSourceItemInput[];
  materialsMap: Map<string, PackagingMaterialRecord>;
  rulesMap: Map<string, ProductPackagingRuleRecord>;
  profilesMap: Map<string, PackagingProfileRecord>;
  assignmentsMap: Map<string, ProductPackagingAssignmentRecord>;
}): AggregatedPackagingRequirementsResult {
  const { sourceItems, materialsMap, rulesMap, profilesMap, assignmentsMap } = params;

  const validItems = (Array.isArray(sourceItems) ? sourceItems : []).filter(
    (item) =>
      item &&
      typeof item.productId === 'string' &&
      item.productId.trim().length > 0 &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0
  );

  if (validItems.length === 0) {
    return {
      productBreakdowns: [],
      aggregatedLines: [],
      unconfiguredProducts: [],
      inactiveSourceProducts: [],
      hasUnconfiguredProducts: false,
      hasInactiveSources: false,
      hasInactiveOrMissingMaterials: false,
      hasShortage: false,
      totalEstimatedCostLkr: 0,
      totalProductUnits: 0,
      canConfirmConsumption: false,
      blockingReasons: ['No eligible product items were found for packaging calculation.'],
      warnings: [],
      overallStatus: 'empty',
    };
  }

  const productBreakdowns: PackagingProductRequirementBreakdown[] = [];
  const unconfiguredProducts: Array<{ productId: string; productName: string; productSku: string }> = [];
  const inactiveSourceProducts: Array<{ productId: string; productName: string; reason: string }> = [];
  const warnings: string[] = [];
  const blockingReasons: string[] = [];

  const aggMap = new Map<
    string,
    {
      materialId: string;
      unit: PackagingUnit;
      totalRequiredQty: number;
      contributingProducts: AggregatedPackagingRequirementLine['contributingProducts'];
    }
  >();

  let totalProductUnits = 0;

  for (const item of validItems) {
    const qty = Math.floor(item.quantity);
    totalProductUnits += qty;
    const productSku = (item.productSku || item.productId).trim();
    const productName = (item.productName || item.productId).trim();

    const resolved = resolveProductPackagingConfig({
      productId: item.productId,
      assignmentsMap,
      rulesMap,
      profilesMap,
      materialsMap,
    });

    const isProfileInactive =
      resolved.sourceType === 'assigned_profile' && resolved.profile !== null && !resolved.profile.active;
    const isRuleInactive =
      (resolved.sourceType === 'assigned_individual_rule' ||
        resolved.sourceType === 'fallback_individual_rule') &&
      resolved.rule !== null &&
      !resolved.rule.active;
    const isSourceInactive = isProfileInactive || isRuleInactive;

    const lineWarnings = [...resolved.warnings];

    if (resolved.sourceType === 'none' || resolved.effectiveItems.length === 0) {
      unconfiguredProducts.push({ productId: item.productId, productName, productSku });
      const msg = `"${productName}" (${productSku}) has no active packaging rule or profile assigned.`;
      lineWarnings.push(msg);
      warnings.push(msg);
      productBreakdowns.push({
        productId: item.productId,
        productSku,
        productName,
        variantLabel: item.variantLabel,
        quantity: qty,
        resolvedSourceType: resolved.sourceType,
        profileId: resolved.profile?.id,
        profileCode: resolved.profile?.code,
        profileName: resolved.profile?.name,
        isConfigured: false,
        isSourceInactive,
        warnings: lineWarnings,
        lines: [],
      });
      continue;
    }

    if (isSourceInactive) {
      const reason = isProfileInactive
        ? `Assigned profile "${resolved.profile?.name}" (${resolved.profile?.code}) is inactive.`
        : `Individual packaging rule for "${productName}" is inactive.`;
      inactiveSourceProducts.push({ productId: item.productId, productName, reason });
      warnings.push(reason);
    } else if (resolved.warnings.length > 0) {
      warnings.push(...resolved.warnings.map((w) => `${productName}: ${w}`));
    }

    const breakdownLines: PackagingProductRequirementBreakdown['lines'] = [];

    for (const ruleItem of resolved.effectiveItems) {
      const mat = materialsMap.get(ruleItem.materialId);
      const unit: PackagingUnit = mat ? mat.unit : ruleItem.unitSnapshot;
      const subtotalRequiredQty = roundPackagingQty(ruleItem.quantityPerUnit * qty, unit);

      breakdownLines.push({
        materialId: ruleItem.materialId,
        materialSku: mat?.sku || 'MISSING',
        materialName: mat?.name || `Missing (${ruleItem.materialId})`,
        unit,
        quantityPerUnit: ruleItem.quantityPerUnit,
        subtotalRequiredQty,
      });

      const existing = aggMap.get(ruleItem.materialId);
      if (existing) {
        existing.totalRequiredQty = roundPackagingQty(
          existing.totalRequiredQty + subtotalRequiredQty,
          existing.unit
        );
        existing.contributingProducts.push({
          productId: item.productId,
          productName,
          productQuantity: qty,
          quantityPerUnit: ruleItem.quantityPerUnit,
          subtotalQty: subtotalRequiredQty,
        });
      } else {
        aggMap.set(ruleItem.materialId, {
          materialId: ruleItem.materialId,
          unit,
          totalRequiredQty: subtotalRequiredQty,
          contributingProducts: [
            {
              productId: item.productId,
              productName,
              productQuantity: qty,
              quantityPerUnit: ruleItem.quantityPerUnit,
              subtotalQty: subtotalRequiredQty,
            },
          ],
        });
      }
    }

    productBreakdowns.push({
      productId: item.productId,
      productSku,
      productName,
      variantLabel: item.variantLabel,
      quantity: qty,
      resolvedSourceType: resolved.sourceType,
      profileId: resolved.profile?.id,
      profileCode: resolved.profile?.code,
      profileName: resolved.profile?.name,
      isConfigured: resolved.isConfigured,
      isSourceInactive,
      warnings: lineWarnings,
      lines: breakdownLines,
    });
  }

  const aggregatedLines: AggregatedPackagingRequirementLine[] = [];
  let hasInactiveOrMissingMaterials = false;
  let hasShortage = false;
  let totalEstimatedCostLkr = 0;

  for (const entry of aggMap.values()) {
    const mat = materialsMap.get(entry.materialId);
    const unit = mat ? mat.unit : entry.unit;
    const totalRequiredQty = roundPackagingQty(entry.totalRequiredQty, unit);

    if (!mat) {
      hasInactiveOrMissingMaterials = true;
      aggregatedLines.push({
        materialId: entry.materialId,
        materialSku: 'MISSING',
        materialName: `Missing Packaging Material (${entry.materialId})`,
        categoryName: 'Unavailable',
        unit,
        materialStatus: 'missing',
        totalRequiredQty,
        availableStock: 0,
        estimatedRemainingStock: roundPackagingQty(-totalRequiredQty, unit),
        shortageQty: totalRequiredQty,
        unitCostLkr: 0,
        estimatedTotalCostLkr: 0,
        status: 'missing_material',
        contributingProducts: entry.contributingProducts,
        warningMessage: 'Material record is missing from the Packaging Materials catalogue.',
      });
      continue;
    }

    const availableStock = roundPackagingQty(Number(mat.currentStock || 0), unit);
    const estimatedRemainingStock = roundPackagingQty(availableStock - totalRequiredQty, unit);
    const shortageQty =
      estimatedRemainingStock < 0 ? roundPackagingQty(Math.abs(estimatedRemainingStock), unit) : 0;
    const unitCostLkr = roundCurrencyLkr(Number(mat.unitCostLkr || 0));
    const estimatedTotalCostLkr = roundCurrencyLkr(totalRequiredQty * unitCostLkr);
    totalEstimatedCostLkr = roundCurrencyLkr(totalEstimatedCostLkr + estimatedTotalCostLkr);

    if (mat.status !== 'active') {
      hasInactiveOrMissingMaterials = true;
      aggregatedLines.push({
        materialId: mat.id,
        materialSku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit,
        materialStatus: mat.status,
        totalRequiredQty,
        availableStock,
        estimatedRemainingStock,
        shortageQty,
        unitCostLkr,
        estimatedTotalCostLkr,
        status: 'inactive_material',
        contributingProducts: entry.contributingProducts,
        warningMessage:
          shortageQty > 0
            ? `Material is inactive and short by ${formatPackagingQuantity(shortageQty, unit)}.`
            : 'Material is marked inactive and cannot be consumed until reactivated.',
      });
      continue;
    }

    if (shortageQty > 0) {
      hasShortage = true;
      aggregatedLines.push({
        materialId: mat.id,
        materialSku: mat.sku,
        materialName: mat.name,
        categoryName: mat.categoryName,
        unit,
        materialStatus: mat.status,
        totalRequiredQty,
        availableStock,
        estimatedRemainingStock,
        shortageQty,
        unitCostLkr,
        estimatedTotalCostLkr,
        status: 'shortage',
        contributingProducts: entry.contributingProducts,
        warningMessage: `Insufficient stock: short by ${formatPackagingQuantity(shortageQty, unit)} (available: ${formatPackagingQuantity(availableStock, unit)}).`,
      });
      continue;
    }

    aggregatedLines.push({
      materialId: mat.id,
      materialSku: mat.sku,
      materialName: mat.name,
      categoryName: mat.categoryName,
      unit,
      materialStatus: mat.status,
      totalRequiredQty,
      availableStock,
      estimatedRemainingStock,
      shortageQty: 0,
      unitCostLkr,
      estimatedTotalCostLkr,
      status: 'sufficient',
      contributingProducts: entry.contributingProducts,
    });
  }

  // Sort deterministically: blocking items first, then alphabetically by name
  aggregatedLines.sort((a, b) => {
    const rank = (s: AggregatedPackagingRequirementLine['status']) =>
      s === 'missing_material' ? 0 : s === 'inactive_material' ? 1 : s === 'shortage' ? 2 : 3;
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return a.materialName.localeCompare(b.materialName);
  });

  const hasUnconfiguredProducts = unconfiguredProducts.length > 0;
  const hasInactiveSources = inactiveSourceProducts.length > 0;

  if (hasUnconfiguredProducts) {
    blockingReasons.push(
      `${unconfiguredProducts.length} product(s) lack an assigned packaging rule or profile: ${unconfiguredProducts
        .map((p) => p.productName)
        .join(', ')}. Configure rules in Packaging Materials before confirming deduction.`
    );
  }
  if (hasInactiveSources) {
    blockingReasons.push(
      `${inactiveSourceProducts.length} product(s) reference an inactive packaging profile or rule.`
    );
  }
  if (hasInactiveOrMissingMaterials) {
    const bad = aggregatedLines.filter(
      (l) => l.status === 'missing_material' || l.status === 'inactive_material'
    );
    blockingReasons.push(
      `${bad.length} required packaging material(s) are missing or inactive: ${bad
        .map((l) => l.materialName)
        .join(', ')}.`
    );
  }
  if (hasShortage) {
    const shortLines = aggregatedLines.filter((l) => l.status === 'shortage');
    blockingReasons.push(
      `Insufficient stock for ${shortLines.length} packaging material(s): ${shortLines
        .map((l) => `${l.materialName} (short ${formatPackagingQuantity(l.shortageQty, l.unit)})`)
        .join(', ')}.`
    );
  }

  const canConfirmConsumption =
    aggregatedLines.length > 0 &&
    !hasUnconfiguredProducts &&
    !hasInactiveSources &&
    !hasInactiveOrMissingMaterials &&
    !hasShortage;

  const overallStatus: AggregatedPackagingRequirementsResult['overallStatus'] =
    hasUnconfiguredProducts
      ? 'unconfigured'
      : hasInactiveSources
        ? 'inactive_source'
        : hasInactiveOrMissingMaterials
          ? 'invalid_materials'
          : hasShortage
            ? 'shortage'
            : 'ready';

  return {
    productBreakdowns,
    aggregatedLines,
    unconfiguredProducts,
    inactiveSourceProducts,
    hasUnconfiguredProducts,
    hasInactiveSources,
    hasInactiveOrMissingMaterials,
    hasShortage,
    totalEstimatedCostLkr,
    totalProductUnits,
    canConfirmConsumption,
    blockingReasons,
    warnings: Array.from(new Set(warnings)),
    overallStatus,
  };
}

export interface ReversalRecoveryInputItem {
  materialId: string;
  recoveredQty: number | string;
}

export function validateConsumptionReversalInput(params: {
  consumption: PackagingConsumptionRecord;
  reason: string;
  recoveredItems: ReversalRecoveryInputItem[];
}):
  | {
      ok: true;
      value: {
        reason: string;
        items: Array<{
          materialId: string;
          recoveredQty: number;
          originalConsumedQty: number;
          unitSnapshot: PackagingUnit;
          materialSkuSnapshot: string;
          materialNameSnapshot: string;
          unitCostLkr: number;
        }>;
      };
    }
  | { ok: false; error: string } {
  const reason = (params.reason || '').trim().replace(/\s+/g, ' ');
  if (reason.length < 5 || reason.length > 300) {
    return {
      ok: false,
      error: 'A clear reversal/recovery reason is required (5 to 300 characters).',
    };
  }

  if (!Array.isArray(params.recoveredItems) || params.recoveredItems.length === 0) {
    return {
      ok: false,
      error: 'Specify at least one unused packaging material quantity to recover.',
    };
  }

  const originalByMaterial = new Map(
    params.consumption.consumedMaterials.map((m) => [m.materialId, m])
  );
  const seen = new Set<string>();
  const validatedItems: Array<{
    materialId: string;
    recoveredQty: number;
    originalConsumedQty: number;
    unitSnapshot: PackagingUnit;
    materialSkuSnapshot: string;
    materialNameSnapshot: string;
    unitCostLkr: number;
  }> = [];

  for (const raw of params.recoveredItems) {
    const materialId = String(raw?.materialId || '').trim();
    if (!materialId) {
      return { ok: false, error: 'Invalid material ID in reversal request.' };
    }
    if (seen.has(materialId)) {
      return {
        ok: false,
        error: `Duplicate material "${materialId}" in reversal request.`,
      };
    }
    seen.add(materialId);

    const original = originalByMaterial.get(materialId);
    if (!original) {
      return {
        ok: false,
        error: `Material "${materialId}" was not part of the original packaging consumption.`,
      };
    }

    const qtyCheck = validateUnitQuantityPrecision(
      raw.recoveredQty,
      original.unitSnapshot,
      `Recovered quantity (${original.materialNameSnapshot})`,
      { allowZero: true }
    );
    if (!qtyCheck.ok) {
      return qtyCheck;
    }

    if (qtyCheck.value === 0) {
      continue;
    }

    if (qtyCheck.value > original.quantityConsumed + 1e-6) {
      return {
        ok: false,
        error: `Cannot recover ${formatPackagingQuantity(qtyCheck.value, original.unitSnapshot)} of "${original.materialNameSnapshot}" — original consumed quantity was ${formatPackagingQuantity(original.quantityConsumed, original.unitSnapshot)}.`,
      };
    }

    validatedItems.push({
      materialId,
      recoveredQty: qtyCheck.value,
      originalConsumedQty: original.quantityConsumed,
      unitSnapshot: original.unitSnapshot,
      materialSkuSnapshot: original.materialSkuSnapshot,
      materialNameSnapshot: original.materialNameSnapshot,
      unitCostLkr: roundCurrencyLkr(original.unitCostLkr),
    });
  }

  if (validatedItems.length === 0) {
    return {
      ok: false,
      error:
        'At least one material must have a recovered quantity greater than zero. If all materials were physically used, do not reverse this consumption.',
    };
  }

  return {
    ok: true,
    value: {
      reason,
      items: validatedItems,
    },
  };
}
