import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isSafeHttpOrImageUrl,
  parseLetterHtmlToBlocks,
  sanitizeLetterHtml,
} from '../letterhead-sanitize';
import {
  BUSINESS_LETTER_TEMPLATES,
  LETTERHEAD_COLOR_PRESETS,
  LETTERHEAD_FONT_OPTIONS,
  LETTERHEAD_TEMPLATES_META,
  buildDefaultCompanyInfo,
  createBlankLetterheadDesign,
  createDefaultLetterDocument,
  createLetterheadDesignFromTemplate,
} from '../letterhead-templates';

describe('Letterhead Generator Templates & Config', () => {
  it('provides 10 distinct corporate templates with calibrated A4 layouts', () => {
    assert.equal(LETTERHEAD_TEMPLATES_META.length, 10);
    const ids = new Set(LETTERHEAD_TEMPLATES_META.map((t) => t.id));
    assert.equal(ids.size, 10);

    for (const meta of LETTERHEAD_TEMPLATES_META) {
      const design = createLetterheadDesignFromTemplate(meta.id);
      assert.equal(design.templateId, meta.id);
      assert.ok(design.layout.marginLeftMm >= 10);
      assert.ok(design.layout.marginRightMm >= 10);
      assert.ok(design.layout.contentStartYmm > 30);
    }
  });

  it('creates a clean blank custom canvas without pre-filled decorative shapes', () => {
    const blank = createBlankLetterheadDesign();
    assert.equal(blank.templateId, 'blank-custom');
    assert.deepEqual(blank.elements, []);
    assert.equal(blank.logo.aspectLocked, true);
  });

  it('preserves authentic HI OPPA & HETL company info without inventing URLs', () => {
    const info = buildDefaultCompanyInfo();
    assert.equal(info.brandName, 'HI OPPA');
    assert.equal(info.legalName, 'HANGUK ECO TRADE LANKA PRIVATE LIMITED');
    assert.equal(info.registrationNo, 'PV 00294812');
    assert.equal(info.email, 'hioppa.lk@gmail.com');
    assert.equal(info.website, '');
  });

  it('includes 8 color presets, 10 business letter presets, and Sinhala Unicode fonts', () => {
    assert.equal(LETTERHEAD_COLOR_PRESETS.length, 8);
    assert.equal(BUSINESS_LETTER_TEMPLATES.length, 10);
    const fontValues = LETTERHEAD_FONT_OPTIONS.map((f) => f.value);
    assert.ok(fontValues.includes('Noto Sans Sinhala'));
    assert.ok(fontValues.includes('Noto Serif Sinhala'));
  });

  it('builds a valid default corporate letter document linked to design snapshot', () => {
    const design = createLetterheadDesignFromTemplate('luxury-business');
    const doc = createDefaultLetterDocument(design);
    assert.equal(doc.status, 'draft');
    assert.equal(doc.letterheadDesign.templateId, 'luxury-business');
    assert.ok(doc.referenceNumber.startsWith('HETL/LTR/'));
  });
});

describe('Letterhead HTML Sanitization & Block Parsing', () => {
  it('strips dangerous scripts, event handlers, and javascript: URIs', () => {
    const dirty =
      '<p onclick="alert(1)">Hello</p><script>evil()</script><a href="javascript:alert(1)">Bad</a>';
    const clean = sanitizeLetterHtml(dirty);
    assert.ok(!clean.includes('<script'));
    assert.ok(!clean.includes('onclick'));
    assert.ok(!clean.includes('javascript:'));
    assert.ok(clean.includes('Hello'));
  });

  it('validates safe HTTP/image URLs accurately', () => {
    assert.equal(isSafeHttpOrImageUrl('/assets/hi-oppa-logo.png'), true);
    assert.equal(isSafeHttpOrImageUrl('https://hioppa.lk/logo.png'), true);
    assert.equal(isSafeHttpOrImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpOrImageUrl('//evil.example/x.png'), false);
  });

  it('parses structured paragraphs safely in headless test environments', () => {
    const blocks = parseLetterHtmlToBlocks('<p>First line</p><p>Second line</p>');
    assert.equal(blocks.length, 2);
    assert.equal(blocks[0].kind, 'paragraph');
  });
});
