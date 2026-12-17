const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'span',
  'div',
  'hr',
  'img',
]);

const SAFE_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|transparent|inherit)$/;

const SAFE_FONT_RE = /^[a-zA-Z0-9\s,'"-]{1,90}$/;
const SAFE_ALIGN_RE = /^(left|center|right|justify)$/;
const SAFE_SIZE_RE = /^\d{1,3}(\.\d+)?(px|pt|em|rem|mm)$/;
const SAFE_LINE_HEIGHT_RE = /^(\d(\.\d+)?|\d{2,3}%|\d{1,3}px)$/;
const SAFE_MARGIN_RE = /^\d{1,3}(\.\d+)?(px|em|mm)$/;

export function isSafeHttpOrImageUrl(raw: string, allowDataImage = false): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (allowDataImage) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed.length <= 2_500_000;
    }
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeInlineStyle(rawStyle: string): string {
  if (!rawStyle) return '';
  const parts = rawStyle.split(';');
  const safeParts: string[] = [];

  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (prop === 'color' || prop === 'background-color') {
      if (SAFE_COLOR_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'font-family') {
      if (SAFE_FONT_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'font-size') {
      if (SAFE_SIZE_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'text-align') {
      if (SAFE_ALIGN_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'line-height') {
      if (SAFE_LINE_HEIGHT_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'margin-left' || prop === 'padding-left') {
      if (SAFE_MARGIN_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'margin-bottom' || prop === 'margin-top') {
      if (SAFE_MARGIN_RE.test(val)) safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'font-weight' && /^(normal|bold|[1-9]00)$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'font-style' && /^(normal|italic)$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (
      prop === 'text-decoration' &&
      /^(none|underline|line-through)$/.test(val)
    ) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'width' && /^\d{1,3}%$|^\d{1,4}px$|^\d{1,3}mm$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'border-collapse' && val === 'collapse') {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === 'border' && /^1px solid #[0-9a-fA-F]{3,6}$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    }
  }

  return safeParts.join('; ');
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Sanitizes rich-text HTML authored inside the document editor before rendering
 * or persisting to Firestore. Runs safely in both browser DOM and SSR/Node.
 */
export function sanitizeLetterHtml(rawHtml: string): string {
  const input = String(rawHtml || '').trim();
  if (!input) return '<p></p>';

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    // Strip dangerous blocks server-side if called outside DOM
    return input
      .replace(/<\s*(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
      .replace(/<\s*(script|style|iframe|object|embed|svg|math)[^>]*\/?\s*>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '')
      .slice(0, 60000);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(input, 'text/html');

  const serializeNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'iframe' ||
      tag === 'object' ||
      tag === 'embed' ||
      tag === 'svg' ||
      tag === 'math'
    ) {
      return '';
    }

    const childrenHtml = Array.from(el.childNodes).map(serializeNode).join('');

    if (!ALLOWED_TAGS.has(tag)) {
      return childrenHtml;
    }

    if (tag === 'br') return '<br />';
    if (tag === 'hr') {
      const cls = el.getAttribute('data-page-break') === 'true' ? ' data-page-break="true"' : '';
      return `<hr${cls} />`;
    }

    const attrs: string[] = [];

    if (tag === 'div' && el.getAttribute('data-page-break') === 'true') {
      return '<div data-page-break="true" class="letter-page-break">--- Page Break ---</div>';
    }

    const styleAttr = el.getAttribute('style');
    if (styleAttr) {
      const cleanStyle = sanitizeInlineStyle(styleAttr);
      if (cleanStyle) attrs.push(`style="${escapeAttr(cleanStyle)}"`);
    }

    const alignAttr = el.getAttribute('align');
    if (alignAttr && SAFE_ALIGN_RE.test(alignAttr.toLowerCase())) {
      attrs.push(`align="${alignAttr.toLowerCase()}"`);
    }

    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      if (isSafeHttpOrImageUrl(href, false)) {
        attrs.push(`href="${escapeAttr(href)}"`);
        attrs.push('target="_blank"');
        attrs.push('rel="noopener noreferrer"');
      }
    }

    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (!isSafeHttpOrImageUrl(src, true)) {
        return '';
      }
      attrs.push(`src="${escapeAttr(src)}"`);
      const alt = (el.getAttribute('alt') || 'Embedded image').slice(0, 120);
      attrs.push(`alt="${escapeAttr(alt)}"`);
      return `<img ${attrs.join(' ')} />`;
    }

    if (tag === 'td' || tag === 'th') {
      const colspan = Number(el.getAttribute('colspan') || 1);
      if (Number.isInteger(colspan) && colspan > 1 && colspan <= 12) {
        attrs.push(`colspan="${colspan}"`);
      }
    }

    const attrString = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return `<${tag}${attrString}>${childrenHtml}</${tag}>`;
  };

  const sanitized = Array.from(doc.body.childNodes).map(serializeNode).join('');
  return (sanitized || '<p></p>').slice(0, 60000);
}

export interface ParsedRichTextSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color?: string;
  href?: string;
}

export type ParsedDocumentBlock =
  | {
      kind: 'paragraph' | 'heading';
      level?: 1 | 2 | 3;
      align: 'left' | 'center' | 'right' | 'justify';
      segments: ParsedRichTextSegment[];
    }
  | {
      kind: 'list-item';
      ordered: boolean;
      index: number;
      align: 'left' | 'center' | 'right' | 'justify';
      segments: ParsedRichTextSegment[];
    }
  | {
      kind: 'blockquote';
      segments: ParsedRichTextSegment[];
    }
  | {
      kind: 'table';
      rows: Array<{ cells: string[]; isHeader: boolean }>;
    }
  | {
      kind: 'image';
      src: string;
      alt: string;
    }
  | {
      kind: 'rule';
    }
  | {
      kind: 'page-break';
    };

function extractSegments(
  node: Node,
  state: { bold: boolean; italic: boolean; underline: boolean; color?: string; href?: string },
  out: ParsedRichTextSegment[]
) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent || '').replace(/\u00a0/g, ' ');
    if (text.length > 0) {
      out.push({ text, ...state });
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    out.push({ text: '\n', ...state });
    return;
  }

  const nextState = { ...state };
  if (tag === 'strong' || tag === 'b' || el.style.fontWeight === 'bold' || Number(el.style.fontWeight) >= 600) {
    nextState.bold = true;
  }
  if (tag === 'em' || tag === 'i' || el.style.fontStyle === 'italic') {
    nextState.italic = true;
  }
  if (tag === 'u' || el.style.textDecoration.includes('underline')) {
    nextState.underline = true;
  }
  if (el.style.color) {
    nextState.color = el.style.color;
  }
  if (tag === 'a') {
    const href = el.getAttribute('href');
    if (href) nextState.href = href;
  }

  Array.from(el.childNodes).forEach((child) => extractSegments(child, nextState, out));
}

function getBlockAlign(el: HTMLElement): 'left' | 'center' | 'right' | 'justify' {
  const styleAlign = el.style.textAlign || el.getAttribute('align') || '';
  if (styleAlign === 'center' || styleAlign === 'right' || styleAlign === 'justify') {
    return styleAlign;
  }
  return 'left';
}

/**
 * Parses sanitized letter HTML into structured blocks so pagination preview
 * and vector PDF export share deterministic block layout & page breaks.
 */
export function parseLetterHtmlToBlocks(rawHtml: string): ParsedDocumentBlock[] {
  const safeHtml = sanitizeLetterHtml(rawHtml);
  const blocks: ParsedDocumentBlock[] = [];

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    const stripped = safeHtml
      .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '');
    for (const line of stripped.split(/\n+/)) {
      const trimmed = line.trim();
      if (trimmed) {
        blocks.push({
          kind: 'paragraph',
          align: 'left',
          segments: [{ text: trimmed, bold: false, italic: false, underline: false }],
        });
      }
    }
    return blocks;
  }

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html');

  const walkBlock = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').trim();
      if (text) {
        blocks.push({
          kind: 'paragraph',
          align: 'left',
          segments: [{ text, bold: false, italic: false, underline: false }],
        });
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.getAttribute('data-page-break') === 'true' || el.classList.contains('letter-page-break')) {
      blocks.push({ kind: 'page-break' });
      return;
    }

    if (tag === 'hr') {
      blocks.push({ kind: 'rule' });
      return;
    }

    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (src) {
        blocks.push({ kind: 'image', src, alt: el.getAttribute('alt') || 'Image' });
      }
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const segs: ParsedRichTextSegment[] = [];
      extractSegments(el, { bold: true, italic: false, underline: false }, segs);
      if (segs.length > 0) {
        blocks.push({
          kind: 'heading',
          level: tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3,
          align: getBlockAlign(el),
          segments: segs,
        });
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const ordered = tag === 'ol';
      let idx = 1;
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          const segs: ParsedRichTextSegment[] = [];
          extractSegments(child, { bold: false, italic: false, underline: false }, segs);
          blocks.push({
            kind: 'list-item',
            ordered,
            index: idx++,
            align: getBlockAlign(child as HTMLElement),
            segments: segs,
          });
        }
      });
      return;
    }

    if (tag === 'blockquote') {
      const segs: ParsedRichTextSegment[] = [];
      extractSegments(el, { bold: false, italic: true, underline: false }, segs);
      if (segs.length > 0) {
        blocks.push({ kind: 'blockquote', segments: segs });
      }
      return;
    }

    if (tag === 'table') {
      const rows: Array<{ cells: string[]; isHeader: boolean }> = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const ths = Array.from(tr.querySelectorAll('th'));
        const tds = Array.from(tr.querySelectorAll('td'));
        const cells = (ths.length > 0 ? ths : tds).map((c) => (c.textContent || '').trim());
        if (cells.length > 0) {
          rows.push({ cells, isHeader: ths.length > 0 });
        }
      });
      if (rows.length > 0) {
        blocks.push({ kind: 'table', rows });
      }
      return;
    }

    if (tag === 'div') {
      const hasBlockChildren = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'table', 'blockquote', 'hr'].includes(
          c.tagName.toLowerCase()
        )
      );
      if (hasBlockChildren) {
        Array.from(el.childNodes).forEach(walkBlock);
        return;
      }
    }

    const nestedImg = el.querySelector('img');
    if (nestedImg && (el.textContent || '').trim().length === 0) {
      const src = nestedImg.getAttribute('src') || '';
      if (src) {
        blocks.push({ kind: 'image', src, alt: nestedImg.getAttribute('alt') || 'Image' });
      }
      return;
    }

    const segs: ParsedRichTextSegment[] = [];
    extractSegments(el, { bold: false, italic: false, underline: false }, segs);
    blocks.push({
      kind: 'paragraph',
      align: getBlockAlign(el),
      segments: segs.length > 0 ? segs : [{ text: ' ', bold: false, italic: false, underline: false }],
    });
  };

  Array.from(doc.body.childNodes).forEach(walkBlock);
  return blocks;
}

/**
 * Splits structured document HTML into visual page slices honoring explicit page
 * breaks and estimated height budgets per A4 page so multi-page editor previews
 * mirror the exported PDF pagination cleanly.
 */
export function splitHtmlIntoPageChunks(
  rawHtml: string,
  firstPageMaxLines = 27,
  continuationPageMaxLines = 36
): string[] {
  const safeHtml = sanitizeLetterHtml(rawHtml);
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return [safeHtml];
  }

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
  const topNodes = Array.from(doc.body.childNodes);
  if (topNodes.length === 0) return ['<p></p>'];

  const serializer = new XMLSerializer();
  const pages: string[] = [];
  let currentParts: string[] = [];
  let usedLines = 0;
  let currentLimit = firstPageMaxLines;

  const estimateNodeLines = (node: Node): number => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || '').trim().length;
      return len === 0 ? 0 : Math.max(1, Math.ceil(len / 86));
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return 0;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'hr') return 1.5;
    if (tag === 'img') return 9;
    if (tag === 'table') {
      const trCount = Math.max(1, el.querySelectorAll('tr').length);
      return trCount * 1.8 + 1.2;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.querySelectorAll('li'));
      return items.reduce(
        (sum, li) => sum + Math.max(1.2, Math.ceil((li.textContent || '').length / 78) * 1.25),
        0.8
      );
    }
    const text = (el.textContent || '').trim();
    if (!text) return 0.9;
    const brCount = el.querySelectorAll('br').length;
    const charsPerLine = tag.startsWith('h') ? 54 : 84;
    return Math.max(1, Math.ceil(text.length / charsPerLine) + brCount) * (tag.startsWith('h') ? 1.5 : 1.18);
  };

  const flushPage = () => {
    if (currentParts.length > 0) {
      pages.push(currentParts.join(''));
      currentParts = [];
      usedLines = 0;
      currentLimit = continuationPageMaxLines;
    }
  };

  for (const node of topNodes) {
    if (
      node.nodeType === Node.ELEMENT_NODE &&
      ((node as HTMLElement).getAttribute('data-page-break') === 'true' ||
        (node as HTMLElement).classList.contains('letter-page-break'))
    ) {
      if (currentParts.length === 0) {
        pages.push('<p>&nbsp;</p>');
        usedLines = 0;
        currentLimit = continuationPageMaxLines;
      } else {
        flushPage();
      }
      continue;
    }

    const htmlFrag =
      node.nodeType === Node.TEXT_NODE
        ? `<p>${escapeHtml(node.textContent || '')}</p>`
        : serializer.serializeToString(node);

    const est = estimateNodeLines(node);
    if (currentParts.length > 0 && usedLines + est > currentLimit) {
      flushPage();
    }

    currentParts.push(htmlFrag);
    usedLines += est;
  }

  if (currentParts.length > 0) {
    pages.push(currentParts.join(''));
  }

  return pages.length > 0 ? pages : ['<p></p>'];
}
