'use client';

import React, { useRef, useState } from 'react';
import {
  Award,
  Building2,
  Globe,
  Mail,
  MapPin,
  Phone,
  Shield,
  Sparkles,
} from 'lucide-react';
import { sanitizeLetterHtml } from '@/lib/letterhead-sanitize';
import {
  CorporateLetterDocument,
  LetterheadCustomElement,
  LetterheadDesignConfig,
  LetterheadIconName,
  SelectedCanvasTarget,
} from '@/lib/letterhead-types';

export const A4_W_MM = 210;
export const A4_H_MM = 297;
// CSS reference px per mm at 96 DPI (~3.77952756 px/mm) -> 210mm = 793.7px, 297mm = 1122.5px
export const PX_PER_MM = 3.77952756;

function isDarkColor(hex: string): boolean {
  const c = String(hex || '').replace('#', '').trim();
  if (c.length !== 3 && c.length !== 6) return false;
  const full = c.length === 3 ? c.split('').map((ch) => ch + ch).join('') : c;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
}

function renderIconNode(name: LetterheadIconName, color: string, sizePx: number) {
  const style = { color, width: sizePx, height: sizePx, flexShrink: 0 as const };
  switch (name) {
    case 'phone':
      return <Phone style={style} />;
    case 'mail':
      return <Mail style={style} />;
    case 'map-pin':
      return <MapPin style={style} />;
    case 'globe':
      return <Globe style={style} />;
    case 'building':
      return <Building2 style={style} />;
    case 'award':
      return <Award style={style} />;
    case 'shield':
      return <Shield style={style} />;
    case 'sparkles':
    default:
      return <Sparkles style={style} />;
  }
}

function renderShapeVisual(el: LetterheadCustomElement) {
  if (el.kind === 'rect') {
    return (
      <div
        className="w-full h-full"
        style={{
          backgroundColor: el.color,
          borderRadius: el.borderRadiusMm ? `${el.borderRadiusMm}mm` : undefined,
        }}
      />
    );
  }
  if (el.kind === 'border-box') {
    return (
      <div
        className="w-full h-full"
        style={{
          border: `${el.lineThicknessMm ?? 0.5}mm solid ${el.color}`,
          borderRadius: el.borderRadiusMm ? `${el.borderRadiusMm}mm` : undefined,
        }}
      />
    );
  }
  if (el.kind === 'line') {
    const isVertical = Math.abs((el.rotationDeg || 0) - 90) < 25;
    return isVertical ? (
      <div
        style={{
          width: `${Math.max(0.25, el.lineThicknessMm ?? 0.5)}mm`,
          height: '100%',
          backgroundColor: el.color,
        }}
      />
    ) : (
      <div
        style={{
          width: '100%',
          height: `${Math.max(0.25, el.lineThicknessMm ?? 0.5)}mm`,
          backgroundColor: el.color,
        }}
      />
    );
  }
  if (el.kind === 'triangle') {
    return (
      <div
        className="w-full h-full"
        style={{
          backgroundColor: el.color,
          clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
        }}
      />
    );
  }
  if (el.kind === 'corner-accent') {
    const pos = el.cornerPosition || 'top-right';
    const clipMap: Record<string, string> = {
      'top-left': 'polygon(0 0, 100% 0, 0 100%)',
      'top-right': 'polygon(0 0, 100% 0, 100% 100%)',
      'bottom-left': 'polygon(0 0, 0 100%, 100% 100%)',
      'bottom-right': 'polygon(100% 0, 0 100%, 100% 100%)',
    };
    return (
      <div
        className="w-full h-full"
        style={{
          backgroundColor: el.color,
          clipPath: clipMap[pos] || clipMap['top-right'],
        }}
      />
    );
  }
  if (el.kind === 'diagonal-stripe') {
    return (
      <div
        className="w-full h-full"
        style={{
          backgroundColor: el.color,
          clipPath: 'polygon(35% 0%, 100% 0%, 65% 100%, 0% 100%)',
        }}
      />
    );
  }
  if (el.kind === 'text') {
    return (
      <div
        className="w-full h-full leading-snug break-words"
        style={{
          color: el.color,
          fontSize: `${el.fontSizePt || 10}pt`,
          fontWeight: el.fontWeight || 500,
          fontFamily: el.fontFamily || 'Plus Jakarta Sans',
          textAlign: el.textAlign || 'left',
        }}
      >
        {el.text || 'Custom Text'}
      </div>
    );
  }
  if (el.kind === 'icon') {
    return (
      <div className="w-full h-full flex items-center justify-center">
        {renderIconNode(
          el.iconName || 'sparkles',
          el.color,
          Math.max(12, Math.min(el.wMm, el.hMm) * PX_PER_MM * 0.72)
        )}
      </div>
    );
  }
  if (el.kind === 'image' && el.imageDataUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={el.imageDataUrl}
        alt={el.label}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain pointer-events-none select-none"
      />
    );
  }
  return null;
}

export interface LetterheadPageCanvasProps {
  design: LetterheadDesignConfig;
  scale?: number;
  interactive?: boolean;
  showGrid?: boolean;
  showGuides?: boolean;
  selectedTarget?: SelectedCanvasTarget;
  onSelectTarget?: (target: SelectedCanvasTarget) => void;
  onDesignChange?: (next: LetterheadDesignConfig) => void;
  showBlankSampleBody?: boolean;
  letter?: CorporateLetterDocument;
  bodyHtmlSlice?: string;
  pageNumber?: number;
  totalPages?: number;
  isFirstPage?: boolean;
  isLastPage?: boolean;
  printMode?: boolean;
}

export function LetterheadPageCanvas({
  design,
  scale = 1,
  interactive = false,
  showGrid = false,
  showGuides = false,
  selectedTarget = null,
  onSelectTarget,
  onDesignChange,
  showBlankSampleBody = false,
  letter,
  bodyHtmlSlice,
  pageNumber = 1,
  totalPages = 1,
  isFirstPage = true,
  isLastPage = true,
  printMode = false,
}: LetterheadPageCanvasProps) {
  const { colors, typography, layout, company, logo, companyBlock, contactBlock, footerBlock } =
    design;

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  const dragRef = useRef<{
    target: Exclude<SelectedCanvasTarget, null>;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const startDrag = (
    e: React.PointerEvent,
    target: Exclude<SelectedCanvasTarget, null>,
    mode: 'move' | 'resize',
    origX: number,
    origY: number,
    origW: number,
    origH: number
  ) => {
    if (!interactive || !onDesignChange) return;
    e.stopPropagation();
    onSelectTarget?.(target);
    dragRef.current = {
      target,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      origW,
      origH,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!interactive || !dragRef.current || !onDesignChange) return;
    const d = dragRef.current;
    const pxFactor = PX_PER_MM * Math.max(0.2, scale);
    const dxMm = (e.clientX - d.startClientX) / pxFactor;
    const dyMm = (e.clientY - d.startClientY) / pxFactor;
    const snap = (val: number) => Math.round(val * 2) / 2;

    if (d.mode === 'move') {
      let nextX = snap(Math.max(0, Math.min(A4_W_MM - 6, d.origX + dxMm)));
      let nextY = snap(Math.max(0, Math.min(A4_H_MM - 6, d.origY + dyMm)));

      // Soft snap to A4 horizontal center or left/right margins
      const centerX = nextX + d.origW / 2;
      if (Math.abs(centerX - A4_W_MM / 2) < 2) {
        nextX = snap(A4_W_MM / 2 - d.origW / 2);
        setSnapGuideX(A4_W_MM / 2);
      } else if (Math.abs(nextX - layout.marginLeftMm) < 1.8) {
        nextX = layout.marginLeftMm;
        setSnapGuideX(layout.marginLeftMm);
      } else {
        setSnapGuideX(null);
      }

      if (Math.abs(nextY - layout.marginTopMm) < 1.8) {
        nextY = layout.marginTopMm;
        setSnapGuideY(layout.marginTopMm);
      } else {
        setSnapGuideY(null);
      }

      if (d.target.kind === 'logo') {
        onDesignChange({ ...design, logo: { ...logo, xMm: nextX, yMm: nextY } });
      } else if (d.target.kind === 'company') {
        onDesignChange({ ...design, companyBlock: { ...companyBlock, xMm: nextX, yMm: nextY } });
      } else if (d.target.kind === 'contact') {
        onDesignChange({ ...design, contactBlock: { ...contactBlock, xMm: nextX, yMm: nextY } });
      } else if (d.target.kind === 'footer') {
        onDesignChange({ ...design, footerBlock: { ...footerBlock, xMm: nextX, yMm: nextY } });
      } else if (d.target.kind === 'element') {
        const elId = d.target.id;
        onDesignChange({
          ...design,
          elements: design.elements.map((item) =>
            item.id === elId ? { ...item, xMm: nextX, yMm: nextY } : item
          ),
        });
      }
    } else {
      const nextW = snap(Math.max(4, Math.min(A4_W_MM, d.origW + dxMm)));
      let nextH = snap(Math.max(2, Math.min(A4_H_MM, d.origH + dyMm)));
      if (d.target.kind === 'logo') {
        if (logo.aspectLocked !== false) {
          const ratio = logo.naturalAspectRatio || d.origW / Math.max(1, d.origH);
          nextH = snap(Math.max(4, nextW / Math.max(0.2, ratio)));
        }
        onDesignChange({ ...design, logo: { ...logo, wMm: nextW, hMm: nextH } });
      } else if (d.target.kind === 'company') {
        onDesignChange({ ...design, companyBlock: { ...companyBlock, wMm: nextW } });
      } else if (d.target.kind === 'contact') {
        onDesignChange({ ...design, contactBlock: { ...contactBlock, wMm: nextW } });
      } else if (d.target.kind === 'footer') {
        onDesignChange({ ...design, footerBlock: { ...footerBlock, wMm: nextW } });
      } else if (d.target.kind === 'element') {
        const elId = d.target.id;
        onDesignChange({
          ...design,
          elements: design.elements.map((item) =>
            item.id === elId ? { ...item, wMm: nextW, hMm: nextH } : item
          ),
        });
      }
    }
  };

  const endDrag = (e: React.PointerEvent) => {
    if (dragRef.current) {
      dragRef.current = null;
      setSnapGuideX(null);
      setSnapGuideY(null);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore if not captured
      }
    }
  };

  const headerIsDark =
    isDarkColor(colors.headerBg) && layout.headerLayoutStyle === 'dark-banner-split';
  const companyMutedColor = headerIsDark ? '#E2E8F0' : colors.mutedText;
  const darkFooter = isDarkColor(colors.footerBg) && layout.footerLayoutStyle !== 'hairline-split';
  const footerTextColor = darkFooter ? '#FFFFFF' : colors.mutedText;

  const isSelected = (t: Exclude<SelectedCanvasTarget, null>): boolean => {
    if (!selectedTarget) return false;
    if (t.kind === 'element' && selectedTarget.kind === 'element') {
      return t.id === selectedTarget.id;
    }
    return t.kind === selectedTarget.kind;
  };

  const sortedElements = [...(design.elements || [])].sort((a, b) => a.zIndex - b.zIndex);

  const contactEntries: Array<{ icon: LetterheadIconName; text: string }> = [];
  if (company.phone.trim()) contactEntries.push({ icon: 'phone', text: company.phone.trim() });
  if (company.secondaryPhone.trim()) {
    contactEntries.push({ icon: 'phone', text: company.secondaryPhone.trim() });
  }
  if (company.email.trim()) contactEntries.push({ icon: 'mail', text: company.email.trim() });
  if (company.website.trim()) contactEntries.push({ icon: 'globe', text: company.website.trim() });
  if (company.address.trim()) contactEntries.push({ icon: 'map-pin', text: company.address.trim() });
  if (company.extraContactInfo.trim()) {
    contactEntries.push({ icon: 'building', text: company.extraContactInfo.trim() });
  }

  const footerParts: string[] = [];
  if (footerBlock.showRegNo && company.registrationNo.trim()) {
    footerParts.push(`Reg: ${company.registrationNo.trim()}`);
  }
  if (footerBlock.showAddress && company.address.trim()) footerParts.push(company.address.trim());
  if (footerBlock.showContact && company.phone.trim()) footerParts.push(company.phone.trim());
  if (footerBlock.showContact && company.email.trim()) footerParts.push(company.email.trim());
  if (footerBlock.showWebsite && company.website.trim()) footerParts.push(company.website.trim());
  if (footerBlock.showSocial && company.socialLinksText.trim()) {
    footerParts.push(company.socialLinksText.trim());
  }
  if (footerBlock.customFooterNote.trim()) footerParts.push(footerBlock.customFooterNote.trim());

  const pagePxW = A4_W_MM * PX_PER_MM;
  const pagePxH = A4_H_MM * PX_PER_MM;
  const scaledW = printMode ? undefined : pagePxW * scale;
  const scaledH = printMode ? undefined : pagePxH * scale;

  const safeBodyHtml = bodyHtmlSlice ? sanitizeLetterHtml(bodyHtmlSlice) : '';

  return (
    <div
      style={
        printMode
          ? { width: '210mm', height: '297mm', position: 'relative' }
          : { width: `${scaledW}px`, height: `${scaledH}px`, position: 'relative' }
      }
      className={printMode ? 'letterhead-print-page bg-white overflow-hidden' : 'shrink-0 select-none'}
    >
      <div
        ref={sheetRef}
        onClick={() => interactive && onSelectTarget?.(null)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        style={{
          width: '210mm',
          height: '297mm',
          backgroundColor: colors.pageBg || '#FFFFFF',
          transform: printMode ? undefined : `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
          overflow: 'hidden',
        }}
        className={
          printMode
            ? 'w-[210mm] h-[297mm]'
            : 'shadow-[0_12px_36px_rgba(17,24,39,0.14)] ring-1 ring-black/10'
        }
      >
        {/* Optional 5mm Designer Grid */}
        {interactive && showGrid && (
          <div
            className="pointer-events-none absolute inset-0 z-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(27,94,32,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(27,94,32,0.16) 1px, transparent 1px)',
              backgroundSize: '5mm 5mm',
            }}
          />
        )}

        {/* Margin & Center Guides */}
        {interactive && showGuides && (
          <div
            className="pointer-events-none absolute z-30 border border-dashed border-emerald-500/45"
            style={{
              left: `${layout.marginLeftMm}mm`,
              right: `${layout.marginRightMm}mm`,
              top: `${layout.contentStartYmm}mm`,
              bottom: `${layout.footerHeightMm + 4}mm`,
            }}
          />
        )}
        {interactive && snapGuideX !== null && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-40 w-[0.35mm] bg-rose-500/80"
            style={{ left: `${snapGuideX}mm` }}
          />
        )}
        {interactive && snapGuideY !== null && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-40 h-[0.35mm] bg-rose-500/80"
            style={{ top: `${snapGuideY}mm` }}
          />
        )}

        {/* Watermark */}
        {layout.watermark.enabled && layout.watermark.text.trim() && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center z-10 overflow-hidden"
            style={{ opacity: Math.max(0.02, Math.min(0.25, layout.watermark.opacity || 0.05)) }}
          >
            <div
              className="font-bold uppercase tracking-widest text-center whitespace-nowrap"
              style={{
                transform: 'rotate(-32deg)',
                fontSize: '42pt',
                color: colors.primary,
                fontFamily: typography.companyFont,
              }}
            >
              {layout.watermark.text}
            </div>
          </div>
        )}

        {/* Custom Geometric Shapes / Elements */}
        {sortedElements.map((el) => {
          if (!el.visible) return null;
          const active = interactive && isSelected({ kind: 'element', id: el.id });
          return (
            <div
              key={el.id}
              onClick={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                onSelectTarget?.({ kind: 'element', id: el.id });
              }}
              onPointerDown={(e) =>
                startDrag(e, { kind: 'element', id: el.id }, 'move', el.xMm, el.yMm, el.wMm, el.hMm)
              }
              style={{
                position: 'absolute',
                left: `${el.xMm}mm`,
                top: `${el.yMm}mm`,
                width: `${el.wMm}mm`,
                height: `${el.hMm}mm`,
                opacity: el.opacity ?? 1,
                zIndex: el.zIndex,
                transform:
                  el.kind !== 'line' && el.rotationDeg ? `rotate(${el.rotationDeg}deg)` : undefined,
                cursor: interactive ? 'move' : 'default',
                outline: active ? '0.5mm dashed #1B5E20' : undefined,
              }}
            >
              {renderShapeVisual(el)}
              {active && (
                <div
                  onPointerDown={(e) =>
                    startDrag(
                      e,
                      { kind: 'element', id: el.id },
                      'resize',
                      el.xMm,
                      el.yMm,
                      el.wMm,
                      el.hMm
                    )
                  }
                  className="absolute -right-[1.4mm] -bottom-[1.4mm] w-[2.8mm] h-[2.8mm] rounded-full bg-[#1B5E20] border border-white cursor-nwse-resize"
                />
              )}
            </div>
          );
        })}

        {/* Optional Page Border */}
        {layout.pageBorder.enabled && (
          <>
            <div
              className="pointer-events-none absolute z-10"
              style={{
                left: `${layout.pageBorder.insetMm}mm`,
                right: `${layout.pageBorder.insetMm}mm`,
                top: `${layout.pageBorder.insetMm}mm`,
                bottom: `${layout.pageBorder.insetMm}mm`,
                border: `${layout.pageBorder.thicknessMm}mm solid ${colors.border}`,
              }}
            />
            {layout.pageBorder.doubleFrame && (
              <div
                className="pointer-events-none absolute z-10"
                style={{
                  left: `${layout.pageBorder.insetMm + 1.5}mm`,
                  right: `${layout.pageBorder.insetMm + 1.5}mm`,
                  top: `${layout.pageBorder.insetMm + 1.5}mm`,
                  bottom: `${layout.pageBorder.insetMm + 1.5}mm`,
                  border: `${Math.max(0.15, layout.pageBorder.thicknessMm * 0.65)}mm solid ${colors.border}`,
                }}
              />
            )}
          </>
        )}

        {/* Logo Block */}
        {logo.visible && logo.url && (
          <div
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectTarget?.({ kind: 'logo' });
            }}
            onPointerDown={(e) =>
              startDrag(e, { kind: 'logo' }, 'move', logo.xMm, logo.yMm, logo.wMm, logo.hMm)
            }
            style={{
              position: 'absolute',
              left: `${logo.xMm}mm`,
              top: `${logo.yMm}mm`,
              width: `${logo.wMm}mm`,
              height: `${logo.hMm}mm`,
              zIndex: 15,
              cursor: interactive ? 'move' : 'default',
              outline: interactive && isSelected({ kind: 'logo' }) ? '0.5mm dashed #1B5E20' : undefined,
            }}
            className="flex items-center justify-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logo.url}
              alt={company.brandName || 'Company Logo'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain pointer-events-none"
            />
            {interactive && isSelected({ kind: 'logo' }) && (
              <div
                onPointerDown={(e) =>
                  startDrag(e, { kind: 'logo' }, 'resize', logo.xMm, logo.yMm, logo.wMm, logo.hMm)
                }
                className="absolute -right-[1.4mm] -bottom-[1.4mm] w-[2.8mm] h-[2.8mm] rounded-full bg-[#1B5E20] border border-white cursor-nwse-resize"
              />
            )}
          </div>
        )}

        {/* Company Identity Block */}
        {companyBlock.visible && (
          <div
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectTarget?.({ kind: 'company' });
            }}
            onPointerDown={(e) =>
              startDrag(
                e,
                { kind: 'company' },
                'move',
                companyBlock.xMm,
                companyBlock.yMm,
                companyBlock.wMm,
                22
              )
            }
            style={{
              position: 'absolute',
              left: `${companyBlock.xMm}mm`,
              top: `${companyBlock.yMm}mm`,
              width: `${companyBlock.wMm}mm`,
              textAlign: companyBlock.align,
              zIndex: 15,
              cursor: interactive ? 'move' : 'default',
              outline:
                interactive && isSelected({ kind: 'company' }) ? '0.5mm dashed #1B5E20' : undefined,
            }}
          >
            {company.brandName.trim() && (
              <div
                style={{
                  fontFamily: typography.companyFont,
                  fontSize: `${typography.companySizePt}pt`,
                  fontWeight: typography.headingWeight,
                  fontStyle: typography.companyItalic ? 'italic' : 'normal',
                  letterSpacing: `${typography.letterSpacingPx}px`,
                  color: colors.companyText,
                  lineHeight: 1.1,
                }}
              >
                {company.brandName}
              </div>
            )}
            {companyBlock.showLegalName && company.legalName.trim() && (
              <div
                style={{
                  fontFamily: typography.headingFont,
                  fontSize: `${typography.legalSizePt}pt`,
                  fontWeight: 700,
                  color: headerIsDark ? colors.secondary : colors.primary,
                  marginTop: '0.8mm',
                  lineHeight: 1.2,
                }}
              >
                {company.legalName}
              </div>
            )}
            {companyBlock.showTagline && company.tagline.trim() && (
              <div
                style={{
                  fontFamily: typography.contactFont,
                  fontSize: `${typography.taglineSizePt}pt`,
                  fontStyle: 'italic',
                  color: companyMutedColor,
                  marginTop: '0.6mm',
                }}
              >
                {company.tagline}
              </div>
            )}
            {companyBlock.showDescription && company.description.trim() && (
              <div
                style={{
                  fontFamily: typography.contactFont,
                  fontSize: `${Math.max(6.8, typography.taglineSizePt - 0.5)}pt`,
                  color: companyMutedColor,
                  marginTop: '0.4mm',
                }}
              >
                {company.description}
              </div>
            )}
            {companyBlock.showRegNo && company.registrationNo.trim() && (
              <div
                style={{
                  fontFamily: typography.contactFont,
                  fontSize: `${Math.max(6.8, typography.contactSizePt - 0.4)}pt`,
                  color: companyMutedColor,
                  marginTop: '0.5mm',
                }}
              >
                Reg. No: {company.registrationNo}
              </div>
            )}
          </div>
        )}

        {/* Contact Block */}
        {contactBlock.visible && (
          <div
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectTarget?.({ kind: 'contact' });
            }}
            onPointerDown={(e) =>
              startDrag(
                e,
                { kind: 'contact' },
                'move',
                contactBlock.xMm,
                contactBlock.yMm,
                contactBlock.wMm,
                22
              )
            }
            style={{
              position: 'absolute',
              left: `${contactBlock.xMm}mm`,
              top: `${contactBlock.yMm}mm`,
              width: `${contactBlock.wMm}mm`,
              fontFamily: typography.contactFont,
              fontSize: `${typography.contactSizePt}pt`,
              color: headerIsDark ? '#F1F5F9' : colors.mutedText,
              textAlign: contactBlock.align,
              zIndex: 15,
              cursor: interactive ? 'move' : 'default',
              outline:
                interactive && isSelected({ kind: 'contact' }) ? '0.5mm dashed #1B5E20' : undefined,
              lineHeight: 1.4,
            }}
          >
            {contactBlock.layout === 'inline' ? (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                {contactEntries.map((item, idx) => (
                  <span key={`${item.icon}-${idx}`} className="inline-flex items-center gap-1">
                    {contactBlock.showIcons &&
                      renderIconNode(item.icon, colors.contactIcon, 9)}
                    <span>{item.text}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="space-y-[0.7mm]">
                {contactEntries.slice(0, 5).map((item, idx) => (
                  <div
                    key={`${item.icon}-${idx}`}
                    className={`flex items-start gap-1.5 ${
                      contactBlock.align === 'right'
                        ? 'justify-end text-right'
                        : contactBlock.align === 'center'
                          ? 'justify-center text-center'
                          : 'justify-start text-left'
                    }`}
                  >
                    {contactBlock.showIcons && contactBlock.align !== 'right' && (
                      <span className="mt-[0.5mm]">{renderIconNode(item.icon, colors.contactIcon, 9)}</span>
                    )}
                    <span className="break-words">{item.text}</span>
                    {contactBlock.showIcons && contactBlock.align === 'right' && (
                      <span className="mt-[0.5mm]">{renderIconNode(item.icon, colors.contactIcon, 9)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Header Divider */}
        {layout.headerDivider.visible && (
          <div
            className="pointer-events-none absolute z-10"
            style={{
              left: `${layout.headerDivider.insetLeftMm}mm`,
              right: `${layout.headerDivider.insetRightMm}mm`,
              top: `${layout.headerDivider.yMm}mm`,
              borderTop: `${layout.headerDivider.thicknessMm}mm ${
                layout.headerDivider.style === 'double'
                  ? 'double'
                  : layout.headerDivider.style === 'dashed'
                    ? 'dashed'
                    : 'solid'
              } ${colors.divider}`,
              borderTopWidth:
                layout.headerDivider.style === 'double'
                  ? `${Math.max(1.2, layout.headerDivider.thicknessMm * 2.5)}mm`
                  : `${layout.headerDivider.thicknessMm}mm`,
            }}
          />
        )}

        {/* Content Body Area: Blank Letterhead Preview OR Actual Multi-Page Letter Slice */}
        {showBlankSampleBody && (
          <div
            className="pointer-events-none absolute z-10 opacity-45"
            style={{
              left: `${layout.marginLeftMm}mm`,
              right: `${layout.marginRightMm}mm`,
              top: `${layout.contentStartYmm}mm`,
              bottom: `${layout.footerHeightMm + 8}mm`,
              fontFamily: typography.bodyFont,
              fontSize: `${typography.bodySizePt}pt`,
              lineHeight: typography.lineHeight,
              color: colors.bodyText,
            }}
          >
            <div className="flex justify-between text-[8.5pt] font-semibold mb-4">
              <span>Ref: HETL/LTR/2026/0142</span>
              <span>Date: {new Date().toISOString().slice(0, 10)}</span>
            </div>
            <div className="text-[9pt] mb-4 space-y-0.5">
              <div className="font-semibold">To: Executive Management</div>
              <div>Partner Organization Pvt Ltd</div>
              <div>Colombo, Sri Lanka</div>
            </div>
            <div className="font-bold text-[10pt] mb-3" style={{ color: colors.primary }}>
              Subject: Official Corporate Stationery &amp; Letterhead Layout
            </div>
            <p className="mb-3">Dear Partner,</p>
            <p className="mb-3">
              This printable A4 area represents your live document margin frame and typography scale.
              You can freely customize margins, colors, fonts, shapes, and logo placement or switch to
              Create New Letter to compose and export multi-page documents.
            </p>
            <div className="mt-8 pt-2 w-40 border-t text-[8.5pt]" style={{ borderColor: colors.border }}>
              <div className="font-bold" style={{ color: colors.primary }}>
                Authorized Signatory
              </div>
              <div style={{ color: colors.mutedText }}>HI OPPA Management</div>
            </div>
          </div>
        )}

        {letter && (
          <div
            className="absolute z-10 overflow-hidden"
            style={{
              left: `${layout.marginLeftMm}mm`,
              right: `${layout.marginRightMm}mm`,
              top: `${layout.contentStartYmm}mm`,
              bottom: `${layout.footerHeightMm + 6}mm`,
              fontFamily: typography.bodyFont,
              fontSize: `${typography.bodySizePt}pt`,
              fontWeight: typography.bodyWeight,
              lineHeight: typography.lineHeight,
              color: colors.bodyText,
              textAlign: typography.bodyAlign,
            }}
          >
            {isFirstPage && letter.showDateAndRef && (letter.letterDate || letter.referenceNumber) && (
              <div className="flex justify-between items-baseline mb-[3.5mm] text-[9.5pt] font-semibold">
                <span style={{ color: colors.primary }}>
                  {letter.referenceNumber ? `Ref: ${letter.referenceNumber}` : ''}
                </span>
                <span>{letter.letterDate ? `Date: ${letter.letterDate}` : ''}</span>
              </div>
            )}

            {isFirstPage &&
              letter.showRecipientBlock &&
              (letter.recipientName ||
                letter.recipientCompany ||
                letter.recipientAddress ||
                letter.recipientEmail ||
                letter.recipientPhone) && (
                <div className="mb-[4mm] leading-snug text-[9.8pt]">
                  {letter.recipientName && <div className="font-bold">{letter.recipientName}</div>}
                  {letter.recipientCompany && (
                    <div className="font-semibold">{letter.recipientCompany}</div>
                  )}
                  {letter.recipientAddress && (
                    <div className="whitespace-pre-line">{letter.recipientAddress}</div>
                  )}
                  {letter.recipientEmail && <div>Email: {letter.recipientEmail}</div>}
                  {letter.recipientPhone && <div>Tel: {letter.recipientPhone}</div>}
                </div>
              )}

            {isFirstPage && letter.subject.trim() && (
              <div
                className="mb-[3.5mm] pb-[1.5mm] font-bold"
                style={{
                  fontFamily: typography.headingFont,
                  fontSize: `${typography.bodySizePt + 0.8}pt`,
                  color: colors.primary,
                  borderBottom: `0.28mm solid ${colors.divider}`,
                  display: 'inline-block',
                  minWidth: '48mm',
                }}
              >
                Subject: {letter.subject}
              </div>
            )}

            {isFirstPage && letter.salutation.trim() && (
              <div className="mb-[2.8mm]">{letter.salutation}</div>
            )}

            <div
              className="letterhead-rendered-body space-y-[2.5mm] [&_h1]:text-[13.5pt] [&_h1]:font-bold [&_h2]:text-[12pt] [&_h2]:font-bold [&_h3]:text-[10.8pt] [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-bold [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:italic [&_img]:max-h-[70mm] [&_img]:max-w-full [&_img]:object-contain"
              style={
                {
                  '--lh-gap': `${letter.paragraphSpacingMm ?? 3}mm`,
                } as React.CSSProperties
              }
              dangerouslySetInnerHTML={{ __html: safeBodyHtml || '<p></p>' }}
            />

            {isLastPage && (letter.showSignatureBlock || letter.closingStatement.trim()) && (
              <div className="mt-[5mm] break-inside-avoid">
                {letter.closingStatement.trim() && (
                  <div className="mb-[3mm]">{letter.closingStatement}</div>
                )}
                {letter.showSignatureBlock && (
                  <div>
                    {letter.signatureImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={letter.signatureImageUrl}
                        alt="Authorized signature"
                        referrerPolicy="no-referrer"
                        className="h-[14mm] max-w-[50mm] object-contain mb-[1.5mm]"
                      />
                    ) : (
                      <div className="h-[10mm]" />
                    )}
                    <div
                      className="w-[54mm] pt-[1.5mm] border-t"
                      style={{ borderColor: colors.border }}
                    >
                      {letter.signatoryName && (
                        <div
                          className="font-bold"
                          style={{
                            fontFamily: typography.headingFont,
                            color: colors.primary,
                          }}
                        >
                          {letter.signatoryName}
                        </div>
                      )}
                      {letter.signatoryDesignation && (
                        <div className="text-[8.8pt]" style={{ color: colors.mutedText }}>
                          {letter.signatoryDesignation}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer Divider */}
        {layout.footerDivider.visible && (
          <div
            className="pointer-events-none absolute z-10"
            style={{
              left: `${layout.footerDivider.insetLeftMm}mm`,
              right: `${layout.footerDivider.insetRightMm}mm`,
              bottom: `${layout.footerDivider.yMmFromBottom}mm`,
              borderTop: `${layout.footerDivider.thicknessMm}mm solid ${colors.divider}`,
            }}
          />
        )}

        {/* Footer Info Block */}
        {footerBlock.visible && (
          <div
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectTarget?.({ kind: 'footer' });
            }}
            onPointerDown={(e) =>
              startDrag(
                e,
                { kind: 'footer' },
                'move',
                footerBlock.xMm,
                footerBlock.yMm,
                footerBlock.wMm,
                10
              )
            }
            style={{
              position: 'absolute',
              left: `${footerBlock.xMm}mm`,
              top: `${footerBlock.yMm}mm`,
              width: `${footerBlock.wMm}mm`,
              textAlign: footerBlock.align,
              fontFamily: typography.contactFont,
              fontSize: `${Math.max(6.8, typography.contactSizePt - 0.6)}pt`,
              color: footerTextColor,
              zIndex: 15,
              cursor: interactive ? 'move' : 'default',
              outline:
                interactive && isSelected({ kind: 'footer' }) ? '0.5mm dashed #1B5E20' : undefined,
            }}
          >
            {footerParts.join('   •   ')}
          </div>
        )}

        {/* Page Number */}
        {layout.showPageNumbers && (
          <div
            className="pointer-events-none absolute z-15"
            style={{
              right: `${layout.marginRightMm}mm`,
              bottom: '4.5mm',
              fontFamily: typography.contactFont,
              fontSize: '7.2pt',
              color: footerTextColor,
            }}
          >
            Page {pageNumber} of {totalPages}
          </div>
        )}
      </div>
    </div>
  );
}
