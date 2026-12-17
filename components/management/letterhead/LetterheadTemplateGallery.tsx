'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FilePlus2,
  LayoutTemplate,
  PenTool,
  Plus,
  X,
} from 'lucide-react';
import {
  LETTERHEAD_TEMPLATES_META,
  createLetterheadDesignFromTemplate,
} from '@/lib/letterhead-templates';
import {
  LetterheadCompanyInfo,
  LetterheadDesignConfig,
  LetterheadTemplateId,
} from '@/lib/letterhead-types';
import { LetterheadPageCanvas } from './LetterheadPageCanvas';

interface LetterheadTemplateGalleryProps {
  activeTemplateId: LetterheadTemplateId;
  companyDefaults: Partial<LetterheadCompanyInfo>;
  defaultLogoUrl: string;
  onUseTemplate: (design: LetterheadDesignConfig) => void;
  onCustomizeTemplate: (design: LetterheadDesignConfig) => void;
  onStartBlankCanvas: () => void;
}

export function LetterheadTemplateGallery({
  activeTemplateId,
  companyDefaults,
  defaultLogoUrl,
  onUseTemplate,
  onCustomizeTemplate,
  onStartBlankCanvas,
}: LetterheadTemplateGalleryProps) {
  const [previewTemplateId, setPreviewTemplateId] = useState<LetterheadTemplateId | null>(null);

  const templateDesigns = useMemo(
    () =>
      LETTERHEAD_TEMPLATES_META.map((meta) => ({
        meta,
        design: createLetterheadDesignFromTemplate(
          meta.id,
          companyDefaults,
          meta.id === 'luxury-business' ? undefined : defaultLogoUrl
        ),
      })),
    [companyDefaults, defaultLogoUrl]
  );

  const previewItem = useMemo(
    () => templateDesigns.find((t) => t.meta.id === previewTemplateId) || null,
    [previewTemplateId, templateDesigns]
  );

  return (
    <div className="space-y-6">
      {/* Studio Action Header */}
      <div className="rounded-2xl border border-[#E2E8E2] bg-white p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1B5E20]">
            <LayoutTemplate className="w-4 h-4" />
            10 Corporate Stationery Designs + Custom Studio
          </div>
          <h2 className="text-lg font-bold text-[#171C18]">
            Choose a Letterhead Template or Design from Scratch
          </h2>
          <p className="text-sm text-[#4A554A] max-w-2xl">
            Every design renders on calibrated A4 dimensions with authentic HI OPPA / Hanguk Eco Trade
            Lanka credentials. Customize any layout in the designer or jump directly to composing a
            corporate letter.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartBlankCanvas}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E20] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#154A19] transition shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Custom Letterhead (Blank Canvas)
        </button>
      </div>

      {/* 10 Template Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {templateDesigns.map(({ meta, design }) => {
          const isCurrent = design.templateId === activeTemplateId;
          return (
            <div
              key={meta.id}
              className={`rounded-2xl border bg-white p-4 transition flex flex-col justify-between ${
                isCurrent
                  ? 'border-[#1B5E20] ring-2 ring-[#1B5E20]/15 shadow-md'
                  : 'border-[#E2E8E2] hover:border-[#81C784] hover:shadow-sm'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#388E3C]">
                      {meta.categoryTag}
                    </div>
                    <h3 className="text-base font-bold text-[#171C18]">{meta.name}</h3>
                    <p className="text-xs text-[#4A554A]">{meta.subtitle}</p>
                  </div>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#E8F5E9] px-2 py-1 text-[11px] font-semibold text-[#1B5E20]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Active
                    </span>
                  )}
                </div>

                {/* Live A4 Miniature Thumbnail */}
                <div className="relative rounded-xl border border-[#E2E8E2] bg-[#F5F7F5] p-3 flex items-center justify-center overflow-hidden mb-3">
                  <LetterheadPageCanvas
                    design={design}
                    scale={0.31}
                    showBlankSampleBody
                  />
                  <button
                    type="button"
                    onClick={() => setPreviewTemplateId(meta.id)}
                    className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-white/95 border border-[#E2E8E2] px-2.5 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#E8F5E9] hover:text-[#1B5E20] shadow-sm transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                </div>

                <p className="text-xs text-[#4A554A] leading-relaxed mb-4">
                  {meta.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#E2E8E2]">
                <button
                  type="button"
                  onClick={() => onCustomizeTemplate(design)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1B5E20]/30 bg-[#F5F7F5] px-3 py-2 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9] transition"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Customize
                </button>
                <button
                  type="button"
                  onClick={() => onUseTemplate(design)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B5E20] px-3 py-2 text-xs font-semibold text-white hover:bg-[#154A19] transition"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Use Template
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Size Template Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewTemplateId(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[92vh] rounded-2xl bg-white border border-[#E2E8E2] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8E2] bg-[#F5F7F5]">
              <div>
                <h3 className="text-base font-bold text-[#171C18]">
                  {previewItem.meta.name} — A4 Preview
                </h3>
                <p className="text-xs text-[#4A554A]">{previewItem.meta.subtitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCustomizeTemplate(previewItem.design);
                    setPreviewTemplateId(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9]"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Customize Design
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUseTemplate(previewItem.design);
                    setPreviewTemplateId(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#154A19]"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Use This Template
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplateId(null)}
                  className="p-1.5 rounded-lg text-[#4A554A] hover:bg-white"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-auto p-6 bg-[#EBEFE8] flex justify-center">
              <LetterheadPageCanvas
                design={previewItem.design}
                scale={0.78}
                showBlankSampleBody
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
