'use client';

import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Box,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Grid3X3,
  ImagePlus,
  Layers,
  Lock,
  Palette,
  Printer,
  Redo2,
  RotateCcw,
  Ruler,
  Shapes,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import { ASSETS } from '@/lib/catalog';
import { downloadBlankLetterheadPdf } from '@/lib/letterhead-pdf';
import {
  LETTERHEAD_COLOR_PRESETS,
  LETTERHEAD_FONT_OPTIONS,
} from '@/lib/letterhead-templates';
import {
  CornerPosition,
  CustomElementKind,
  LetterheadColorPalette,
  LetterheadCustomElement,
  LetterheadDesignConfig,
  LetterheadFontFamily,
  LetterheadIconName,
  SelectedCanvasTarget,
} from '@/lib/letterhead-types';
import { LetterheadPageCanvas } from './LetterheadPageCanvas';

type DesignerSectionTab =
  | 'logo'
  | 'company'
  | 'colors'
  | 'headerFooter'
  | 'typography'
  | 'layout'
  | 'elements';

interface LetterheadDesignerWorkspaceProps {
  design: LetterheadDesignConfig;
  canUndo: boolean;
  canRedo: boolean;
  onChangeDesign: (next: LetterheadDesignConfig) => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetDesign: () => void;
  onOpenInLetterEditor: () => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

function readCompressedImageFile(
  file: File,
  maxDim = 720
): Promise<{ dataUrl: string; aspectRatio: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: img.naturalWidth / Math.max(1, img.naturalHeight),
        });
      };
      img.onerror = () => reject(new Error('Unsupported image format'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function LetterheadDesignerWorkspace({
  design,
  canUndo,
  canRedo,
  onChangeDesign,
  onUndo,
  onRedo,
  onResetDesign,
  onOpenInLetterEditor,
  onNotify,
}: LetterheadDesignerWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<DesignerSectionTab>('colors');
  const [selectedTarget, setSelectedTarget] = useState<SelectedCanvasTarget>({ kind: 'logo' });
  const [zoom, setZoom] = useState<number>(0.68);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [showSampleBody, setShowSampleBody] = useState<boolean>(true);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const elementImgInputRef = useRef<HTMLInputElement | null>(null);

  const updateColors = (patch: Partial<LetterheadColorPalette>) => {
    const mergedColors = { ...design.colors, ...patch };
    onChangeDesign({
      ...design,
      colors: mergedColors,
    });
  };

  const applyColorPreset = (presetColors: Partial<LetterheadColorPalette>) => {
    const nextColors = { ...design.colors, ...presetColors };
    // Sync non-text geometric shapes that previously used primary/secondary palette colors
    const prevPrimary = design.colors.shapePrimary.toLowerCase();
    const prevSecondary = design.colors.shapeSecondary.toLowerCase();
    const updatedElements = design.elements.map((el) => {
      const c = el.color.toLowerCase();
      if (c === prevPrimary && presetColors.shapePrimary) {
        return { ...el, color: presetColors.shapePrimary };
      }
      if (c === prevSecondary && presetColors.shapeSecondary) {
        return { ...el, color: presetColors.shapeSecondary };
      }
      return el;
    });
    onChangeDesign({
      ...design,
      colors: nextColors,
      elements: updatedElements,
    });
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl, aspectRatio } = await readCompressedImageFile(file, 640);
      const nextH = design.logo.aspectLocked
        ? Math.round((design.logo.wMm / Math.max(0.2, aspectRatio)) * 2) / 2
        : design.logo.hMm;
      onChangeDesign({
        ...design,
        logo: {
          ...design.logo,
          visible: true,
          url: dataUrl,
          naturalAspectRatio: aspectRatio,
          hMm: Math.max(6, Math.min(60, nextH)),
        },
      });
      onNotify('success', 'Logo image updated with preserved aspect ratio.');
    } catch {
      onNotify('error', 'Unable to process uploaded logo image.');
    }
  };

  const handleUploadElementImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl, aspectRatio } = await readCompressedImageFile(file, 680);
      const wMm = 28;
      const hMm = Math.max(8, Math.round((wMm / Math.max(0.2, aspectRatio)) * 2) / 2);
      const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const newEl: LetterheadCustomElement = {
        id,
        kind: 'image',
        label: file.name.slice(0, 32) || 'Custom Image',
        xMm: 24,
        yMm: 52,
        wMm,
        hMm,
        rotationDeg: 0,
        color: design.colors.primary,
        opacity: 1,
        visible: true,
        zIndex: (design.elements.length || 0) + 2,
        imageDataUrl: dataUrl,
      };
      onChangeDesign({ ...design, elements: [...design.elements, newEl] });
      setSelectedTarget({ kind: 'element', id });
      onNotify('success', 'Image added to canvas.');
    } catch {
      onNotify('error', 'Unable to process uploaded image.');
    }
  };

  const addElement = (kind: CustomElementKind) => {
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const maxZ = design.elements.reduce((m, el) => Math.max(m, el.zIndex), 2);
    let newEl: LetterheadCustomElement = {
      id,
      kind,
      label: `Custom ${kind}`,
      xMm: 20,
      yMm: 50,
      wMm: 36,
      hMm: 14,
      rotationDeg: 0,
      color: design.colors.shapePrimary,
      opacity: 1,
      visible: true,
      zIndex: maxZ + 1,
    };

    if (kind === 'line') {
      newEl = {
        ...newEl,
        label: 'Horizontal Line',
        xMm: 20,
        yMm: 46,
        wMm: 170,
        hMm: 2,
        lineThicknessMm: 0.6,
        color: design.colors.divider,
      };
    } else if (kind === 'border-box') {
      newEl = {
        ...newEl,
        label: 'Outline Frame Box',
        xMm: 16,
        yMm: 10,
        wMm: 178,
        hMm: 30,
        lineThicknessMm: 0.5,
        color: design.colors.border,
      };
    } else if (kind === 'triangle' || kind === 'corner-accent') {
      newEl = {
        ...newEl,
        label: kind === 'corner-accent' ? 'Corner Accent' : 'Triangle',
        xMm: 165,
        yMm: 0,
        wMm: 45,
        hMm: 28,
        cornerPosition: 'top-right',
        color: design.colors.shapeSecondary,
      };
    } else if (kind === 'diagonal-stripe') {
      newEl = {
        ...newEl,
        label: 'Diagonal Stripe',
        xMm: 138,
        yMm: 0,
        wMm: 24,
        hMm: 18,
        color: design.colors.accent,
      };
    } else if (kind === 'text') {
      newEl = {
        ...newEl,
        label: 'Text Label',
        xMm: 20,
        yMm: 36,
        wMm: 70,
        hMm: 8,
        text: 'OFFICIAL STATIONERY',
        fontSizePt: 9,
        fontWeight: 700,
        fontFamily: design.typography.headingFont,
        textAlign: 'left',
        color: design.colors.primary,
      };
    } else if (kind === 'icon') {
      newEl = {
        ...newEl,
        label: 'Badge Icon',
        xMm: 98,
        yMm: 14,
        wMm: 10,
        hMm: 10,
        iconName: 'award',
        color: design.colors.accent,
      };
    }

    onChangeDesign({ ...design, elements: [...design.elements, newEl] });
    setSelectedTarget({ kind: 'element', id });
  };

  const selectedElement =
    selectedTarget?.kind === 'element'
      ? design.elements.find((e) => e.id === selectedTarget.id) || null
      : null;

  const updateSelectedElement = (patch: Partial<LetterheadCustomElement>) => {
    if (!selectedElement) return;
    onChangeDesign({
      ...design,
      elements: design.elements.map((e) =>
        e.id === selectedElement.id ? { ...e, ...patch } : e
      ),
    });
  };

  const duplicateSelectedElement = () => {
    if (!selectedElement) return;
    const copyId = `el_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const copy: LetterheadCustomElement = {
      ...selectedElement,
      id: copyId,
      label: `${selectedElement.label} (Copy)`,
      xMm: Math.min(180, selectedElement.xMm + 6),
      yMm: Math.min(275, selectedElement.yMm + 6),
      zIndex: selectedElement.zIndex + 1,
    };
    onChangeDesign({ ...design, elements: [...design.elements, copy] });
    setSelectedTarget({ kind: 'element', id: copyId });
  };

  const deleteSelectedElement = () => {
    if (!selectedElement) return;
    onChangeDesign({
      ...design,
      elements: design.elements.filter((e) => e.id !== selectedElement.id),
    });
    setSelectedTarget(null);
  };

  const handleDownloadBlankPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadBlankLetterheadPdf(design);
      onNotify('success', 'Blank A4 letterhead PDF downloaded.');
    } catch {
      onNotify('error', 'Failed to generate blank letterhead PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintBlank = () => {
    window.print();
  };

  const sectionButtons: Array<{
    id: DesignerSectionTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'colors', label: 'Colors', icon: Palette },
    { id: 'logo', label: 'Logo', icon: ImagePlus },
    { id: 'company', label: 'Company', icon: Layers },
    { id: 'headerFooter', label: 'Hdr / Ftr', icon: Sliders },
    { id: 'typography', label: 'Fonts', icon: Type },
    { id: 'layout', label: 'Margins', icon: Ruler },
    { id: 'elements', label: 'Shapes', icon: Shapes },
  ];

  return (
    <div className="space-y-4">
      {/* Studio Info + Primary Actions Bar */}
      <div className="rounded-2xl border border-[#E2E8E2] bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8F5E9] px-2.5 py-1 text-xs font-semibold text-[#1B5E20]">
            <Sparkles className="w-3.5 h-3.5" />
            {design.templateName}
          </span>
          <span className="text-xs text-[#4A554A]">
            Temporary design studio — click &amp; drag any element on the A4 sheet.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#F5F7F5] disabled:opacity-40"
            title="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#F5F7F5] disabled:opacity-40"
            title="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
            Redo
          </button>
          <button
            type="button"
            onClick={onResetDesign}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A554A] hover:bg-[#F5F7F5]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handlePrintBlank}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20]/30 bg-[#F5F7F5] px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9]"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Blank
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleDownloadBlankPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPdf ? 'Exporting PDF...' : 'Download Blank Letterhead PDF'}
          </button>
          <button
            type="button"
            onClick={onOpenInLetterEditor}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#154A19] shadow-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            Write Letter on This Design
          </button>
        </div>
      </div>

      {/* 3-Column Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT CONTROLS */}
        <div className="xl:col-span-4 rounded-2xl border border-[#E2E8E2] bg-white overflow-hidden">
          <div className="grid grid-cols-4 sm:grid-cols-7 xl:grid-cols-4 gap-1 p-2 bg-[#F5F7F5] border-b border-[#E2E8E2]">
            {sectionButtons.map((btn) => {
              const Icon = btn.icon;
              const active = activeTab === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setActiveTab(btn.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 px-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#1B5E20] text-white shadow-xs'
                      : 'text-[#4A554A] hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 max-h-[680px] overflow-y-auto space-y-4">
            {/* COLORS PANEL */}
            {activeTab === 'colors' && (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20] mb-2">
                    One-Click Corporate Color Presets
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {LETTERHEAD_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyColorPreset(preset.colors)}
                        className="flex items-center gap-2 rounded-xl border border-[#E2E8E2] p-2 text-left hover:border-[#1B5E20] transition"
                      >
                        <div className="flex -space-x-1 shrink-0">
                          <span
                            className="w-4 h-4 rounded-full border border-white"
                            style={{ backgroundColor: preset.colors.primary }}
                          />
                          <span
                            className="w-4 h-4 rounded-full border border-white"
                            style={{ backgroundColor: preset.colors.secondary }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-[#171C18] truncate">
                          {preset.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[#E2E8E2] pt-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20] mb-2">
                    Custom HEX Color Slots
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        ['primary', 'Primary Brand'],
                        ['secondary', 'Secondary'],
                        ['accent', 'Accent'],
                        ['headerBg', 'Header BG'],
                        ['footerBg', 'Footer BG'],
                        ['shapePrimary', 'Shapes 1'],
                        ['shapeSecondary', 'Shapes 2'],
                        ['border', 'Borders'],
                        ['divider', 'Dividers'],
                        ['contactIcon', 'Icons'],
                        ['companyText', 'Company Name'],
                        ['bodyText', 'Body Text'],
                        ['mutedText', 'Muted Text'],
                        ['pageBg', 'Paper BG'],
                      ] as Array<[keyof LetterheadColorPalette, string]>
                    ).map(([key, label]) => (
                      <label key={key} className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#4A554A]">{label}</span>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#E2E8E2] px-2 py-1 bg-[#F5F7F5]">
                          <input
                            type="color"
                            value={design.colors[key] || '#1B5E20'}
                            onChange={(e) => updateColors({ [key]: e.target.value })}
                            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <input
                            type="text"
                            value={design.colors[key]}
                            onChange={(e) => updateColors({ [key]: e.target.value })}
                            className="w-full text-[11px] font-mono bg-transparent text-[#171C18] focus:outline-none"
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* LOGO PANEL */}
            {activeTab === 'logo' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                    Logo Visibility &amp; Asset
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        logo: { ...design.logo, visible: !design.logo.visible },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8E2] px-2.5 py-1 text-xs font-semibold"
                  >
                    {design.logo.visible ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[#1B5E20]" /> Shown
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-[#4A554A]" /> Hidden
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        logo: {
                          ...design.logo,
                          visible: true,
                          url: ASSETS.hiOppaLogo,
                          naturalAspectRatio: 1,
                        },
                      })
                    }
                    className="rounded-xl border border-[#E2E8E2] p-2 text-xs font-semibold hover:border-[#1B5E20]"
                  >
                    Use HI OPPA Logo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        logo: {
                          ...design.logo,
                          visible: true,
                          url: ASSETS.hetlLogo,
                          naturalAspectRatio: 1,
                        },
                      })
                    }
                    className="rounded-xl border border-[#E2E8E2] p-2 text-xs font-semibold hover:border-[#1B5E20]"
                  >
                    Use HETL Crest
                  </button>
                </div>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#1B5E20]/50 bg-[#F5F7F5] py-2.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9]"
                >
                  <ImagePlus className="w-4 h-4" />
                  Upload Custom Logo (PNG / JPG / SVG)
                </button>

                <div className="flex items-center justify-between rounded-xl border border-[#E2E8E2] p-2.5">
                  <span className="text-xs font-semibold text-[#171C18]">Lock Aspect Ratio</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        logo: { ...design.logo, aspectLocked: !design.logo.aspectLocked },
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B5E20]"
                  >
                    {design.logo.aspectLocked ? (
                      <>
                        <Lock className="w-3.5 h-3.5" /> Locked
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" /> Free
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ['xMm', 'X (mm)', 0, 195],
                      ['yMm', 'Y (mm)', 0, 260],
                      ['wMm', 'Width (mm)', 6, 90],
                      ['hMm', 'Height (mm)', 6, 70],
                    ] as const
                  ).map(([field, label, min, max]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-[11px] font-medium text-[#4A554A]">{label}</span>
                      <input
                        type="number"
                        step="0.5"
                        min={min}
                        max={max}
                        value={design.logo[field]}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          if (field === 'wMm' && design.logo.aspectLocked) {
                            const ratio = design.logo.naturalAspectRatio || 1;
                            onChangeDesign({
                              ...design,
                              logo: {
                                ...design.logo,
                                wMm: val,
                                hMm: Math.round((val / ratio) * 2) / 2,
                              },
                            });
                          } else {
                            onChangeDesign({
                              ...design,
                              logo: { ...design.logo, [field]: val },
                            });
                          }
                        }}
                        className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1.5 text-xs text-[#171C18]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* COMPANY INFO PANEL */}
            {activeTab === 'company' && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                  Editable Company Credentials
                </h4>
                {(
                  [
                    ['brandName', 'Brand Name'],
                    ['legalName', 'Legal Company Name'],
                    ['tagline', 'Tagline'],
                    ['description', 'Sub-Description'],
                    ['registrationNo', 'Registration Number'],
                    ['address', 'Address'],
                    ['phone', 'Primary Phone / WhatsApp'],
                    ['secondaryPhone', 'Secondary Phone'],
                    ['email', 'Email Address'],
                    ['website', 'Website URL (Optional)'],
                    ['socialLinksText', 'Social Media Handles'],
                    ['extraContactInfo', 'Extra Office Info'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#4A554A]">{label}</span>
                    <input
                      type="text"
                      value={design.company[key]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          company: { ...design.company, [key]: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1.5 text-xs text-[#171C18]"
                    />
                  </label>
                ))}

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E2E8E2]">
                  {(
                    [
                      ['showLegalName', 'Show Legal Name'],
                      ['showTagline', 'Show Tagline'],
                      ['showDescription', 'Show Description'],
                      ['showRegNo', 'Show Reg No'],
                    ] as const
                  ).map(([flag, lbl]) => (
                    <label key={flag} className="flex items-center gap-2 text-xs text-[#171C18]">
                      <input
                        type="checkbox"
                        checked={design.companyBlock[flag]}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            companyBlock: { ...design.companyBlock, [flag]: e.target.checked },
                          })
                        }
                        className="rounded border-[#C0C9BB] text-[#1B5E20]"
                      />
                      {lbl}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* HEADER & FOOTER DESIGNER */}
            {activeTab === 'headerFooter' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                    Header Divider &amp; Contact Style
                  </h4>
                  <label className="flex items-center justify-between text-xs">
                    <span>Show Header Divider Line</span>
                    <input
                      type="checkbox"
                      checked={design.layout.headerDivider.visible}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          layout: {
                            ...design.layout,
                            headerDivider: {
                              ...design.layout.headerDivider,
                              visible: e.target.checked,
                            },
                          },
                        })
                      }
                    />
                  </label>

                  {design.layout.headerDivider.visible && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#4A554A]">Divider Y (mm)</span>
                        <input
                          type="number"
                          step="0.5"
                          value={design.layout.headerDivider.yMm}
                          onChange={(e) =>
                            onChangeDesign({
                              ...design,
                              layout: {
                                ...design.layout,
                                headerDivider: {
                                  ...design.layout.headerDivider,
                                  yMm: Number(e.target.value) || 40,
                                },
                              },
                            })
                          }
                          className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#4A554A]">Line Style</span>
                        <select
                          value={design.layout.headerDivider.style}
                          onChange={(e) =>
                            onChangeDesign({
                              ...design,
                              layout: {
                                ...design.layout,
                                headerDivider: {
                                  ...design.layout.headerDivider,
                                  style: e.target.value as 'solid' | 'double' | 'dashed',
                                },
                              },
                            })
                          }
                          className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                        >
                          <option value="solid">Solid</option>
                          <option value="double">Double</option>
                          <option value="dashed">Dashed</option>
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[#4A554A]">Contact Layout</span>
                      <select
                        value={design.contactBlock.layout}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            contactBlock: {
                              ...design.contactBlock,
                              layout: e.target.value as 'stacked' | 'inline' | 'two-column',
                            },
                          })
                        }
                        className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                      >
                        <option value="stacked">Stacked</option>
                        <option value="inline">Inline Strip</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs pt-5">
                      <input
                        type="checkbox"
                        checked={design.contactBlock.showIcons}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            contactBlock: {
                              ...design.contactBlock,
                              showIcons: e.target.checked,
                            },
                          })
                        }
                      />
                      Contact Icons
                    </label>
                  </div>
                </div>

                <div className="border-t border-[#E2E8E2] pt-3 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                    Footer Configuration
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['visible', 'Show Footer'],
                        ['showAddress', 'Address'],
                        ['showContact', 'Phone / Email'],
                        ['showWebsite', 'Website'],
                        ['showSocial', 'Social Handles'],
                        ['showRegNo', 'Reg Number'],
                      ] as const
                    ).map(([flag, label]) => (
                      <label key={flag} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={design.footerBlock[flag]}
                          onChange={(e) =>
                            onChangeDesign({
                              ...design,
                              footerBlock: {
                                ...design.footerBlock,
                                [flag]: e.target.checked,
                              },
                            })
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs pt-1">
                    <input
                      type="checkbox"
                      checked={design.layout.showPageNumbers}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          layout: { ...design.layout, showPageNumbers: e.target.checked },
                        })
                      }
                    />
                    Show Page X of Y Numbers
                  </label>
                  <label className="block space-y-1 pt-1">
                    <span className="text-[11px] text-[#4A554A]">Custom Footer Note</span>
                    <input
                      type="text"
                      value={design.footerBlock.customFooterNote}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          footerBlock: {
                            ...design.footerBlock,
                            customFooterNote: e.target.value,
                          },
                        })
                      }
                      placeholder="e.g. Official Corporate Correspondence"
                      className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* TYPOGRAPHY PANEL */}
            {activeTab === 'typography' && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                  English &amp; Sinhala Unicode Typography
                </h4>
                {(
                  [
                    ['companyFont', 'Company Name Font'],
                    ['headingFont', 'Heading & Subject Font'],
                    ['bodyFont', 'Letter Body Font (Sinhala Supported)'],
                    ['contactFont', 'Header/Footer Metadata Font'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#4A554A]">{label}</span>
                    <select
                      value={design.typography[key]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          typography: {
                            ...design.typography,
                            [key]: e.target.value as LetterheadFontFamily,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1.5 text-xs"
                    >
                      {LETTERHEAD_FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label} — {f.scriptSupport}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E2E8E2]">
                  {(
                    [
                      ['companySizePt', 'Company Pt', 10, 32],
                      ['legalSizePt', 'Legal Pt', 6, 14],
                      ['contactSizePt', 'Contact Pt', 6, 13],
                      ['bodySizePt', 'Body Pt', 8, 15],
                      ['lineHeight', 'Line Height', 1.1, 2.2],
                      ['letterSpacingPx', 'Tracking Px', 0, 4],
                    ] as const
                  ).map(([field, label, min, max]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-[11px] text-[#4A554A]">{label}</span>
                      <input
                        type="number"
                        step={field === 'lineHeight' ? '0.05' : '0.5'}
                        min={min}
                        max={max}
                        value={design.typography[field]}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            typography: {
                              ...design.typography,
                              [field]: Number(e.target.value) || min,
                            },
                          })
                        }
                        className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1 text-xs"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* LAYOUT, MARGINS, BORDER & WATERMARK */}
            {activeTab === 'layout' && (
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                  Calibrated A4 Content Margins (mm)
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ['contentStartYmm', 'Body Start Y (mm)', 25, 110],
                      ['marginLeftMm', 'Left Margin (mm)', 8, 40],
                      ['marginRightMm', 'Right Margin (mm)', 8, 40],
                      ['footerHeightMm', 'Footer Reserve (mm)', 10, 45],
                    ] as const
                  ).map(([field, label, min, max]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-[11px] text-[#4A554A]">{label}</span>
                      <input
                        type="number"
                        min={min}
                        max={max}
                        value={design.layout[field]}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            layout: {
                              ...design.layout,
                              [field]: Math.max(min, Math.min(max, Number(e.target.value) || min)),
                            },
                          })
                        }
                        className="w-full rounded-lg border border-[#E2E8E2] px-2.5 py-1 text-xs"
                      />
                    </label>
                  ))}
                </div>

                <div className="border-t border-[#E2E8E2] pt-3 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold">
                    <span>Outer Page Border Frame</span>
                    <input
                      type="checkbox"
                      checked={design.layout.pageBorder.enabled}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          layout: {
                            ...design.layout,
                            pageBorder: {
                              ...design.layout.pageBorder,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                    />
                  </label>
                  {design.layout.pageBorder.enabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#4A554A]">Inset (mm)</span>
                        <input
                          type="number"
                          min={3}
                          max={20}
                          value={design.layout.pageBorder.insetMm}
                          onChange={(e) =>
                            onChangeDesign({
                              ...design,
                              layout: {
                                ...design.layout,
                                pageBorder: {
                                  ...design.layout.pageBorder,
                                  insetMm: Number(e.target.value) || 8,
                                },
                              },
                            })
                          }
                          className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs pt-5">
                        <input
                          type="checkbox"
                          checked={design.layout.pageBorder.doubleFrame}
                          onChange={(e) =>
                            onChangeDesign({
                              ...design,
                              layout: {
                                ...design.layout,
                                pageBorder: {
                                  ...design.layout.pageBorder,
                                  doubleFrame: e.target.checked,
                                },
                              },
                            })
                          }
                        />
                        Double Frame
                      </label>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#E2E8E2] pt-3 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold">
                    <span>Diagonal Paper Watermark</span>
                    <input
                      type="checkbox"
                      checked={design.layout.watermark.enabled}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          layout: {
                            ...design.layout,
                            watermark: {
                              ...design.layout.watermark,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                    />
                  </label>
                  {design.layout.watermark.enabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={design.layout.watermark.text}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            layout: {
                              ...design.layout,
                              watermark: {
                                ...design.layout.watermark,
                                text: e.target.value,
                              },
                            },
                          })
                        }
                        placeholder="HI OPPA"
                        className="rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min={0.02}
                        max={0.2}
                        value={design.layout.watermark.opacity}
                        onChange={(e) =>
                          onChangeDesign({
                            ...design,
                            layout: {
                              ...design.layout,
                              watermark: {
                                ...design.layout.watermark,
                                opacity: Number(e.target.value) || 0.05,
                              },
                            },
                          })
                        }
                        className="rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CUSTOM ELEMENTS & SHAPES PANEL */}
            {activeTab === 'elements' && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                  Add Custom Shapes &amp; Design Layers
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => addElement('rect')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Rectangle / Bar
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('corner-accent')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Corner Triangle
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('diagonal-stripe')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Diagonal Ribbon
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('line')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Divider Line
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('border-box')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Border Frame
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('text')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Custom Text Box
                  </button>
                  <button
                    type="button"
                    onClick={() => addElement('icon')}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Vector Icon
                  </button>
                  <button
                    type="button"
                    onClick={() => elementImgInputRef.current?.click()}
                    className="rounded-xl border border-[#E2E8E2] py-2 px-2.5 text-xs font-semibold hover:border-[#1B5E20] text-left"
                  >
                    + Upload Image
                  </button>
                </div>
                <input
                  ref={elementImgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadElementImage}
                  className="hidden"
                />

                <div className="border-t border-[#E2E8E2] pt-3">
                  <h5 className="text-[11px] font-bold uppercase tracking-wider text-[#4A554A] mb-2">
                    Layers ({design.elements.length})
                  </h5>
                  {design.elements.length === 0 ? (
                    <p className="text-xs text-[#4A554A]">
                      No custom shapes yet. Add shapes above to compose from scratch.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {design.elements.map((el) => {
                        const active =
                          selectedTarget?.kind === 'element' && selectedTarget.id === el.id;
                        return (
                          <div
                            key={el.id}
                            onClick={() => setSelectedTarget({ kind: 'element', id: el.id })}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 cursor-pointer text-xs ${
                              active
                                ? 'border-[#1B5E20] bg-[#E8F5E9] font-semibold text-[#1B5E20]'
                                : 'border-[#E2E8E2] hover:bg-[#F5F7F5]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3 h-3 rounded-sm shrink-0 border border-black/15"
                                style={{ backgroundColor: el.color }}
                              />
                              <span className="truncate">{el.label}</span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeDesign({
                                  ...design,
                                  elements: design.elements.map((item) =>
                                    item.id === el.id ? { ...item, visible: !item.visible } : item
                                  ),
                                });
                              }}
                              className="p-1 text-[#4A554A] hover:text-[#171C18]"
                            >
                              {el.visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CENTER LIVE A4 INTERACTIVE WORKSPACE */}
        <div className="xl:col-span-5 space-y-2.5">
          <div className="rounded-xl border border-[#E2E8E2] bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  showGrid ? 'bg-[#E8F5E9] text-[#1B5E20]' : 'text-[#4A554A] hover:bg-[#F5F7F5]'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setShowGuides((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  showGuides ? 'bg-[#E8F5E9] text-[#1B5E20]' : 'text-[#4A554A] hover:bg-[#F5F7F5]'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                Margins
              </button>
              <button
                type="button"
                onClick={() => setShowSampleBody((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  showSampleBody
                    ? 'bg-[#E8F5E9] text-[#1B5E20]'
                    : 'text-[#4A554A] hover:bg-[#F5F7F5]'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                Guide Text
              </button>
            </div>

            <div className="flex items-center gap-1 text-xs">
              <span className="text-[#4A554A] mr-1">Zoom:</span>
              {[0.52, 0.68, 0.82].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`rounded-lg px-2 py-0.5 font-semibold ${
                    zoom === z ? 'bg-[#1B5E20] text-white' : 'bg-[#F5F7F5] text-[#4A554A]'
                  }`}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8E2] bg-[#EBEFE8] p-4 overflow-auto flex justify-center min-h-[620px]">
            <LetterheadPageCanvas
              design={design}
              scale={zoom}
              interactive
              showGrid={showGrid}
              showGuides={showGuides}
              selectedTarget={selectedTarget}
              onSelectTarget={setSelectedTarget}
              onDesignChange={onChangeDesign}
              showBlankSampleBody={showSampleBody}
            />
          </div>
        </div>

        {/* RIGHT INSPECTOR PANEL */}
        <div className="xl:col-span-3 rounded-2xl border border-[#E2E8E2] bg-white p-4 space-y-4">
          <div className="border-b border-[#E2E8E2] pb-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E20]">
              Element Inspector
            </div>
            <p className="text-xs text-[#4A554A]">
              Click Logo, Company, Contact, Footer, or any shape on the sheet to edit coordinates.
            </p>
          </div>

          {/* Quick Target Switcher */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['logo', 'Logo'],
                ['company', 'Brand'],
                ['contact', 'Contact'],
                ['footer', 'Footer'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSelectedTarget({ kind: k })}
                className={`rounded-lg py-1.5 text-[11px] font-semibold ${
                  selectedTarget?.kind === k
                    ? 'bg-[#1B5E20] text-white'
                    : 'bg-[#F5F7F5] text-[#4A554A]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {!selectedTarget && (
            <p className="text-xs text-[#4A554A] py-6 text-center">
              Select an object on the A4 sheet to adjust exact millimeter coordinates.
            </p>
          )}

          {selectedTarget?.kind === 'logo' && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#171C18]">Logo Block</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['xMm', 'X (mm)'],
                    ['yMm', 'Y (mm)'],
                    ['wMm', 'Width (mm)'],
                    ['hMm', 'Height (mm)'],
                  ] as const
                ).map(([f, lbl]) => (
                  <label key={f} className="space-y-1">
                    <span className="text-[11px] text-[#4A554A]">{lbl}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={design.logo[f]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          logo: { ...design.logo, [f]: Number(e.target.value) || 0 },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {selectedTarget?.kind === 'company' && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#171C18]">Company Identity Block</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['xMm', 'X (mm)'],
                    ['yMm', 'Y (mm)'],
                    ['wMm', 'Width (mm)'],
                  ] as const
                ).map(([f, lbl]) => (
                  <label key={f} className="space-y-1">
                    <span className="text-[11px] text-[#4A554A]">{lbl}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={design.companyBlock[f]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          companyBlock: {
                            ...design.companyBlock,
                            [f]: Number(e.target.value) || 0,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>
              <div className="flex gap-1">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        companyBlock: { ...design.companyBlock, align: al },
                      })
                    }
                    className={`flex-1 rounded-lg py-1.5 flex justify-center ${
                      design.companyBlock.align === al
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#F5F7F5] text-[#4A554A]'
                    }`}
                  >
                    {al === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : al === 'center' ? (
                      <AlignCenter className="w-3.5 h-3.5" />
                    ) : (
                      <AlignRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedTarget?.kind === 'contact' && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#171C18]">Contact Block</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['xMm', 'X (mm)'],
                    ['yMm', 'Y (mm)'],
                    ['wMm', 'Width (mm)'],
                  ] as const
                ).map(([f, lbl]) => (
                  <label key={f} className="space-y-1">
                    <span className="text-[11px] text-[#4A554A]">{lbl}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={design.contactBlock[f]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          contactBlock: {
                            ...design.contactBlock,
                            [f]: Number(e.target.value) || 0,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>
              <div className="flex gap-1">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        contactBlock: { ...design.contactBlock, align: al },
                      })
                    }
                    className={`flex-1 rounded-lg py-1.5 flex justify-center ${
                      design.contactBlock.align === al
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#F5F7F5] text-[#4A554A]'
                    }`}
                  >
                    {al === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : al === 'center' ? (
                      <AlignCenter className="w-3.5 h-3.5" />
                    ) : (
                      <AlignRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedTarget?.kind === 'footer' && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#171C18]">Footer Block</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['xMm', 'X (mm)'],
                    ['yMm', 'Y (mm)'],
                    ['wMm', 'Width (mm)'],
                  ] as const
                ).map(([f, lbl]) => (
                  <label key={f} className="space-y-1">
                    <span className="text-[11px] text-[#4A554A]">{lbl}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={design.footerBlock[f]}
                      onChange={(e) =>
                        onChangeDesign({
                          ...design,
                          footerBlock: {
                            ...design.footerBlock,
                            [f]: Number(e.target.value) || 0,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>
              <div className="flex gap-1">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      onChangeDesign({
                        ...design,
                        footerBlock: { ...design.footerBlock, align: al },
                      })
                    }
                    className={`flex-1 rounded-lg py-1.5 flex justify-center ${
                      design.footerBlock.align === al
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#F5F7F5] text-[#4A554A]'
                    }`}
                  >
                    {al === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : al === 'center' ? (
                      <AlignCenter className="w-3.5 h-3.5" />
                    ) : (
                      <AlignRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedElement && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <input
                  type="text"
                  value={selectedElement.label}
                  onChange={(e) => updateSelectedElement({ label: e.target.value })}
                  className="text-xs font-bold text-[#171C18] border-b border-[#E2E8E2] pb-0.5 focus:outline-none w-40"
                />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={duplicateSelectedElement}
                    className="p-1.5 rounded-lg bg-[#F5F7F5] hover:bg-[#E8F5E9] text-[#171C18]"
                    title="Duplicate element"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelectedElement}
                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700"
                    title="Delete element"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['xMm', 'X (mm)'],
                    ['yMm', 'Y (mm)'],
                    ['wMm', 'Width (mm)'],
                    ['hMm', 'Height (mm)'],
                    ['rotationDeg', 'Rotation (°)'],
                    ['opacity', 'Opacity (0-1)'],
                  ] as const
                ).map(([f, lbl]) => (
                  <label key={f} className="space-y-1">
                    <span className="text-[11px] text-[#4A554A]">{lbl}</span>
                    <input
                      type="number"
                      step={f === 'opacity' ? '0.05' : '0.5'}
                      value={selectedElement[f]}
                      onChange={(e) =>
                        updateSelectedElement({ [f]: Number(e.target.value) || 0 })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#4A554A]">Element Color</span>
                <div className="flex items-center gap-2 rounded-lg border border-[#E2E8E2] px-2 py-1">
                  <input
                    type="color"
                    value={selectedElement.color}
                    onChange={(e) => updateSelectedElement({ color: e.target.value })}
                    className="w-5 h-5"
                  />
                  <input
                    type="text"
                    value={selectedElement.color}
                    onChange={(e) => updateSelectedElement({ color: e.target.value })}
                    className="text-xs font-mono w-full focus:outline-none"
                  />
                </div>
              </label>

              {selectedElement.kind === 'corner-accent' && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#4A554A]">Corner Orientation</span>
                  <select
                    value={selectedElement.cornerPosition || 'top-right'}
                    onChange={(e) =>
                      updateSelectedElement({ cornerPosition: e.target.value as CornerPosition })
                    }
                    className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                  >
                    <option value="top-left">Top Left</option>
                    <option value="top-right">Top Right</option>
                    <option value="bottom-left">Bottom Left</option>
                    <option value="bottom-right">Bottom Right</option>
                  </select>
                </label>
              )}

              {(selectedElement.kind === 'line' || selectedElement.kind === 'border-box') && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#4A554A]">Stroke Thickness (mm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.2}
                    max={5}
                    value={selectedElement.lineThicknessMm ?? 0.5}
                    onChange={(e) =>
                      updateSelectedElement({ lineThicknessMm: Number(e.target.value) || 0.5 })
                    }
                    className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                  />
                </label>
              )}

              {selectedElement.kind === 'text' && (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#4A554A]">Text Content</span>
                    <input
                      type="text"
                      value={selectedElement.text || ''}
                      onChange={(e) => updateSelectedElement({ text: e.target.value })}
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#4A554A]">Font Size (pt)</span>
                    <input
                      type="number"
                      min={6}
                      max={36}
                      value={selectedElement.fontSizePt || 10}
                      onChange={(e) =>
                        updateSelectedElement({ fontSizePt: Number(e.target.value) || 10 })
                      }
                      className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                    />
                  </label>
                </div>
              )}

              {selectedElement.kind === 'icon' && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#4A554A]">Icon Graphic</span>
                  <select
                    value={selectedElement.iconName || 'award'}
                    onChange={(e) =>
                      updateSelectedElement({ iconName: e.target.value as LetterheadIconName })
                    }
                    className="w-full rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                  >
                    <option value="award">Award Seal</option>
                    <option value="shield">Shield</option>
                    <option value="building">Corporate Building</option>
                    <option value="sparkles">Sparkles</option>
                    <option value="phone">Phone</option>
                    <option value="mail">Email</option>
                    <option value="globe">Website</option>
                    <option value="map-pin">Location Pin</option>
                  </select>
                </label>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => updateSelectedElement({ zIndex: selectedElement.zIndex + 1 })}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#E2E8E2] py-1.5 text-xs font-semibold hover:bg-[#F5F7F5]"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  Forward
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedElement({ zIndex: Math.max(1, selectedElement.zIndex - 1) })
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#E2E8E2] py-1.5 text-xs font-semibold hover:bg-[#F5F7F5]"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hidden A4 Print Sheet for Print Blank Letterhead */}
      <div className="hidden print:block" id="letterhead-document-printable">
        <LetterheadPageCanvas design={design} printMode />
      </div>
    </div>
  );
}
