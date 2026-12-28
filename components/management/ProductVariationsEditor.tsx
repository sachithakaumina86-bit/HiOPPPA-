'use client';

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ProductVariant, ProductVariantAttribute } from '@/lib/types';
import {
  computeAggregateStockFromVariants,
  computeBaseSellingPriceFromVariants,
  validateProductVariations,
  VARIATION_ATTRIBUTE_PRESETS,
} from '@/lib/variations';

interface ProductVariationsEditorProps {
  variationsEnabled: boolean;
  onToggleVariations: (enabled: boolean) => void;
  variants: ProductVariant[];
  onChangeVariants: (next: ProductVariant[]) => void;
  parentSku: string;
  defaultSellingPriceLkr: number;
  defaultStockQuantity: number;
  canViewCost: boolean;
  canEditCost: boolean;
  variantCosts: Record<string, number>;
  onChangeVariantCosts: (next: Record<string, number>) => void;
}

function buildNextVariationSku(parentSku: string, existing: ProductVariant[]): string {
  const base = (parentSku || 'HO-VAR').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '-');
  const used = new Set(
    existing.map((v) => String(v.sku || '').trim().toUpperCase()).filter(Boolean)
  );
  let counter = existing.length + 1;
  while (used.has(`${base}-V${counter}`)) {
    counter += 1;
  }
  return `${base}-V${counter}`;
}

export function ProductVariationsEditor({
  variationsEnabled,
  onToggleVariations,
  variants,
  onChangeVariants,
  parentSku,
  defaultSellingPriceLkr,
  defaultStockQuantity,
  canViewCost,
  canEditCost,
  variantCosts,
  onChangeVariantCosts,
}: ProductVariationsEditorProps) {
  const validation = useMemo(
    () => (variationsEnabled ? validateProductVariations(variants, parentSku) : { valid: true, errors: [] }),
    [parentSku, variationsEnabled, variants]
  );

  const duplicateSkus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of variants) {
      const k = String(v.sku || '').trim().toLowerCase();
      if (!k) continue;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, count] of counts.entries()) {
      if (count > 1) dups.add(k);
    }
    return dups;
  }, [variants]);

  const activeVariants = useMemo(
    () => variants.filter((v) => v.active !== false),
    [variants]
  );
  const aggregateStock = useMemo(
    () => computeAggregateStockFromVariants(variants),
    [variants]
  );
  const priceSummary = useMemo(() => {
    const prices = activeVariants
      .map((v) => Math.round(Number(v.priceLkr) || 0))
      .filter((p) => p > 0);
    if (prices.length === 0) {
      const fallback = computeBaseSellingPriceFromVariants(variants, defaultSellingPriceLkr);
      return { min: fallback, max: fallback };
    }
    return { min: Math.min(...prices), max: Math.max(...prices) };
  }, [activeVariants, defaultSellingPriceLkr, variants]);

  const handleEnable = (nextEnabled: boolean) => {
    if (nextEnabled && variants.length === 0) {
      const firstId = `var-${Date.now().toString(36)}`;
      onChangeVariants([
        {
          id: firstId,
          label: 'Standard Pack',
          sku: buildNextVariationSku(parentSku, []),
          priceLkr: Math.max(1, Math.round(defaultSellingPriceLkr || 1000)),
          stockQuantity: Math.max(0, Math.round(defaultStockQuantity || 0)),
          active: true,
          attributes: [{ name: 'Pack Size', value: 'Standard Pack' }],
        },
      ]);
    } else if (nextEnabled && variants.length > 0) {
      // Ensure existing legacy variant entries have explicit active status & unique SKUs
      const normalized = variants.map((v, idx) => ({
        ...v,
        sku: v.sku?.trim()
          ? v.sku.trim().toUpperCase()
          : `${(parentSku || 'HO').trim().toUpperCase()}-V${idx + 1}`,
        active: v.active !== false,
        stockQuantity: Math.max(0, Math.round(Number(v.stockQuantity) || 0)),
      }));
      onChangeVariants(normalized);
    }
    onToggleVariations(nextEnabled);
  };

  const handleAddVariant = () => {
    const nextId = `var-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextVar: ProductVariant = {
      id: nextId,
      label: `Option ${variants.length + 1}`,
      sku: buildNextVariationSku(parentSku, variants),
      priceLkr: Math.max(1, Math.round(defaultSellingPriceLkr || 1000)),
      stockQuantity: 0,
      active: true,
      attributes: [],
    };
    onChangeVariants([...variants, nextVar]);
  };

  const updateVariantAt = (idx: number, patch: Partial<ProductVariant>) => {
    const next = [...variants];
    next[idx] = { ...next[idx], ...patch };
    onChangeVariants(next);
  };

  const handleAddAttribute = (idx: number, attrName: string) => {
    const target = variants[idx];
    const current = Array.isArray(target.attributes) ? [...target.attributes] : [];
    const normalizedName = attrName.trim();
    if (
      normalizedName &&
      current.some((a) => a.name.trim().toLowerCase() === normalizedName.toLowerCase())
    ) {
      return;
    }
    const nextAttrs: ProductVariantAttribute[] = [
      ...current,
      { name: normalizedName, value: '' },
    ];
    updateVariantAt(idx, { attributes: nextAttrs });
  };

  const handleRemoveVariant = (idx: number) => {
    const removed = variants[idx];
    const next = variants.filter((_, i) => i !== idx);
    onChangeVariants(next);
    if (removed && removed.id in variantCosts) {
      const nextCosts = { ...variantCosts };
      delete nextCosts[removed.id];
      onChangeVariantCosts(nextCosts);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-bold text-[#171c18] uppercase tracking-wider text-[11px]">
            <Layers className="w-3.5 h-3.5 text-[#1b5e20]" />
            <span>Product Variations (Optional Multi-SKU &amp; Attributes)</span>
          </div>
          <p className="text-[11px] text-[#4a554a]">
            Enable variations to manage sizes, weights, pack sizes, or quantities with independent
            prices, SKUs, and stock quantities.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] cursor-pointer select-none font-bold text-[#171c18]">
          <input
            type="checkbox"
            checked={variationsEnabled}
            onChange={(e) => handleEnable(e.target.checked)}
            className="w-4 h-4 accent-[#1b5e20]"
          />
          <span>{variationsEnabled ? 'Variations Enabled' : 'Enable Variations'}</span>
        </label>
      </div>

      {!variationsEnabled ? (
        <div className="bg-white rounded-lg border border-[#e6ebe6] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4a554a]">
          <span>
            Standard single-price product mode is active. Existing non-variation pricing &amp; stock
            apply directly.
          </span>
          <button
            type="button"
            onClick={() => handleEnable(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#1b5e20] text-[#1b5e20] font-bold hover:bg-[#e8f5e9]"
          >
            <Plus className="w-3 h-3" />
            <span>Add Variations</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Aggregate Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-[#e6ebe6] px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-4 text-[11px]">
              <span className="font-bold text-[#171c18]">
                Active Options:{' '}
                <span className="text-[#1b5e20] tabular-nums">
                  {activeVariants.length} / {variants.length}
                </span>
              </span>
              <span className="font-bold text-[#171c18]">
                Total Active Stock:{' '}
                <span className="text-[#1b5e20] tabular-nums">{aggregateStock} units</span>
              </span>
              <span className="font-bold text-[#171c18]">
                Storefront Price:{' '}
                <span className="text-[#1b5e20] tabular-nums">
                  {priceSummary.min === priceSummary.max
                    ? `Rs. ${priceSummary.min.toLocaleString()}`
                    : `Rs. ${priceSummary.min.toLocaleString()} – Rs. ${priceSummary.max.toLocaleString()}`}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddVariant}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Variation</span>
            </button>
          </div>

          {!validation.valid && (
            <div className="rounded-lg border border-[#ba1a1a]/30 bg-[#ffdad6]/50 px-3 py-2 text-[11px] text-[#93000a] space-y-0.5">
              {validation.errors.slice(0, 3).map((err, i) => (
                <div key={i} className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {/* Variation Rows */}
          <div className="space-y-3">
            {variants.map((v, idx) => {
              const isActive = v.active !== false;
              const skuLower = String(v.sku || '').trim().toLowerCase();
              const isDupSku = Boolean(skuLower && duplicateSkus.has(skuLower));
              const costVal = variantCosts[v.id];

              return (
                <div
                  key={v.id}
                  className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                    isActive
                      ? 'bg-white border-[#e6ebe6]'
                      : 'bg-[#f5f7f5] border-[#d8dfd8] opacity-80'
                  }`}
                >
                  {/* Row Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e6ebe6]">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] font-extrabold text-[10px]">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateVariantAt(idx, { active: !isActive })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase ${
                          isActive
                            ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                            : 'bg-white border-[#e6ebe6] text-[#717a6d]'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>Inactive</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveVariant(idx)}
                      disabled={variants.length <= 1}
                      title={
                        variants.length <= 1
                          ? 'At least 1 variation is required when variations are enabled'
                          : 'Remove variation'
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold text-[#ba1a1a] hover:bg-[#ffdad6]/40 disabled:opacity-35"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>

                  {/* Primary Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Variation Label *
                      </label>
                      <input
                        type="text"
                        value={v.label}
                        onChange={(e) => updateVariantAt(idx, { label: e.target.value })}
                        placeholder="e.g. 500g Pack or 4 Sheets (28g × 4)"
                        className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20]"
                      />
                      {v.label.includes(' / ') && (
                        <p className="mt-1 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 leading-snug">
                          Tip: Avoid combining multiple options with &lsquo;/&rsquo; in one label —
                          create a separate variation row for each selectable option so checkout &amp;
                          WhatsApp summaries stay unambiguous.
                        </p>
                      )}
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Variation SKU *
                      </label>
                      <input
                        type="text"
                        value={v.sku || ''}
                        onChange={(e) =>
                          updateVariantAt(idx, { sku: e.target.value.toUpperCase() })
                        }
                        placeholder="e.g. HO-ITEM-500G"
                        className={`w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border font-mono uppercase focus:outline-none ${
                          isDupSku
                            ? 'border-[#ba1a1a] text-[#ba1a1a]'
                            : 'border-[#e6ebe6] focus:border-[#1b5e20]'
                        }`}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Badge (Optional)
                      </label>
                      <input
                        type="text"
                        value={v.badgeText || ''}
                        onChange={(e) => updateVariantAt(idx, { badgeText: e.target.value })}
                        placeholder="e.g. Best Value, Popular"
                        className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20]"
                      />
                    </div>
                  </div>

                  {/* Pricing, Stock & Protected Cost */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Selling Price (LKR) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={v.priceLkr}
                        onChange={(e) =>
                          updateVariantAt(idx, {
                            priceLkr: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-bold tabular-nums focus:outline-none focus:border-[#1b5e20]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Compare Price (LKR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={v.originalPriceLkr ?? ''}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          updateVariantAt(idx, {
                            originalPriceLkr:
                              e.target.value && Number.isFinite(n) && n > 0
                                ? Math.round(n)
                                : undefined,
                          });
                        }}
                        placeholder="Optional"
                        className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums focus:outline-none focus:border-[#1b5e20]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#4a554a] block mb-1">
                        Stock Qty *
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={v.stockQuantity}
                        onChange={(e) =>
                          updateVariantAt(idx, {
                            stockQuantity: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-bold tabular-nums focus:outline-none focus:border-[#1b5e20]"
                      />
                    </div>
                    {canViewCost && (
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#4a554a] flex items-center gap-1 mb-1">
                          <Lock className="w-2.5 h-2.5 text-[#1b5e20]" />
                          <span>Cost Price (Private)</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={!canEditCost}
                          value={costVal ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const nextCosts = { ...variantCosts };
                            if (raw === '') {
                              delete nextCosts[v.id];
                            } else {
                              nextCosts[v.id] = Math.max(0, Math.round(Number(raw) || 0));
                            }
                            onChangeVariantCosts(nextCosts);
                          }}
                          placeholder={canEditCost ? 'Internal LKR cost' : 'Owner only'}
                          title="Stored exclusively in private inventory ledger — never exposed publicly."
                          className="w-full h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums disabled:opacity-60 focus:outline-none focus:border-[#1b5e20]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Attributes Editor */}
                  <div className="pt-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase text-[#4a554a]">
                        Variation Attributes (Weight, Pack Size, Size, Quantity, Custom)
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {VARIATION_ATTRIBUTE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleAddAttribute(idx, preset)}
                            className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] hover:border-[#1b5e20] text-[10px] font-semibold text-[#1b5e20]"
                          >
                            + {preset}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleAddAttribute(idx, '')}
                          className="px-2 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-bold text-[#1b5e20]"
                        >
                          + Custom
                        </button>
                      </div>
                    </div>

                    {(v.attributes || []).length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(v.attributes || []).map((attr, aIdx) => (
                          <div
                            key={aIdx}
                            className="flex items-center gap-1.5 bg-[#f5f7f5] p-1.5 rounded-lg border border-[#e6ebe6]"
                          >
                            <input
                              type="text"
                              value={attr.name}
                              onChange={(e) => {
                                const nextAttrs = [...(v.attributes || [])];
                                nextAttrs[aIdx] = { ...attr, name: e.target.value };
                                updateVariantAt(idx, { attributes: nextAttrs });
                              }}
                              placeholder="Attribute (e.g. Weight)"
                              className="w-28 h-7 px-2 rounded bg-white border border-[#e6ebe6] text-[11px] font-semibold"
                            />
                            <input
                              type="text"
                              value={attr.value}
                              onChange={(e) => {
                                const nextAttrs = [...(v.attributes || [])];
                                nextAttrs[aIdx] = { ...attr, value: e.target.value };
                                updateVariantAt(idx, { attributes: nextAttrs });
                              }}
                              placeholder="Value (e.g. 500g)"
                              className="flex-1 h-7 px-2 rounded bg-white border border-[#e6ebe6] text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextAttrs = (v.attributes || []).filter((_, i) => i !== aIdx);
                                updateVariantAt(idx, { attributes: nextAttrs });
                              }}
                              className="p-1 text-[#ba1a1a] hover:bg-white rounded"
                              title="Remove attribute"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
