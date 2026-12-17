'use client';

import React from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  formatPackagingQuantity,
  getPackagingUnitMeta,
} from '@/lib/packaging-validation';
import { PackagingMaterialRecord } from '@/lib/types';

export interface RuleItemDraftRow {
  rowKey: string;
  materialId: string;
  quantityPerUnit: string;
}

export function PackagingRuleItemsBuilder({
  rows,
  materials,
  disabled,
  onChange,
}: {
  rows: RuleItemDraftRow[];
  materials: PackagingMaterialRecord[];
  disabled?: boolean;
  onChange: (nextRows: RuleItemDraftRow[]) => void;
}) {
  const materialsMap = React.useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const selectedIds = React.useMemo(
    () => new Set(rows.map((r) => r.materialId).filter(Boolean)),
    [rows]
  );

  const sortedMaterials = React.useMemo(
    () =>
      [...materials].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.name.localeCompare(b.name);
      }),
    [materials]
  );

  const handleAddRow = () => {
    const firstUnusedActive = sortedMaterials.find(
      (m) => m.status === 'active' && !selectedIds.has(m.id)
    );
    const nextMaterial =
      firstUnusedActive || sortedMaterials.find((m) => !selectedIds.has(m.id));
    onChange([
      ...rows,
      {
        rowKey: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        materialId: nextMaterial?.id || '',
        quantityPerUnit: '1',
      },
    ]);
  };

  const handleUpdateRow = (index: number, patch: Partial<RuleItemDraftRow>) => {
    const next = [...rows];
    next[index] = { ...next[index], ...patch };
    onChange(next);
  };

  const handleRemoveRow = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#111811]">
            Required Packaging Materials per 1 Product Unit
          </p>
          <p className="text-[11px] text-[#5c685c]">
            Whole numbers apply to pieces/packs/boxes/rolls/sets; up to 3 decimals apply to kg/grams/metres.
          </p>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={handleAddRow}
            disabled={rows.length >= 50 || sortedMaterials.length === selectedIds.size}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] text-xs font-semibold hover:bg-[#eef5ee] disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Material
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#d8e0d8] bg-[#fafcfa] px-4 py-6 text-center text-xs text-[#5c685c]">
          No packaging materials added yet. Click &ldquo;Add Material&rdquo; to select one or more materials from the catalogue.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#e6ebe6]">
          <table className="w-full text-xs">
            <thead className="bg-[#f7faf7] border-b border-[#e6ebe6] text-[#5c685c]">
              <tr>
                <th className="text-left font-semibold px-3 py-2.5">Packaging Material</th>
                <th className="text-left font-semibold px-3 py-2.5">SKU &amp; Live Stock</th>
                <th className="text-left font-semibold px-3 py-2.5">Qty / Product Unit</th>
                <th className="text-left font-semibold px-3 py-2.5">Unit &amp; Precision</th>
                {!disabled && <th className="w-10 px-2 py-2.5 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ed] bg-white">
              {rows.map((row, idx) => {
                const mat = row.materialId ? materialsMap.get(row.materialId) : undefined;
                const unitMeta = mat ? getPackagingUnitMeta(mat.unit) : null;
                const isInactive = mat && mat.status !== 'active';
                const isMissing = Boolean(row.materialId && !mat);

                return (
                  <tr key={row.rowKey} className={isInactive || isMissing ? 'bg-amber-50/50' : ''}>
                    <td className="px-3 py-2.5 min-w-[230px]">
                      <select
                        value={row.materialId}
                        disabled={disabled}
                        onChange={(e) => handleUpdateRow(idx, { materialId: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-lg border border-[#d6ddd6] bg-white text-xs text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                      >
                        <option value="">Select packaging material...</option>
                        {isMissing && (
                          <option value={row.materialId}>
                            Missing Material ({row.materialId})
                          </option>
                        )}
                        {sortedMaterials.map((m) => {
                          const alreadyChosen = m.id !== row.materialId && selectedIds.has(m.id);
                          return (
                            <option key={m.id} value={m.id} disabled={alreadyChosen}>
                              {m.name} ({m.sku})
                              {m.status === 'inactive' ? ' [INACTIVE]' : ''}
                              {alreadyChosen ? ' [Already added]' : ''}
                            </option>
                          );
                        })}
                      </select>
                      {(isInactive || isMissing) && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          {isMissing
                            ? 'Material removed from catalogue.'
                            : 'Material is inactive and cannot be used in an active rule.'}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {mat ? (
                        <div>
                          <div className="font-mono text-[11px] font-semibold text-[#111811]">
                            {mat.sku}
                          </div>
                          <div className="text-[11px] text-[#5c685c] tabular-nums">
                            Stock: {formatPackagingQuantity(mat.currentStock, mat.unit)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#8a968a]">—</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 min-w-[130px]">
                      <input
                        type="number"
                        min={unitMeta?.allowDecimals ? '0.001' : '1'}
                        step={unitMeta?.allowDecimals ? '0.001' : '1'}
                        value={row.quantityPerUnit}
                        disabled={disabled}
                        onChange={(e) =>
                          handleUpdateRow(idx, { quantityPerUnit: e.target.value })
                        }
                        className="w-28 px-2.5 py-2 rounded-lg border border-[#d6ddd6] text-xs font-semibold tabular-nums text-[#111811] focus:outline-none focus:border-[#1b5e20]"
                      />
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-[#4a564a]">
                      {unitMeta ? (
                        <div>
                          <div className="font-medium text-[#111811]">{unitMeta.label}</div>
                          <div className="text-[10px] text-[#5c685c]">
                            {unitMeta.allowDecimals ? 'Allows up to 3 decimals' : 'Whole numbers only'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#8a968a]">Select material</span>
                      )}
                    </td>

                    {!disabled && (
                      <td className="px-2 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1.5 rounded-lg text-[#5c685c] hover:text-red-700 hover:bg-red-50"
                          aria-label="Remove material row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
