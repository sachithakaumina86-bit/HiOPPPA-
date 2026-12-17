import { jsPDF } from 'jspdf';
import {
  LetterheadColorPalette,
  LetterheadCustomElement,
  LetterheadDesignConfig,
  LetterheadFontFamily,
  LetterheadIconName,
  CorporateLetterDocument,
} from './letterhead-types';
import {
  ParsedDocumentBlock,
  ParsedRichTextSegment,
  parseLetterHtmlToBlocks,
} from './letterhead-sanitize';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MM_TO_PT = 2.83464567;
const PT_TO_MM = 1 / MM_TO_PT;
const NON_LATIN1_RE = /[^\u0000-\u00FF]/;

interface LoadedImageAsset {
  dataUrl: string;
  aspectRatio: number;
  widthPx: number;
  heightPx: number;
}

const imageCache = new Map<string, LoadedImageAsset>();

function hexToRgb(hex: string, fallback: [number, number, number] = [23, 28, 24]): [number, number, number] {
  const cleaned = String(hex || '').trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return [r, g, b];
  }
  return fallback;
}

function isDarkHex(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex, [255, 255, 255]);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

function mapPdfFont(font: LetterheadFontFamily): 'helvetica' | 'times' {
  if (
    font === 'Playfair Display' ||
    font === 'Lora' ||
    font === 'Noto Serif KR' ||
    font === 'Noto Serif Sinhala'
  ) {
    return 'times';
  }
  return 'helvetica';
}

function toCssFontStack(font: LetterheadFontFamily): string {
  if (font === 'Noto Sans Sinhala') {
    return '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif';
  }
  if (font === 'Noto Serif Sinhala') {
    return '"Noto Serif Sinhala", "Lora", serif';
  }
  if (font === 'Playfair Display' || font === 'Lora') {
    return `"${font}", "Noto Serif Sinhala", serif`;
  }
  return `"${font}", "Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif`;
}

function safeFileSegment(raw: string): string {
  return (raw || 'document').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'document';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function fetchImageAsPng(url: string, maxPx = 720): Promise<LoadedImageAsset | null> {
  if (typeof window === 'undefined' || !url) return null;
  const cacheKey = `${url}::${maxPx}`;
  const cached = imageCache.get(cacheKey);
  if (cached) return cached;

  try {
    const resolvedUrl =
      url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')
        ? url
        : `/api/image-proxy?url=${encodeURIComponent(url)}`;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = resolvedUrl;
    });

    if (!img.naturalWidth || !img.naturalHeight) return null;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const asset: LoadedImageAsset = {
      dataUrl: canvas.toDataURL('image/png'),
      aspectRatio: img.naturalWidth / img.naturalHeight,
      widthPx: canvas.width,
      heightPx: canvas.height,
    };
    imageCache.set(cacheKey, asset);
    return asset;
  } catch {
    return null;
  }
}

function setDocOpacity(doc: jsPDF, opacity: number) {
  const clamped = Math.max(0.02, Math.min(1, opacity));
  try {
    const gStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    const setGState = (doc as unknown as { setGState?: (s: unknown) => void }).setGState;
    if (gStateCtor && setGState) {
      setGState.call(doc, new gStateCtor({ opacity: clamped }));
    }
  } catch {
    // fallback if GState unavailable
  }
}

/**
 * Renders non-Latin-1 (e.g. Sinhala Unicode or Hangul) lines using an offscreen
 * high-DPI Canvas so HarfBuzz/browser OpenType shaping stays crisp inside PDF.
 */
function renderUnicodeLineAsImage(params: {
  text: string;
  maxWidthMm: number;
  fontSizePt: number;
  fontFamily: LetterheadFontFamily;
  bold?: boolean;
  italic?: boolean;
  colorHex: string;
  align?: 'left' | 'center' | 'right';
}): { dataUrl: string; wMm: number; hMm: number } | null {
  if (typeof document === 'undefined') return null;
  const dpiScale = 4;
  const ptToPx = (96 / 72) * dpiScale;
  const fontPx = Math.max(14, params.fontSizePt * ptToPx);
  const maxWidthPx = Math.max(40, Math.round(params.maxWidthMm * 3.77952756 * dpiScale));

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;

  const fontSpec = `${params.italic ? 'italic ' : ''}${params.bold ? '700 ' : '400 '}${fontPx}px ${toCssFontStack(
    params.fontFamily
  )}`;
  mCtx.font = fontSpec;
  const measuredW = mCtx.measureText(params.text).width;
  const targetW = Math.min(maxWidthPx, Math.ceil(measuredW + fontPx * 0.45));
  const lineH = Math.ceil(fontPx * 1.48);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(12, targetW);
  canvas.height = Math.max(16, lineH);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.font = fontSpec;
  ctx.fillStyle = params.colorHex || '#171C18';
  ctx.textBaseline = 'middle';
  let drawX = 2;
  if (params.align === 'center') {
    ctx.textAlign = 'center';
    drawX = canvas.width / 2;
  } else if (params.align === 'right') {
    ctx.textAlign = 'right';
    drawX = canvas.width - 2;
  } else {
    ctx.textAlign = 'left';
  }
  ctx.fillText(params.text, drawX, canvas.height / 2);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    wMm: canvas.width / (3.77952756 * dpiScale),
    hMm: canvas.height / (3.77952756 * dpiScale),
  };
}

function drawTextLineSmart(
  doc: jsPDF,
  params: {
    text: string;
    xMm: number;
    yMm: number;
    maxWidthMm: number;
    fontSizePt: number;
    fontFamily: LetterheadFontFamily;
    bold?: boolean;
    italic?: boolean;
    colorHex: string;
    align?: 'left' | 'center' | 'right';
  }
) {
  const clean = String(params.text || '');
  if (!clean.trim()) return;

  if (NON_LATIN1_RE.test(clean)) {
    const img = renderUnicodeLineAsImage(params);
    if (img) {
      let drawX = params.xMm;
      if (params.align === 'center') {
        drawX = params.xMm - img.wMm / 2;
      } else if (params.align === 'right') {
        drawX = params.xMm - img.wMm;
      }
      const ascentMm = params.fontSizePt * PT_TO_MM * 0.92;
      doc.addImage(img.dataUrl, 'PNG', drawX, params.yMm - ascentMm, img.wMm, img.hMm);
      return;
    }
  }

  const pdfFont = mapPdfFont(params.fontFamily);
  const style =
    params.bold && params.italic
      ? 'bolditalic'
      : params.bold
        ? 'bold'
        : params.italic
          ? 'italic'
          : 'normal';

  doc.setFont(pdfFont, style);
  doc.setFontSize(params.fontSizePt);
  doc.setTextColor(...hexToRgb(params.colorHex));
  doc.text(clean, params.xMm, params.yMm, {
    align: params.align || 'left',
    maxWidth: params.maxWidthMm,
  });
}

function drawMiniVectorIcon(
  doc: jsPDF,
  icon: LetterheadIconName,
  cxMm: number,
  cyMm: number,
  sizeMm: number,
  colorHex: string
) {
  const rgb = hexToRgb(colorHex, [27, 94, 32]);
  doc.setDrawColor(...rgb);
  doc.setFillColor(...rgb);
  doc.setLineWidth(0.28);
  const r = sizeMm / 2;

  if (icon === 'phone') {
    doc.roundedRect(cxMm - r * 0.55, cyMm - r * 0.85, r * 1.1, r * 1.7, 0.3, 0.3, 'S');
    doc.circle(cxMm, cyMm + r * 0.5, 0.22, 'F');
  } else if (icon === 'mail') {
    doc.rect(cxMm - r * 0.85, cyMm - r * 0.58, r * 1.7, r * 1.16, 'S');
    doc.line(cxMm - r * 0.82, cyMm - r * 0.54, cxMm, cyMm + r * 0.12);
    doc.line(cxMm + r * 0.82, cyMm - r * 0.54, cxMm, cyMm + r * 0.12);
  } else if (icon === 'map-pin') {
    doc.circle(cxMm, cyMm - r * 0.2, r * 0.52, 'S');
    doc.triangle(
      cxMm - r * 0.45,
      cyMm + r * 0.05,
      cxMm + r * 0.45,
      cyMm + r * 0.05,
      cxMm,
      cyMm + r * 0.88,
      'F'
    );
  } else if (icon === 'globe') {
    doc.circle(cxMm, cyMm, r * 0.78, 'S');
    doc.line(cxMm - r * 0.78, cyMm, cxMm + r * 0.78, cyMm);
    doc.line(cxMm, cyMm - r * 0.78, cxMm, cyMm + r * 0.78);
  } else if (icon === 'building') {
    doc.rect(cxMm - r * 0.65, cyMm - r * 0.8, r * 1.3, r * 1.6, 'S');
    doc.line(cxMm - r * 0.3, cyMm - r * 0.35, cxMm + r * 0.3, cyMm - r * 0.35);
    doc.line(cxMm - r * 0.3, cyMm + r * 0.05, cxMm + r * 0.3, cyMm + r * 0.05);
  } else {
    doc.circle(cxMm, cyMm, r * 0.68, 'FD');
  }
}

async function drawCustomElement(
  doc: jsPDF,
  el: LetterheadCustomElement,
  colors: LetterheadColorPalette
) {
  if (!el.visible) return;
  const fillHex = el.color || colors.shapePrimary;
  const rgb = hexToRgb(fillHex);
  setDocOpacity(doc, el.opacity ?? 1);

  if (el.kind === 'rect') {
    doc.setFillColor(...rgb);
    if (el.borderRadiusMm && el.borderRadiusMm > 0) {
      doc.roundedRect(el.xMm, el.yMm, el.wMm, el.hMm, el.borderRadiusMm, el.borderRadiusMm, 'F');
    } else {
      doc.rect(el.xMm, el.yMm, el.wMm, el.hMm, 'F');
    }
  } else if (el.kind === 'border-box') {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(Math.max(0.2, el.lineThicknessMm ?? 0.5));
    if (el.borderRadiusMm && el.borderRadiusMm > 0) {
      doc.roundedRect(el.xMm, el.yMm, el.wMm, el.hMm, el.borderRadiusMm, el.borderRadiusMm, 'S');
    } else {
      doc.rect(el.xMm, el.yMm, el.wMm, el.hMm, 'S');
    }
  } else if (el.kind === 'line') {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(Math.max(0.2, el.lineThicknessMm ?? 0.5));
    if (el.rotationDeg && Math.abs(el.rotationDeg - 90) < 25) {
      doc.line(el.xMm, el.yMm, el.xMm, el.yMm + Math.max(el.hMm, 4));
    } else {
      const rad = ((el.rotationDeg || 0) * Math.PI) / 180;
      const len = Math.max(el.wMm, el.hMm);
      doc.line(el.xMm, el.yMm, el.xMm + Math.cos(rad) * len, el.yMm + Math.sin(rad) * len);
    }
  } else if (el.kind === 'triangle') {
    doc.setFillColor(...rgb);
    doc.triangle(
      el.xMm + el.wMm / 2,
      el.yMm,
      el.xMm,
      el.yMm + el.hMm,
      el.xMm + el.wMm,
      el.yMm + el.hMm,
      'F'
    );
  } else if (el.kind === 'corner-accent') {
    doc.setFillColor(...rgb);
    const pos = el.cornerPosition || 'top-right';
    if (pos === 'top-left') {
      doc.triangle(el.xMm, el.yMm, el.xMm + el.wMm, el.yMm, el.xMm, el.yMm + el.hMm, 'F');
    } else if (pos === 'top-right') {
      doc.triangle(
        el.xMm,
        el.yMm,
        el.xMm + el.wMm,
        el.yMm,
        el.xMm + el.wMm,
        el.yMm + el.hMm,
        'F'
      );
    } else if (pos === 'bottom-left') {
      doc.triangle(
        el.xMm,
        el.yMm,
        el.xMm,
        el.yMm + el.hMm,
        el.xMm + el.wMm,
        el.yMm + el.hMm,
        'F'
      );
    } else {
      doc.triangle(
        el.xMm + el.wMm,
        el.yMm,
        el.xMm,
        el.yMm + el.hMm,
        el.xMm + el.wMm,
        el.yMm + el.hMm,
        'F'
      );
    }
  } else if (el.kind === 'diagonal-stripe') {
    doc.setFillColor(...rgb);
    const skew = Math.min(el.wMm * 0.48, el.hMm);
    doc.lines(
      [
        [el.wMm, 0],
        [-skew, el.hMm],
        [-el.wMm, 0],
      ],
      el.xMm + skew,
      el.yMm,
      [1, 1],
      'F',
      true
    );
  } else if (el.kind === 'text' && el.text) {
    const pt = el.fontSizePt || 10;
    const align = el.textAlign || 'left';
    const anchorX =
      align === 'center' ? el.xMm + el.wMm / 2 : align === 'right' ? el.xMm + el.wMm : el.xMm;
    drawTextLineSmart(doc, {
      text: el.text,
      xMm: anchorX,
      yMm: el.yMm + pt * PT_TO_MM,
      maxWidthMm: el.wMm,
      fontSizePt: pt,
      fontFamily: el.fontFamily || 'Plus Jakarta Sans',
      bold: (el.fontWeight || 500) >= 600,
      colorHex: fillHex,
      align,
    });
  } else if (el.kind === 'icon') {
    const iconSize = Math.min(el.wMm, el.hMm, 16);
    drawMiniVectorIcon(
      doc,
      el.iconName || 'sparkles',
      el.xMm + el.wMm / 2,
      el.yMm + el.hMm / 2,
      iconSize,
      fillHex
    );
  } else if (el.kind === 'image' && el.imageDataUrl) {
    const imgAsset = await fetchImageAsPng(el.imageDataUrl, 720);
    if (imgAsset) {
      const boxRatio = el.wMm / Math.max(1, el.hMm);
      let drawW = el.wMm;
      let drawH = el.hMm;
      if (imgAsset.aspectRatio > boxRatio) {
        drawH = drawW / imgAsset.aspectRatio;
      } else {
        drawW = drawH * imgAsset.aspectRatio;
      }
      doc.addImage(
        imgAsset.dataUrl,
        'PNG',
        el.xMm + (el.wMm - drawW) / 2,
        el.yMm + (el.hMm - drawH) / 2,
        drawW,
        drawH
      );
    }
  }

  setDocOpacity(doc, 1);
}

async function drawLetterheadChromeOnPage(
  doc: jsPDF,
  design: LetterheadDesignConfig,
  pageIndex: number,
  totalPages: number,
  logoAsset: LoadedImageAsset | null,
  skipPageNumbers = false
) {
  const { colors, typography, layout, company, logo, companyBlock, contactBlock, footerBlock } =
    design;

  // 1. Page Background
  doc.setFillColor(...hexToRgb(colors.pageBg, [255, 255, 255]));
  doc.rect(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, 'F');

  // 2. Watermark
  if (layout.watermark.enabled && layout.watermark.text.trim()) {
    setDocOpacity(doc, Math.max(0.02, Math.min(0.25, layout.watermark.opacity || 0.05)));
    doc.setFont(mapPdfFont(typography.companyFont), 'bold');
    doc.setFontSize(46);
    doc.setTextColor(...hexToRgb(colors.primary));
    doc.text(layout.watermark.text.trim(), A4_WIDTH_MM / 2, A4_HEIGHT_MM / 2, {
      align: 'center',
      angle: 35,
    });
    setDocOpacity(doc, 1);
  }

  // 3. Custom Decorative & Shape Elements sorted by zIndex
  const sortedElements = [...(design.elements || [])].sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sortedElements) {
    await drawCustomElement(doc, el, colors);
  }

  // 4. Optional Page Border Frame
  if (layout.pageBorder.enabled) {
    const inset = Math.max(3, Math.min(25, layout.pageBorder.insetMm || 8));
    doc.setDrawColor(...hexToRgb(colors.border));
    doc.setLineWidth(Math.max(0.2, layout.pageBorder.thicknessMm || 0.35));
    doc.rect(inset, inset, A4_WIDTH_MM - inset * 2, A4_HEIGHT_MM - inset * 2, 'S');
    if (layout.pageBorder.doubleFrame) {
      const innerInset = inset + 1.5;
      doc.setLineWidth(Math.max(0.15, (layout.pageBorder.thicknessMm || 0.35) * 0.65));
      doc.rect(
        innerInset,
        innerInset,
        A4_WIDTH_MM - innerInset * 2,
        A4_HEIGHT_MM - innerInset * 2,
        'S'
      );
    }
  }

  // 5. Logo Block (aspect-ratio preserved)
  if (logo.visible && logoAsset) {
    const targetBoxRatio = logo.wMm / Math.max(1, logo.hMm);
    let drawW = logo.wMm;
    let drawH = logo.hMm;
    if (logo.aspectLocked !== false) {
      if (logoAsset.aspectRatio > targetBoxRatio) {
        drawH = drawW / logoAsset.aspectRatio;
      } else {
        drawW = drawH * logoAsset.aspectRatio;
      }
    }
    const offsetX =
      logo.align === 'center'
        ? (logo.wMm - drawW) / 2
        : logo.align === 'right'
          ? logo.wMm - drawW
          : 0;
    const offsetY = (logo.hMm - drawH) / 2;
    doc.addImage(logoAsset.dataUrl, 'PNG', logo.xMm + offsetX, logo.yMm + offsetY, drawW, drawH);
  }

  // 6. Company Identity Block
  const headerIsDark = isDarkHex(colors.headerBg) && layout.headerLayoutStyle === 'dark-banner-split';
  const companyMutedColor = headerIsDark ? '#E2E8F0' : colors.mutedText;

  if (companyBlock.visible) {
    const anchorX =
      companyBlock.align === 'center'
        ? companyBlock.xMm + companyBlock.wMm / 2
        : companyBlock.align === 'right'
          ? companyBlock.xMm + companyBlock.wMm
          : companyBlock.xMm;

    let cy = companyBlock.yMm + typography.companySizePt * PT_TO_MM * 0.85;
    if (company.brandName.trim()) {
      drawTextLineSmart(doc, {
        text: company.brandName.trim(),
        xMm: anchorX,
        yMm: cy,
        maxWidthMm: companyBlock.wMm,
        fontSizePt: typography.companySizePt,
        fontFamily: typography.companyFont,
        bold: typography.headingWeight >= 600,
        italic: typography.companyItalic,
        colorHex: colors.companyText,
        align: companyBlock.align,
      });
      cy += typography.companySizePt * PT_TO_MM * 1.18 + 1;
    }

    if (companyBlock.showLegalName && company.legalName.trim()) {
      const legalLines = doc.splitTextToSize(company.legalName.trim(), companyBlock.wMm);
      for (const line of legalLines.slice(0, 2)) {
        drawTextLineSmart(doc, {
          text: line,
          xMm: anchorX,
          yMm: cy,
          maxWidthMm: companyBlock.wMm,
          fontSizePt: typography.legalSizePt,
          fontFamily: typography.headingFont,
          bold: true,
          colorHex: headerIsDark ? colors.secondary : colors.primary,
          align: companyBlock.align,
        });
        cy += typography.legalSizePt * PT_TO_MM * 1.28;
      }
    }

    if (companyBlock.showTagline && company.tagline.trim()) {
      drawTextLineSmart(doc, {
        text: company.tagline.trim(),
        xMm: anchorX,
        yMm: cy,
        maxWidthMm: companyBlock.wMm,
        fontSizePt: typography.taglineSizePt,
        fontFamily: typography.contactFont,
        italic: true,
        colorHex: companyMutedColor,
        align: companyBlock.align,
      });
      cy += typography.taglineSizePt * PT_TO_MM * 1.3;
    }

    if (companyBlock.showDescription && company.description.trim()) {
      drawTextLineSmart(doc, {
        text: company.description.trim(),
        xMm: anchorX,
        yMm: cy,
        maxWidthMm: companyBlock.wMm,
        fontSizePt: Math.max(6.8, typography.taglineSizePt - 0.4),
        fontFamily: typography.contactFont,
        colorHex: companyMutedColor,
        align: companyBlock.align,
      });
      cy += typography.taglineSizePt * PT_TO_MM * 1.25;
    }

    if (companyBlock.showRegNo && company.registrationNo.trim()) {
      drawTextLineSmart(doc, {
        text: `Reg. No: ${company.registrationNo.trim()}`,
        xMm: anchorX,
        yMm: cy,
        maxWidthMm: companyBlock.wMm,
        fontSizePt: Math.max(6.8, typography.contactSizePt - 0.5),
        fontFamily: typography.contactFont,
        colorHex: companyMutedColor,
        align: companyBlock.align,
      });
    }
  }

  // 7. Contact Info Block
  if (contactBlock.visible) {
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

    const cSize = typography.contactSizePt;
    const cColor = headerIsDark ? '#F1F5F9' : colors.mutedText;

    if (contactBlock.layout === 'inline') {
      const joined = contactEntries.map((e) => e.text).join('   •   ');
      const anchorX =
        contactBlock.align === 'center'
          ? contactBlock.xMm + contactBlock.wMm / 2
          : contactBlock.align === 'right'
            ? contactBlock.xMm + contactBlock.wMm
            : contactBlock.xMm;
      drawTextLineSmart(doc, {
        text: joined,
        xMm: anchorX,
        yMm: contactBlock.yMm + cSize * PT_TO_MM,
        maxWidthMm: contactBlock.wMm,
        fontSizePt: cSize,
        fontFamily: typography.contactFont,
        colorHex: cColor,
        align: contactBlock.align,
      });
    } else {
      let rowY = contactBlock.yMm + cSize * PT_TO_MM;
      for (const entry of contactEntries.slice(0, 5)) {
        const iconPad = contactBlock.showIcons ? 4 : 0;
        const lines = doc.splitTextToSize(entry.text, Math.max(24, contactBlock.wMm - iconPad));
        for (let i = 0; i < lines.length; i++) {
          if (i === 0 && contactBlock.showIcons) {
            const iconX =
              contactBlock.align === 'right'
                ? contactBlock.xMm + contactBlock.wMm - 1.4
                : contactBlock.xMm + 1.4;
            drawMiniVectorIcon(doc, entry.icon, iconX, rowY - 1, 2.5, colors.contactIcon);
          }
          const textX =
            contactBlock.align === 'right'
              ? contactBlock.xMm + contactBlock.wMm - (contactBlock.showIcons ? 4.2 : 0)
              : contactBlock.align === 'center'
                ? contactBlock.xMm + contactBlock.wMm / 2
                : contactBlock.xMm + (contactBlock.showIcons ? 4.2 : 0);

          drawTextLineSmart(doc, {
            text: lines[i],
            xMm: textX,
            yMm: rowY,
            maxWidthMm: contactBlock.wMm - iconPad,
            fontSizePt: cSize,
            fontFamily: typography.contactFont,
            colorHex: cColor,
            align: contactBlock.align,
          });
          rowY += cSize * PT_TO_MM * 1.42;
        }
      }
    }
  }

  // 8. Header Divider Line
  if (layout.headerDivider.visible) {
    const startX = Math.max(0, layout.headerDivider.insetLeftMm);
    const endX = A4_WIDTH_MM - Math.max(0, layout.headerDivider.insetRightMm);
    const y = layout.headerDivider.yMm;
    doc.setDrawColor(...hexToRgb(colors.divider));
    doc.setLineWidth(Math.max(0.2, layout.headerDivider.thicknessMm || 0.5));
    if (layout.headerDivider.style === 'double') {
      doc.line(startX, y, endX, y);
      doc.setLineWidth(Math.max(0.15, (layout.headerDivider.thicknessMm || 0.5) * 0.55));
      doc.line(startX, y + 1.1, endX, y + 1.1);
    } else if (layout.headerDivider.style === 'dashed') {
      (doc as unknown as { setLineDashPattern?: (p: number[], ph: number) => void }).setLineDashPattern?.(
        [2.2, 1.8],
        0
      );
      doc.line(startX, y, endX, y);
      (doc as unknown as { setLineDashPattern?: (p: number[], ph: number) => void }).setLineDashPattern?.([], 0);
    } else {
      doc.line(startX, y, endX, y);
    }
  }

  // 9. Footer Divider Line
  if (layout.footerDivider.visible) {
    const startX = Math.max(0, layout.footerDivider.insetLeftMm);
    const endX = A4_WIDTH_MM - Math.max(0, layout.footerDivider.insetRightMm);
    const y = A4_HEIGHT_MM - layout.footerDivider.yMmFromBottom;
    doc.setDrawColor(...hexToRgb(colors.divider));
    doc.setLineWidth(Math.max(0.2, layout.footerDivider.thicknessMm || 0.4));
    doc.line(startX, y, endX, y);
  }

  // 10. Footer Text & Page Numbering
  const darkFooter = isDarkHex(colors.footerBg) && layout.footerLayoutStyle !== 'hairline-split';
  const footerTextColor = darkFooter ? '#FFFFFF' : colors.mutedText;

  if (footerBlock.visible) {
    const parts: string[] = [];
    if (footerBlock.showRegNo && company.registrationNo.trim()) {
      parts.push(`Reg: ${company.registrationNo.trim()}`);
    }
    if (footerBlock.showAddress && company.address.trim()) {
      parts.push(company.address.trim());
    }
    if (footerBlock.showContact && company.phone.trim()) {
      parts.push(company.phone.trim());
    }
    if (footerBlock.showContact && company.email.trim()) {
      parts.push(company.email.trim());
    }
    if (footerBlock.showWebsite && company.website.trim()) {
      parts.push(company.website.trim());
    }
    if (footerBlock.showSocial && company.socialLinksText.trim()) {
      parts.push(company.socialLinksText.trim());
    }
    if (footerBlock.customFooterNote.trim()) {
      parts.push(footerBlock.customFooterNote.trim());
    }

    const lineText = parts.join('   •   ');
    const anchorX =
      footerBlock.align === 'center'
        ? footerBlock.xMm + footerBlock.wMm / 2
        : footerBlock.align === 'right'
          ? footerBlock.xMm + footerBlock.wMm
          : footerBlock.xMm;

    if (lineText) {
      drawTextLineSmart(doc, {
        text: lineText,
        xMm: anchorX,
        yMm: footerBlock.yMm + 2.5,
        maxWidthMm: footerBlock.wMm,
        fontSizePt: Math.max(6.8, typography.contactSizePt - 0.6),
        fontFamily: typography.contactFont,
        colorHex: footerTextColor,
        align: footerBlock.align,
      });
    }
  }

  if (layout.showPageNumbers && !skipPageNumbers) {
    drawPageNumberStamp(doc, design, pageIndex, totalPages);
  }
}

function drawPageNumberStamp(
  doc: jsPDF,
  design: LetterheadDesignConfig,
  pageIndex: number,
  totalPages: number
) {
  const { colors, typography, layout } = design;
  const darkFooter = isDarkHex(colors.footerBg) && layout.footerLayoutStyle !== 'hairline-split';
  const footerTextColor = darkFooter ? '#FFFFFF' : colors.mutedText;
  const pgLabel = `Page ${pageIndex} of ${totalPages}`;
  drawTextLineSmart(doc, {
    text: pgLabel,
    xMm: A4_WIDTH_MM - layout.marginRightMm,
    yMm: A4_HEIGHT_MM - 6.5,
    maxWidthMm: 45,
    fontSizePt: 7.2,
    fontFamily: typography.contactFont,
    colorHex: footerTextColor,
    align: 'right',
  });
}

function segmentsPlainText(segments: ParsedRichTextSegment[]): string {
  return segments.map((s) => s.text).join('');
}

export async function generateBlankLetterheadPdfBlob(
  design: LetterheadDesignConfig
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const logoAsset = design.logo.visible && design.logo.url ? await fetchImageAsPng(design.logo.url) : null;
  await drawLetterheadChromeOnPage(doc, design, 1, 1, logoAsset);

  return doc.output('blob');
}

export async function downloadBlankLetterheadPdf(
  design: LetterheadDesignConfig,
  filename?: string
): Promise<Blob> {
  const blob = await generateBlankLetterheadPdfBlob(design);
  const name = filename
    ? `${safeFileSegment(filename)}.pdf`
    : `${safeFileSegment(design.company.brandName)}_${safeFileSegment(design.templateName)}_Letterhead.pdf`;
  triggerBlobDownload(blob, name);
  return blob;
}

export async function generateLetterDocumentPdfBlob(
  letter: CorporateLetterDocument
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const design = letter.letterheadDesign;
  const { colors, typography, layout } = design;

  const logoAsset = design.logo.visible && design.logo.url ? await fetchImageAsPng(design.logo.url) : null;
  const signatureAsset = letter.signatureImageUrl
    ? await fetchImageAsPng(letter.signatureImageUrl, 480)
    : null;

  const marginLeft = Math.max(10, Math.min(35, layout.marginLeftMm || 18));
  const marginRight = Math.max(10, Math.min(35, layout.marginRightMm || 18));
  const contentWidth = A4_WIDTH_MM - marginLeft - marginRight;
  const firstPageStartY = Math.max(30, layout.contentStartYmm || 48);
  const continuationStartY = Math.max(30, layout.contentStartYmm || 48);
  const pageBottomLimit = A4_HEIGHT_MM - Math.max(18, (layout.footerHeightMm || 18) + 6);

  const bodySize = Math.max(8, Math.min(14, typography.bodySizePt || 10.2));
  const lineStepMm = bodySize * PT_TO_MM * Math.max(1.2, Math.min(2.1, typography.lineHeight || 1.55));
  const paragraphGapMm = Math.max(1.5, Math.min(8, letter.paragraphSpacingMm ?? 3));

  let cursorY = firstPageStartY;
  let currentPageNo = 1;

  // Draw Letterhead background/header/footer chrome on Page 1 before writing letter body
  await drawLetterheadChromeOnPage(doc, design, 1, 1, logoAsset, true);

  const addFreshPage = async () => {
    doc.addPage();
    currentPageNo += 1;
    await drawLetterheadChromeOnPage(doc, design, currentPageNo, currentPageNo, logoAsset, true);
    cursorY = continuationStartY;
  };

  const ensureSpace = async (neededMm: number) => {
    if (cursorY + neededMm > pageBottomLimit) {
      await addFreshPage();
    }
  };

  // === Date & Reference Line ===
  if (letter.showDateAndRef && (letter.letterDate.trim() || letter.referenceNumber.trim())) {
    await ensureSpace(8);
    if (letter.referenceNumber.trim()) {
      drawTextLineSmart(doc, {
        text: `Ref: ${letter.referenceNumber.trim()}`,
        xMm: marginLeft,
        yMm: cursorY,
        maxWidthMm: contentWidth * 0.6,
        fontSizePt: bodySize - 0.5,
        fontFamily: typography.bodyFont,
        bold: true,
        colorHex: colors.primary,
        align: 'left',
      });
    }
    if (letter.letterDate.trim()) {
      drawTextLineSmart(doc, {
        text: `Date: ${letter.letterDate.trim()}`,
        xMm: A4_WIDTH_MM - marginRight,
        yMm: cursorY,
        maxWidthMm: contentWidth * 0.4,
        fontSizePt: bodySize - 0.5,
        fontFamily: typography.bodyFont,
        bold: true,
        colorHex: colors.bodyText,
        align: 'right',
      });
    }
    cursorY += lineStepMm + 2.5;
  }

  // === Recipient Block ===
  if (letter.showRecipientBlock) {
    const recLines = [
      letter.recipientName.trim(),
      letter.recipientCompany.trim(),
      ...letter.recipientAddress
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
      letter.recipientEmail.trim() ? `Email: ${letter.recipientEmail.trim()}` : '',
      letter.recipientPhone?.trim() ? `Tel: ${letter.recipientPhone.trim()}` : '',
    ].filter(Boolean);

    if (recLines.length > 0) {
      await ensureSpace(recLines.length * lineStepMm + 4);
      for (let idx = 0; idx < recLines.length; idx++) {
        const line = recLines[idx];
        const wrapped = doc.splitTextToSize(line, contentWidth * 0.68);
        for (const wLine of wrapped) {
          await ensureSpace(lineStepMm);
          drawTextLineSmart(doc, {
            text: wLine,
            xMm: marginLeft,
            yMm: cursorY,
            maxWidthMm: contentWidth * 0.72,
            fontSizePt: bodySize - 0.2,
            fontFamily: typography.bodyFont,
            bold: idx === 0 || idx === 1,
            colorHex: colors.bodyText,
            align: 'left',
          });
          cursorY += lineStepMm * 0.92;
        }
      }
      cursorY += 3;
    }
  }

  // === Subject Line ===
  if (letter.subject.trim()) {
    const subjectFull = `Subject: ${letter.subject.trim()}`;
    const wrappedSub = doc.splitTextToSize(subjectFull, contentWidth);
    await ensureSpace(wrappedSub.length * lineStepMm + 4);
    for (const sLine of wrappedSub) {
      drawTextLineSmart(doc, {
        text: sLine,
        xMm: marginLeft,
        yMm: cursorY,
        maxWidthMm: contentWidth,
        fontSizePt: bodySize + 0.6,
        fontFamily: typography.headingFont,
        bold: true,
        colorHex: colors.primary,
        align: 'left',
      });
      cursorY += lineStepMm * 1.05;
    }
    doc.setDrawColor(...hexToRgb(colors.divider));
    doc.setLineWidth(0.25);
    doc.line(marginLeft, cursorY - 2, marginLeft + Math.min(contentWidth, 72), cursorY - 2);
    cursorY += 3;
  }

  // === Salutation ===
  if (letter.salutation.trim()) {
    await ensureSpace(lineStepMm + 2);
    drawTextLineSmart(doc, {
      text: letter.salutation.trim(),
      xMm: marginLeft,
      yMm: cursorY,
      maxWidthMm: contentWidth,
      fontSizePt: bodySize,
      fontFamily: typography.bodyFont,
      bold: false,
      colorHex: colors.bodyText,
      align: 'left',
    });
    cursorY += lineStepMm + paragraphGapMm * 0.7;
  }

  // === Rich-Text Body Blocks ===
  const blocks: ParsedDocumentBlock[] = parseLetterHtmlToBlocks(letter.bodyHtml);

  const renderStyledSegments = async (
    segments: ParsedRichTextSegment[],
    opts: {
      fontSizePt: number;
      fontFamily: LetterheadFontFamily;
      align: 'left' | 'center' | 'right' | 'justify';
      indentMm?: number;
      prefix?: string;
      forceBold?: boolean;
      forceItalic?: boolean;
    }
  ) => {
    const indent = opts.indentMm || 0;
    const availW = Math.max(24, contentWidth - indent);
    const xStart = marginLeft + indent;
    const combinedText = (opts.prefix || '') + segmentsPlainText(segments);
    if (!combinedText.trim()) {
      cursorY += lineStepMm * 0.65;
      return;
    }

    const dominantBold = opts.forceBold || segments.every((s) => s.bold);
    const dominantItalic = opts.forceItalic || segments.every((s) => s.italic);
    const dominantColor = segments.find((s) => s.color)?.color || colors.bodyText;
    const pdfAlign = opts.align === 'justify' ? 'left' : opts.align;

    const lines = doc.splitTextToSize(combinedText, availW);
    for (let i = 0; i < lines.length; i++) {
      await ensureSpace(lineStepMm);
      const anchorX =
        pdfAlign === 'center'
          ? xStart + availW / 2
          : pdfAlign === 'right'
            ? xStart + availW
            : xStart;

      drawTextLineSmart(doc, {
        text: lines[i],
        xMm: anchorX,
        yMm: cursorY,
        maxWidthMm: availW,
        fontSizePt: opts.fontSizePt,
        fontFamily: opts.fontFamily,
        bold: dominantBold,
        italic: dominantItalic,
        colorHex: dominantColor,
        align: pdfAlign,
      });

      if (segments.some((s) => s.underline) && !NON_LATIN1_RE.test(lines[i])) {
        doc.setFont(mapPdfFont(opts.fontFamily), dominantBold ? 'bold' : 'normal');
        doc.setFontSize(opts.fontSizePt);
        const w = Math.min(availW, doc.getTextWidth(lines[i]));
        const uX =
          pdfAlign === 'center'
            ? anchorX - w / 2
            : pdfAlign === 'right'
              ? anchorX - w
              : anchorX;
        doc.setDrawColor(...hexToRgb(dominantColor));
        doc.setLineWidth(0.2);
        doc.line(uX, cursorY + 0.8, uX + w, cursorY + 0.8);
      }

      cursorY += opts.fontSizePt * PT_TO_MM * (typography.lineHeight || 1.55);
    }
  };

  for (const block of blocks) {
    if (block.kind === 'page-break') {
      await addFreshPage();
      continue;
    }

    if (block.kind === 'rule') {
      await ensureSpace(5);
      doc.setDrawColor(...hexToRgb(colors.border));
      doc.setLineWidth(0.3);
      doc.line(marginLeft, cursorY, A4_WIDTH_MM - marginRight, cursorY);
      cursorY += 4;
      continue;
    }

    if (block.kind === 'heading') {
      const hSize = block.level === 1 ? bodySize + 3.2 : block.level === 2 ? bodySize + 1.8 : bodySize + 0.8;
      await ensureSpace(10);
      await renderStyledSegments(block.segments, {
        fontSizePt: hSize,
        fontFamily: typography.headingFont,
        align: block.align,
        forceBold: true,
      });
      cursorY += paragraphGapMm * 0.6;
      continue;
    }

    if (block.kind === 'list-item') {
      const bullet = block.ordered ? `${block.index}. ` : '•  ';
      await renderStyledSegments(block.segments, {
        fontSizePt: bodySize,
        fontFamily: typography.bodyFont,
        align: block.align,
        indentMm: 5,
        prefix: bullet,
      });
      cursorY += paragraphGapMm * 0.35;
      continue;
    }

    if (block.kind === 'blockquote') {
      const startY = cursorY - 2;
      await renderStyledSegments(block.segments, {
        fontSizePt: bodySize,
        fontFamily: typography.bodyFont,
        align: 'left',
        indentMm: 6,
        forceItalic: true,
      });
      doc.setDrawColor(...hexToRgb(colors.accent));
      doc.setLineWidth(0.9);
      doc.line(marginLeft + 2, startY, marginLeft + 2, Math.max(startY + 2, cursorY - 2));
      cursorY += paragraphGapMm * 0.6;
      continue;
    }

    if (block.kind === 'table') {
      const rows = block.rows;
      const colCount = Math.max(...rows.map((r) => r.cells.length), 1);
      const colW = contentWidth / colCount;
      for (const row of rows) {
        const wrappedCells = row.cells.map((cell) =>
          doc.splitTextToSize(cell || ' ', Math.max(12, colW - 4))
        );
        const maxLines = Math.max(...wrappedCells.map((wc) => wc.length), 1);
        const rowH = maxLines * (bodySize * PT_TO_MM * 1.32) + 3.2;
        await ensureSpace(rowH + 1);

        if (row.isHeader) {
          doc.setFillColor(...hexToRgb(colors.primary));
        } else {
          doc.setFillColor(250, 251, 250);
        }
        doc.setDrawColor(...hexToRgb(colors.border));
        doc.setLineWidth(0.22);

        for (let c = 0; c < colCount; c++) {
          const cellX = marginLeft + c * colW;
          doc.rect(cellX, cursorY - 3.2, colW, rowH, 'FD');
          const lines = wrappedCells[c] || [' '];
          lines.forEach((ln: string, li: number) => {
            drawTextLineSmart(doc, {
              text: ln,
              xMm: cellX + 2,
              yMm: cursorY + li * (bodySize * PT_TO_MM * 1.3),
              maxWidthMm: colW - 4,
              fontSizePt: bodySize - 0.8,
              fontFamily: typography.bodyFont,
              bold: row.isHeader,
              colorHex: row.isHeader ? '#FFFFFF' : colors.bodyText,
              align: 'left',
            });
          });
        }
        cursorY += rowH;
      }
      cursorY += paragraphGapMm;
      continue;
    }

    if (block.kind === 'image') {
      const imgAsset = await fetchImageAsPng(block.src, 800);
      if (imgAsset) {
        const maxW = Math.min(contentWidth, 120);
        const drawW = Math.min(maxW, Math.max(36, imgAsset.widthPx * 0.16));
        const drawH = Math.min(82, drawW / imgAsset.aspectRatio);
        await ensureSpace(drawH + 6);
        doc.addImage(imgAsset.dataUrl, 'PNG', marginLeft, cursorY - 2, drawW, drawH);
        cursorY += drawH + 4;
      }
      continue;
    }

    // Standard paragraph
    await renderStyledSegments(block.segments, {
      fontSizePt: bodySize,
      fontFamily: typography.bodyFont,
      align: block.align || typography.bodyAlign || 'left',
    });
    cursorY += paragraphGapMm;
  }

  // === Closing & Signatory Block ===
  if (letter.showSignatureBlock || letter.closingStatement.trim()) {
    const neededSigH = signatureAsset ? 34 : 24;
    await ensureSpace(neededSigH);
    cursorY += 3;

    if (letter.closingStatement.trim()) {
      drawTextLineSmart(doc, {
        text: letter.closingStatement.trim(),
        xMm: marginLeft,
        yMm: cursorY,
        maxWidthMm: contentWidth,
        fontSizePt: bodySize,
        fontFamily: typography.bodyFont,
        colorHex: colors.bodyText,
        align: 'left',
      });
      cursorY += 5;
    }

    if (letter.showSignatureBlock) {
      if (signatureAsset) {
        const sigH = 14;
        const sigW = Math.min(48, sigH * signatureAsset.aspectRatio);
        doc.addImage(signatureAsset.dataUrl, 'PNG', marginLeft, cursorY, sigW, sigH);
        cursorY += sigH + 2;
      } else {
        cursorY += 9;
      }

      doc.setDrawColor(...hexToRgb(colors.border));
      doc.setLineWidth(0.28);
      doc.line(marginLeft, cursorY, marginLeft + 54, cursorY);
      cursorY += 4.2;

      if (letter.signatoryName.trim()) {
        drawTextLineSmart(doc, {
          text: letter.signatoryName.trim(),
          xMm: marginLeft,
          yMm: cursorY,
          maxWidthMm: 95,
          fontSizePt: bodySize,
          fontFamily: typography.headingFont,
          bold: true,
          colorHex: colors.primary,
          align: 'left',
        });
        cursorY += 4.2;
      }
      if (letter.signatoryDesignation.trim()) {
        drawTextLineSmart(doc, {
          text: letter.signatoryDesignation.trim(),
          xMm: marginLeft,
          yMm: cursorY,
          maxWidthMm: 110,
          fontSizePt: Math.max(7.8, bodySize - 1.2),
          fontFamily: typography.bodyFont,
          colorHex: colors.mutedText,
          align: 'left',
        });
      }
    }
  }

  // Stamp Page X of Y onto every page if enabled
  if (layout.showPageNumbers) {
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      drawPageNumberStamp(doc, design, p, totalPages);
    }
  }

  return doc.output('blob');
}

export async function downloadLetterDocumentPdf(
  letter: CorporateLetterDocument
): Promise<Blob> {
  const blob = await generateLetterDocumentPdfBlob(letter);
  const baseName =
    letter.referenceNumber.trim() ||
    letter.subject.trim() ||
    letter.recipientName.trim() ||
    'HI_OPPA_Letter';
  triggerBlobDownload(blob, `${safeFileSegment(baseName)}.pdf`);
  return blob;
}
