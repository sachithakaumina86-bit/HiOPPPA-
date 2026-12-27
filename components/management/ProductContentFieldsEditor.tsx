'use client';

import React from 'react';
import { FileText, Info } from 'lucide-react';
import {
  PRODUCT_CONTENT_FIELD_LIMITS,
  ProductContentDraftValues,
  hasLegacySectionHeadings,
} from '@/lib/product-content';

interface ProductContentFieldsEditorProps {
  values: ProductContentDraftValues;
  onChange: (field: keyof ProductContentDraftValues, value: string) => void;
  shortDescriptionRequired?: boolean;
}

interface FieldConfig {
  key: keyof ProductContentDraftValues;
  label: string;
  helper: string;
  placeholder: string;
  rows: number;
  maxLength: number;
  required?: boolean;
}

export function ProductContentFieldsEditor({
  values,
  onChange,
  shortDescriptionRequired = true,
}: ProductContentFieldsEditorProps) {
  const fields: FieldConfig[] = [
    {
      key: 'shortDescription',
      label: '1. Short Description',
      helper: 'Displayed only in the top Product Summary under the product name and price.',
      placeholder: 'Write a concise 1–2 sentence overview for the top of the product page...',
      rows: 2,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.shortDescription,
      required: shortDescriptionRequired,
    },
    {
      key: 'description',
      label: '2. Product Details & Benefits',
      helper: 'Displayed in the lower Product Details & Benefits tab. Do not repeat the short summary unnecessarily.',
      placeholder: 'Enter the full product description, key features, suitable skin types, and benefits...',
      rows: 5,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.description,
    },
    {
      key: 'howToUse',
      label: '3. How to Use',
      helper: 'Shown in its own How to Use tab. Leave blank to hide the tab.',
      placeholder: 'Step-by-step application instructions or usage guidance...',
      rows: 3,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.howToUse,
    },
    {
      key: 'keyIngredientsText',
      label: '4. Key Ingredients',
      helper: 'Shown in the Key Ingredients tab alongside any structured ingredient items.',
      placeholder: 'List key active ingredients and their functions...',
      rows: 3,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.keyIngredientsText,
    },
    {
      key: 'ingredientScience',
      label: '5. Science / Ingredient Science',
      helper: 'Shown in the Science tab alongside any clinical metrics.',
      placeholder: 'Describe formulation science, dermatological testing, or research notes...',
      rows: 3,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.ingredientScience,
    },
    {
      key: 'importedIngredients',
      label: '6. Imported Ingredients',
      helper: 'Shown in the Imported Ingredients tab. Leave blank to hide the tab.',
      placeholder: 'Detail imported ingredient sourcing, origin countries, or purity notes...',
      rows: 3,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.importedIngredients,
    },
    {
      key: 'shippingInformation',
      label: '7. Shipping Information',
      helper: 'Shown in the Shipping Information tab for product-specific dispatch or handling details.',
      placeholder: 'Enter dispatch timing, fragile packaging notes, or delivery conditions...',
      rows: 2,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.shippingInformation,
    },
    {
      key: 'importantInformation',
      label: '8. Important Information / Warnings',
      helper: 'Shown in the Important Information tab for precautions, storage advice, or warnings.',
      placeholder: 'Enter allergy precautions, patch-test reminders, or storage instructions...',
      rows: 2,
      maxLength: PRODUCT_CONTENT_FIELD_LIMITS.importantInformation,
    },
  ];

  const showLegacyNotice = hasLegacySectionHeadings(values.description);

  return (
    <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-[#e6ebe6] pb-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#e8f5e9] border border-[#c8e6c9] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-[#1b5e20]" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#171c18]">
              Product Content &amp; Information
            </h4>
            <p className="text-[11px] text-[#4a554a] mt-0.5 leading-relaxed">
              Each field maps to its own storefront section. Empty optional tabs are automatically hidden.
            </p>
          </div>
        </div>
      </div>

      {showLegacyNotice && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#eef5ef] border border-[#cfe0d1] text-[11px] text-[#2e4a31] leading-relaxed">
          <Info className="w-4 h-4 text-[#1b5e20] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Legacy section headings detected: </span>
            Your existing Product Details &amp; Benefits text is preserved intact and automatically
            organized on the storefront. Filling any dedicated field below will override only that
            tab without deleting the original description.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4">
        {fields.map((field) => {
          const currentVal = values[field.key] || '';
          return (
            <div key={field.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#171c18] flex items-center gap-1.5">
                  <span>{field.label}</span>
                  {field.required ? (
                    <span className="text-[#b71c1c]">*</span>
                  ) : (
                    <span className="text-[10px] font-medium text-[#5c685c] uppercase tracking-wide">
                      Optional
                    </span>
                  )}
                </label>
                <span className="text-[10px] text-[#5c685c] tabular-nums">
                  {currentVal.length}/{field.maxLength}
                </span>
              </div>
              <textarea
                required={field.required}
                rows={field.rows}
                maxLength={field.maxLength}
                value={currentVal}
                placeholder={field.placeholder}
                onChange={(e) => onChange(field.key, e.target.value)}
                className="w-full p-2.5 text-xs leading-relaxed rounded-lg bg-white border border-[#dce3dc] text-[#171c18] placeholder:text-[#7c877c] focus:outline-none focus:border-[#1b5e20] focus:ring-1 focus:ring-[#1b5e20]/20 resize-y"
              />
              <p className="text-[10px] text-[#5c685c] leading-snug">{field.helper}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
