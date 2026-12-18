'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Info,
  PackageSearch,
} from 'lucide-react';
import { computePackagingRequirementPreview } from '@/lib/packaging-phase2-validation';
import { formatPackagingQuantity } from '@/lib/packaging-validation';
import {
  PackagingMaterialRecord,
  PackagingProfileRecord,
  Product,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
} from '@/lib/types';

export function PackagingPreviewPanel({
  products,
  materials,
  rules,
  profiles,
  assignments,
  initialProductId,
}: {
  products: Product[];
  materials: PackagingMaterialRecord[];
  rules: ProductPackagingRuleRecord[];
  profiles: PackagingProfileRecord[];
  assignments: ProductPackagingAssignmentRecord[];
  initialProductId?: string;
}) {
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProductId || products[0]?.id || ''
  );
  const [quantityInput, setQuantityInput] = useState<string>('10');

  const materialsMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );
  const rulesMap = useMemo(() => new Map(rules.map((r) => [r.productId, r])), [rules]);
  const profilesMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const assignmentsMap = useMemo(
    () => new Map(assignments.map((a) => [a.productId, a])),
    [assignments]
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0] || null,
    [products, selectedProductId]
  );

  const parsedQty = useMemo(() => {
    const num = Number(quantityInput);
    if (!Number.isFinite(num) || num <= 0) return 1;
    return Math.min(1_000_000, Math.floor(num));
  }, [quantityInput]);

  const preview = useMemo(() => {
    if (!selectedProduct) return null;
    return computePackagingRequirementPreview({
      product: selectedProduct,
      productQuantity: parsedQty,
      materialsMap,
      rulesMap,
      profilesMap,
      assignmentsMap,
    });
  }, [selectedProduct, parsedQty, materialsMap, rulesMap, profilesMap, assignmentsMap]);

  const sourceLabel = useMemo(() => {
    if (!preview) return '—';
    switch (preview.resolved.sourceType) {
      case 'assigned_profile':
        return preview.resolved.profile
          ? `Profile: ${preview.resolved.profile.name} (${preview.resolved.profile.code})`
          : 'Assigned Profile (Missing)';
      case 'assigned_individual_rule':
        return 'Assigned Individual Product Rule';
      case 'fallback_individual_rule':
        return 'Individual Product Rule';
      default:
        return 'Unconfigured';
    }
  }, [preview]);

  const overallBadge = useMemo(() => {
    if (!preview) return { label: 'No Product', tone: 'text-[#5c685c]' };
    switch (preview.overallStatus) {
      case 'ready':
        return { label: 'Sufficient Stock', tone: 'text-[#1b5e20]' };
      case 'shortage':
        return { label: 'Stock Shortage Detected', tone: 'text-red-700' };
      case 'invalid_materials':
        return { label: 'Inactive / Missing Materials', tone: 'text-amber-800' };
      case 'inactive_source':
        return { label: 'Source Rule / Profile Inactive', tone: 'text-amber-800' };
      default:
        return { label: 'Unconfigured Product', tone: 'text-[#5c685c]' };
    }
  }, [preview]);

  const shortageCount = preview
    ? preview.lines.filter((l) => l.status === 'shortage').length
    : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#d6e4d6] bg-[#f4f9f4] px-4 py-3 text-xs text-[#253325] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#1b5e20] shrink-0 mt-0.5" />
        <div>
          <strong className="text-[#1b5e20]">Read-Only Simulation Only:</strong>{' '}
          This calculator estimates required packaging quantities against live stock levels. It{' '}
          <strong>never</strong> deducts actual packaging inventory or writes movement ledger entries.
        </div>
      </div>

      <div className="rounded-xl border border-[#e6ebe6] bg-white p-5 space-y-5">
        <div>
          <h2 className="text-base font-bold text-[#111811] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#1b5e20]" />
            Packaging Requirement Preview
          </h2>
          <p className="text-xs text-[#5c685c] mt-0.5">
            Select an ERP product and hypothetical unit quantity to inspect exact material requirements and projected stock balance.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              ERP Product
            </label>
            <select
              value={selectedProduct?.id || ''}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            >
              {products.length === 0 && <option value="">No ERP products found</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) &middot; {p.brand}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111811] mb-1">
              Simulated Product Quantity (units)
            </label>
            <input
              type="number"
              min={1}
              max={1000000}
              step={1}
              value={quantityInput}
              onChange={(e) => setQuantityInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd6] text-xs font-bold tabular-nums text-[#111811] focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
        </div>

        {preview && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-lg border border-[#e6ebe6] bg-[#fafcfa] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
                  Effective Packaging Source
                </div>
                <div className="text-sm font-bold text-[#111811] mt-1">{sourceLabel}</div>
                <div className="text-[11px] text-[#5c685c] mt-0.5 tabular-nums">
                  {preview.lines.length} material line(s) evaluated
                </div>
              </div>

              <div className="rounded-lg border border-[#e6ebe6] bg-[#fafcfa] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
                  Stock Shortages
                </div>
                <div
                  className={`text-xl font-bold tabular-nums mt-1 ${
                    shortageCount > 0 ? 'text-red-700' : 'text-[#1b5e20]'
                  }`}
                >
                  {shortageCount}
                </div>
                <div className="text-[11px] text-[#5c685c] mt-0.5">
                  Based on simulated run of {preview.productQuantity.toLocaleString('en-LK')} unit(s)
                </div>
              </div>

              <div className="rounded-lg border border-[#e6ebe6] bg-[#fafcfa] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
                  Readiness Status
                </div>
                <div className={`text-sm font-bold mt-1 flex items-center gap-1.5 ${overallBadge.tone}`}>
                  {preview.overallStatus === 'ready' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{overallBadge.label}</span>
                </div>
                <div className="text-[11px] text-[#5c685c] mt-0.5">
                  No stock changes performed
                </div>
              </div>
            </div>

            {preview.resolved.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-1">
                {preview.resolved.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {preview.lines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-10 text-center text-xs text-[#5c685c] space-y-1.5">
                <PackageSearch className="w-6 h-6 mx-auto text-[#8a968a]" />
                <p className="font-semibold text-[#111811]">
                  No effective packaging configuration found for {preview.productName}.
                </p>
                <p>
                  Configure an individual rule in <strong>Product Rules</strong> or assign a template in{' '}
                  <strong>Product Assignments</strong> to simulate material consumption.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
                <table className="w-full text-xs">
                  <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
                    <tr>
                      <th className="text-left font-semibold px-3.5 py-3">SKU &amp; Material</th>
                      <th className="text-left font-semibold px-3.5 py-3">Category</th>
                      <th className="text-right font-semibold px-3.5 py-3">Req. / Unit</th>
                      <th className="text-right font-semibold px-3.5 py-3">
                        Total Needed ({preview.productQuantity.toLocaleString('en-LK')} u)
                      </th>
                      <th className="text-right font-semibold px-3.5 py-3">Available Stock</th>
                      <th className="text-right font-semibold px-3.5 py-3">Est. Remaining</th>
                      <th className="text-left font-semibold px-3.5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1ed]">
                    {preview.lines.map((line) => (
                      <tr
                        key={line.materialId}
                        className={
                          line.status === 'shortage'
                            ? 'bg-red-50/40'
                            : line.status === 'inactive_material' || line.status === 'missing_material'
                              ? 'bg-amber-50/40'
                              : 'hover:bg-[#fafcfa]'
                        }
                      >
                        <td className="px-3.5 py-3 min-w-[210px]">
                          <div className="font-semibold text-[#111811]">{line.materialName}</div>
                          <div className="text-[11px] text-[#5c685c] font-mono">
                            {line.materialSku}
                          </div>
                        </td>

                        <td className="px-3.5 py-3 text-[#4a564a] whitespace-nowrap">
                          {line.categoryName}
                        </td>

                        <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap text-[#111811]">
                          {formatPackagingQuantity(line.quantityPerUnit, line.unit)}
                        </td>

                        <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap font-bold text-[#111811]">
                          {formatPackagingQuantity(line.totalRequiredQty, line.unit)}
                        </td>

                        <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap text-[#4a564a]">
                          {formatPackagingQuantity(line.availableStock, line.unit)}
                        </td>

                        <td
                          className={`px-3.5 py-3 text-right tabular-nums whitespace-nowrap font-bold ${
                            line.estimatedRemainingStock < 0 ? 'text-red-700' : 'text-[#1b5e20]'
                          }`}
                        >
                          {line.estimatedRemainingStock < 0 ? '-' : ''}
                          {formatPackagingQuantity(
                            Math.abs(line.estimatedRemainingStock),
                            line.unit
                          )}
                        </td>

                        <td className="px-3.5 py-3 min-w-[180px]">
                          {line.status === 'sufficient' && (
                            <span className="text-[11px] font-semibold text-[#1b5e20]">
                              Sufficient
                            </span>
                          )}
                          {line.status === 'shortage' && (
                            <span className="text-[11px] font-semibold text-red-700">
                              Short {formatPackagingQuantity(line.shortageQty, line.unit)}
                            </span>
                          )}
                          {line.status === 'inactive_material' && (
                            <span className="text-[11px] font-semibold text-amber-800">
                              Inactive material
                              {line.shortageQty > 0
                                ? ` · Short ${formatPackagingQuantity(line.shortageQty, line.unit)}`
                                : ''}
                            </span>
                          )}
                          {line.status === 'missing_material' && (
                            <span className="text-[11px] font-semibold text-amber-800">
                              Missing from catalogue
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
