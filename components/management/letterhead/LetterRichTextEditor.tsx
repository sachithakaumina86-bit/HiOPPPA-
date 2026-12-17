'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Download,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Indent,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Outdent,
  Palette,
  Printer,
  Quote,
  Redo2,
  Save,
  Scissors,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { downloadLetterDocumentPdf } from '@/lib/letterhead-pdf';
import { sanitizeLetterHtml, splitHtmlIntoPageChunks } from '@/lib/letterhead-sanitize';
import {
  BUSINESS_LETTER_TEMPLATES,
  LETTERHEAD_FONT_OPTIONS,
} from '@/lib/letterhead-templates';
import {
  CorporateLetterDocument,
  LetterCategory,
  RecipientSourceType,
} from '@/lib/letterhead-types';
import { CustomerRecord, SupplierRecord } from '@/lib/types';
import { LetterheadPageCanvas } from './LetterheadPageCanvas';

interface LetterRichTextEditorProps {
  letter: CorporateLetterDocument;
  customers: CustomerRecord[];
  suppliers: SupplierRecord[];
  saving: boolean;
  isDirty: boolean;
  onChangeLetter: (next: CorporateLetterDocument) => void;
  onSaveLetter: (status: 'draft' | 'final') => Promise<void>;
  onStartNewLetter: () => void;
  onOpenDesigner: () => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

function compressUploadImage(file: File, maxDim = 680): Promise<string> {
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
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function LetterRichTextEditor({
  letter,
  customers,
  suppliers,
  saving,
  isDirty,
  onChangeLetter,
  onSaveLetter,
  onStartNewLetter,
  onOpenDesigner,
  onNotify,
}: LetterRichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const inlineImgRef = useRef<HTMLInputElement | null>(null);
  const signatureInputRef = useRef<HTMLInputElement | null>(null);
  const syncedLetterKeyRef = useRef<string>('');

  const [previewScale, setPreviewScale] = useState<number>(0.54);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [showLinkInput, setShowLinkInput] = useState<boolean>(false);
  const [linkUrlInput, setLinkUrlInput] = useState<string>('https://');
  const [showTableMenu, setShowTableMenu] = useState<boolean>(false);
  const [tableRows, setTableRows] = useState<number>(3);
  const [tableCols, setTableCols] = useState<number>(3);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BUSINESS_LETTER_TEMPLATES[0].id);

  // Sync contentEditable DOM safely when a new letter or preset loads
  const syncKey = `${letter.id || 'new'}::${letter.referenceNumber}::${selectedPresetId}`;
  useEffect(() => {
    if (!editorRef.current) return;
    if (syncedLetterKeyRef.current !== syncKey) {
      editorRef.current.innerHTML = sanitizeLetterHtml(letter.bodyHtml);
      syncedLetterKeyRef.current = syncKey;
    }
  }, [letter.bodyHtml, syncKey]);

  const commitEditorHtml = () => {
    if (!editorRef.current) return;
    const clean = sanitizeLetterHtml(editorRef.current.innerHTML);
    if (clean !== letter.bodyHtml) {
      onChangeLetter({ ...letter, bodyHtml: clean });
    }
  };

  const execCmd = (command: string, value?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(command, false, value);
      commitEditorHtml();
    } catch {
      // Fallback ignored cleanly if browser blocks command
    }
  };

  const insertHtmlAtCursor = (html: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand('insertHTML', false, html);
      commitEditorHtml();
    } catch {
      if (editorRef.current) {
        editorRef.current.innerHTML = sanitizeLetterHtml(editorRef.current.innerHTML + html);
        commitEditorHtml();
      }
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = BUSINESS_LETTER_TEMPLATES.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    const nextHtml = sanitizeLetterHtml(preset.bodyHtml);
    if (editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
      syncedLetterKeyRef.current = `${letter.id || 'new'}::${letter.referenceNumber}::${preset.id}`;
    }
    onChangeLetter({
      ...letter,
      category: preset.category,
      subject: preset.subject,
      salutation: preset.salutation,
      bodyHtml: nextHtml,
      closingStatement: preset.closingStatement,
    });
    onNotify('success', `Applied "${preset.title}" letter template.`);
  };

  const handleSelectRecipientRecord = (sourceType: RecipientSourceType, recordId: string) => {
    if (sourceType === 'manual' || !recordId) {
      onChangeLetter({
        ...letter,
        recipientSourceType: sourceType,
        recipientSourceId: undefined,
      });
      return;
    }

    if (sourceType === 'customer') {
      const cust = customers.find((c) => c.id === recordId);
      if (!cust) return;
      onChangeLetter({
        ...letter,
        recipientSourceType: 'customer',
        recipientSourceId: cust.id,
        recipientName: cust.name || '',
        recipientCompany: '',
        recipientAddress: [cust.addressLine, cust.city, cust.district].filter(Boolean).join(', '),
        recipientEmail: cust.email || '',
        recipientPhone: cust.phone || '',
      });
      return;
    }

    const sup = suppliers.find((s) => s.id === recordId);
    if (!sup) return;
    onChangeLetter({
      ...letter,
      recipientSourceType: 'supplier',
      recipientSourceId: sup.id,
      recipientName: sup.contactPerson || sup.companyName || '',
      recipientCompany: sup.companyName || '',
      recipientAddress: sup.country || '',
      recipientEmail: sup.email || '',
      recipientPhone: sup.phone || '',
    });
  };

  const handleInlineImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressUploadImage(file, 640);
      insertHtmlAtCursor(`<p><img src="${dataUrl}" alt="${file.name}" /></p>`);
    } catch {
      onNotify('error', 'Failed to insert image.');
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressUploadImage(file, 440);
      onChangeLetter({ ...letter, signatureImageUrl: dataUrl });
      onNotify('success', 'Authorized signature image attached.');
    } catch {
      onNotify('error', 'Failed to process signature image.');
    }
  };

  const handleInsertTable = () => {
    const rCount = Math.max(2, Math.min(10, tableRows));
    const cCount = Math.max(2, Math.min(6, tableCols));
    let html = '<table><thead><tr>';
    for (let c = 0; c < cCount; c++) {
      html += `<th>Column ${c + 1}</th>`;
    }
    html += '</tr></thead><tbody>';
    for (let r = 1; r < rCount; r++) {
      html += '<tr>';
      for (let c = 0; c < cCount; c++) {
        html += '<td>Item</td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table><p></p>';
    insertHtmlAtCursor(html);
    setShowTableMenu(false);
  };

  const handleDownloadLetterPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadLetterDocumentPdf(letter);
      onNotify('success', 'Completed corporate letter PDF downloaded.');
    } catch {
      onNotify('error', 'Failed to export letter PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const pageSlices = useMemo(() => {
    const hasMetaBlock =
      (letter.showDateAndRef ? 2 : 0) +
      (letter.showRecipientBlock ? 4 : 0) +
      (letter.subject ? 2 : 0) +
      1;
    return splitHtmlIntoPageChunks(
      letter.bodyHtml,
      Math.max(18, 28 - hasMetaBlock),
      35
    );
  }, [letter.bodyHtml, letter.showDateAndRef, letter.showRecipientBlock, letter.subject]);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="rounded-2xl border border-[#E2E8E2] bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              letter.status === 'final'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {letter.id ? (letter.status === 'final' ? 'Saved Final' : 'Saved Draft') : 'Unsaved New Letter'}
          </span>
          {isDirty && (
            <span className="text-xs font-medium text-amber-700">• Unsaved changes</span>
          )}
          <button
            type="button"
            onClick={onOpenDesigner}
            className="text-xs font-semibold text-[#1B5E20] hover:underline ml-1"
          >
            Design: {letter.letterheadDesign.templateName} (Customize)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartNewLetter}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#F5F7F5]"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            New Blank Letter
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveLetter('draft')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20]/30 bg-[#F5F7F5] px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save as Draft'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveLetter('final')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#154A19] disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {letter.id ? 'Update Letter' : 'Save Letter'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#F5F7F5]"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleDownloadLetterPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPdf ? 'Building PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* Main Split Editor + Live Multi-Page A4 Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: STRUCTURED FORM + RICH-TEXT EDITOR */}
        <div className="xl:col-span-6 space-y-4">
          {/* 1. Business Letter Preset & Metadata */}
          <div className="rounded-2xl border border-[#E2E8E2] bg-white p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E2E8E2]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                1. Document Details &amp; Prewritten Templates
              </h3>
              <select
                value={selectedPresetId}
                onChange={(e) => handleApplyPreset(e.target.value)}
                className="rounded-xl border border-[#1B5E20]/30 bg-[#F5F7F5] px-2.5 py-1.5 text-xs font-semibold text-[#1B5E20]"
              >
                {BUSINESS_LETTER_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    Preset: {tpl.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#4A554A]">Letter Date</span>
                <input
                  type="date"
                  value={letter.letterDate}
                  onChange={(e) => onChangeLetter({ ...letter, letterDate: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#4A554A]">Reference Number</span>
                <input
                  type="text"
                  value={letter.referenceNumber}
                  onChange={(e) =>
                    onChangeLetter({ ...letter, referenceNumber: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-[#4A554A]">Category</span>
                <select
                  value={letter.category}
                  onChange={(e) =>
                    onChangeLetter({
                      ...letter,
                      category: e.target.value as LetterCategory,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
                >
                  <option value="general">General Communication</option>
                  <option value="customer">Customer Letter</option>
                  <option value="supplier">Supplier Inquiry</option>
                  <option value="partner">Partner Correspondence</option>
                  <option value="payment">Payment Notification</option>
                  <option value="confirmation">Business Confirmation</option>
                  <option value="request">Official Request</option>
                  <option value="meeting">Meeting Invitation</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={letter.showDateAndRef}
                  onChange={(e) =>
                    onChangeLetter({ ...letter, showDateAndRef: e.target.checked })
                  }
                />
                Show Date &amp; Ref
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={letter.showRecipientBlock}
                  onChange={(e) =>
                    onChangeLetter({ ...letter, showRecipientBlock: e.target.checked })
                  }
                />
                Show Recipient Block
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={letter.showSignatureBlock}
                  onChange={(e) =>
                    onChangeLetter({ ...letter, showSignatureBlock: e.target.checked })
                  }
                />
                Show Signature Block
              </label>
            </div>
          </div>

          {/* 2. Recipient Block */}
          <div className="rounded-2xl border border-[#E2E8E2] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8E2]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
                2. Recipient Information (CRM or Manual)
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={letter.recipientSourceType}
                  onChange={(e) =>
                    handleSelectRecipientRecord(e.target.value as RecipientSourceType, '')
                  }
                  className="rounded-lg border border-[#E2E8E2] px-2 py-1 text-xs"
                >
                  <option value="manual">Manual Entry</option>
                  <option value="customer">Select Customer ({customers.length})</option>
                  <option value="supplier">Select Supplier ({suppliers.length})</option>
                </select>

                {letter.recipientSourceType === 'customer' && (
                  <select
                    value={letter.recipientSourceId || ''}
                    onChange={(e) => handleSelectRecipientRecord('customer', e.target.value)}
                    className="rounded-lg border border-[#1B5E20]/40 bg-[#F5F7F5] px-2 py-1 text-xs max-w-[180px]"
                  >
                    <option value="">Choose customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                )}

                {letter.recipientSourceType === 'supplier' && (
                  <select
                    value={letter.recipientSourceId || ''}
                    onChange={(e) => handleSelectRecipientRecord('supplier', e.target.value)}
                    className="rounded-lg border border-[#1B5E20]/40 bg-[#F5F7F5] px-2 py-1 text-xs max-w-[180px]"
                  >
                    <option value="">Choose supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Recipient Name"
                value={letter.recipientName}
                onChange={(e) => onChangeLetter({ ...letter, recipientName: e.target.value })}
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Company / Organization"
                value={letter.recipientCompany}
                onChange={(e) => onChangeLetter({ ...letter, recipientCompany: e.target.value })}
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
              <input
                type="email"
                placeholder="Recipient Email"
                value={letter.recipientEmail}
                onChange={(e) => onChangeLetter({ ...letter, recipientEmail: e.target.value })}
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Recipient Phone (Optional)"
                value={letter.recipientPhone || ''}
                onChange={(e) => onChangeLetter({ ...letter, recipientPhone: e.target.value })}
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Recipient Mailing Address"
              value={letter.recipientAddress}
              onChange={(e) => onChangeLetter({ ...letter, recipientAddress: e.target.value })}
              className="w-full rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
            />
          </div>

          {/* 3. Subject, Salutation & Word-Style Rich-Text Editor */}
          <div className="rounded-2xl border border-[#E2E8E2] bg-white p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
              3. Subject, Salutation &amp; Rich-Text Letter Body
            </h3>

            <input
              type="text"
              placeholder="Letter Subject Line..."
              value={letter.subject}
              onChange={(e) => onChangeLetter({ ...letter, subject: e.target.value })}
              className="w-full rounded-xl border border-[#E2E8E2] px-3 py-2 text-sm font-semibold text-[#171C18]"
            />
            <input
              type="text"
              placeholder="Salutation (e.g. Dear Valued Partner,)"
              value={letter.salutation}
              onChange={(e) => onChangeLetter({ ...letter, salutation: e.target.value })}
              className="w-full rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
            />

            {/* Formatting Toolbar */}
            <div className="rounded-xl border border-[#E2E8E2] bg-[#F5F7F5] p-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1">
                <select
                  onChange={(e) => execCmd('fontName', e.target.value)}
                  defaultValue={letter.letterheadDesign.typography.bodyFont}
                  className="rounded-lg border border-[#E2E8E2] bg-white px-2 py-1 text-xs"
                  title="Font Family"
                >
                  {LETTERHEAD_FONT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <select
                  onChange={(e) => execCmd('fontSize', e.target.value)}
                  defaultValue="3"
                  className="rounded-lg border border-[#E2E8E2] bg-white px-2 py-1 text-xs"
                  title="Text Size"
                >
                  <option value="2">Small</option>
                  <option value="3">Normal</option>
                  <option value="4">Medium</option>
                  <option value="5">Large</option>
                  <option value="6">XL Heading</option>
                </select>

                <label className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8E2] bg-white px-1.5 py-1 text-xs cursor-pointer">
                  <Palette className="w-3.5 h-3.5 text-[#1B5E20]" />
                  <input
                    type="color"
                    defaultValue="#171C18"
                    onChange={(e) => execCmd('foreColor', e.target.value)}
                    className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
                  />
                </label>

                <span className="w-px h-5 bg-[#E2E8E2] mx-0.5" />

                <button
                  type="button"
                  onClick={() => execCmd('bold')}
                  className="p-1.5 rounded-lg hover:bg-white text-[#171C18]"
                  title="Bold"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('italic')}
                  className="p-1.5 rounded-lg hover:bg-white text-[#171C18]"
                  title="Italic"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('underline')}
                  className="p-1.5 rounded-lg hover:bg-white text-[#171C18]"
                  title="Underline"
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-5 bg-[#E2E8E2] mx-0.5" />

                <button
                  type="button"
                  onClick={() => execCmd('justifyLeft')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Align Left"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('justifyCenter')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Align Center"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('justifyRight')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Align Right"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('justifyFull')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Justify"
                >
                  <AlignJustify className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-5 bg-[#E2E8E2] mx-0.5" />

                <button
                  type="button"
                  onClick={() => execCmd('insertUnorderedList')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Bullet List"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('insertOrderedList')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Numbered List"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('indent')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Indent"
                >
                  <Indent className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('outdent')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Outdent"
                >
                  <Outdent className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-5 bg-[#E2E8E2] mx-0.5" />

                <button
                  type="button"
                  onClick={() => execCmd('formatBlock', 'H1')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Heading 1"
                >
                  <Heading1 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('formatBlock', 'H2')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Heading 2"
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('formatBlock', 'H3')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Heading 3"
                >
                  <Heading3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('formatBlock', 'BLOCKQUOTE')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Blockquote"
                >
                  <Quote className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-5 bg-[#E2E8E2] mx-0.5" />

                <button
                  type="button"
                  onClick={() => setShowTableMenu((v) => !v)}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Insert Table"
                >
                  <Table2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowLinkInput((v) => !v)}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Insert Hyperlink"
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => inlineImgRef.current?.click()}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Insert Image"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertHtmlAtCursor('<hr /><p></p>')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Horizontal Divider"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<div data-page-break="true" class="letter-page-break">--- Page Break ---</div><p></p>'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E2E8E2] px-2 py-1 text-[11px] font-semibold text-[#1B5E20]"
                  title="Insert Manual Page Break"
                >
                  <Scissors className="w-3 h-3" />
                  Page Break
                </button>

                <button
                  type="button"
                  onClick={() => execCmd('undo')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Undo Text Edit"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execCmd('redo')}
                  className="p-1.5 rounded-lg hover:bg-white"
                  title="Redo Text Edit"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {showLinkInput && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="url"
                    value={linkUrlInput}
                    onChange={(e) => setLinkUrlInput(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1 rounded-lg border border-[#E2E8E2] bg-white px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      execCmd('createLink', linkUrlInput);
                      setShowLinkInput(false);
                    }}
                    className="rounded-lg bg-[#1B5E20] px-3 py-1 text-xs font-semibold text-white"
                  >
                    Apply Link
                  </button>
                </div>
              )}

              {showTableMenu && (
                <div className="flex items-center gap-2 pt-1 text-xs">
                  <span>Rows:</span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={tableRows}
                    onChange={(e) => setTableRows(Number(e.target.value) || 3)}
                    className="w-14 rounded-lg border border-[#E2E8E2] bg-white px-2 py-1"
                  />
                  <span>Cols:</span>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={tableCols}
                    onChange={(e) => setTableCols(Number(e.target.value) || 3)}
                    className="w-14 rounded-lg border border-[#E2E8E2] bg-white px-2 py-1"
                  />
                  <button
                    type="button"
                    onClick={handleInsertTable}
                    className="rounded-lg bg-[#1B5E20] px-3 py-1 font-semibold text-white"
                  >
                    Insert Table
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3 text-[11px] text-[#4A554A] pt-1">
                <span>Paragraph Spacing (mm):</span>
                <input
                  type="range"
                  min={1.5}
                  max={7}
                  step={0.5}
                  value={letter.paragraphSpacingMm ?? 3}
                  onChange={(e) =>
                    onChangeLetter({
                      ...letter,
                      paragraphSpacingMm: Number(e.target.value) || 3,
                    })
                  }
                  className="accent-[#1B5E20]"
                />
                <span className="font-mono">{letter.paragraphSpacingMm ?? 3}mm</span>
              </div>
            </div>

            <input
              ref={inlineImgRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleInlineImageUpload}
              className="hidden"
            />

            {/* ContentEditable Surface (Supports English + Sinhala Unicode typing seamlessly) */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={commitEditorHtml}
              onBlur={commitEditorHtml}
              style={{
                fontFamily: letter.letterheadDesign.typography.bodyFont,
                lineHeight: letter.letterheadDesign.typography.lineHeight,
              }}
              className="min-h-[300px] max-h-[460px] overflow-y-auto rounded-xl border border-[#C0C9BB] p-4 text-sm text-[#171C18] focus:border-[#1B5E20] focus:outline-none [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[#C0C9BB] [&_th]:bg-[#F5F7F5] [&_th]:px-2 [&_th]:py-1 [&_td]:border [&_td]:border-[#E2E8E2] [&_td]:px-2 [&_td]:py-1 [&_.letter-page-break]:my-3 [&_.letter-page-break]:border-t-2 [&_.letter-page-break]:border-dashed [&_.letter-page-break]:border-[#1B5E20] [&_.letter-page-break]:text-center [&_.letter-page-break]:text-[11px] [&_.letter-page-break]:text-[#1B5E20]"
            />
          </div>

          {/* 4. Closing & Signatory Block */}
          <div className="rounded-2xl border border-[#E2E8E2] bg-white p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B5E20]">
              4. Closing &amp; Authorized Signatory
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Closing Statement"
                value={letter.closingStatement}
                onChange={(e) =>
                  onChangeLetter({ ...letter, closingStatement: e.target.value })
                }
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Signatory Name"
                value={letter.signatoryName}
                onChange={(e) =>
                  onChangeLetter({ ...letter, signatoryName: e.target.value })
                }
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Designation / Title"
                value={letter.signatoryDesignation}
                onChange={(e) =>
                  onChangeLetter({ ...letter, signatoryDesignation: e.target.value })
                }
                className="rounded-xl border border-[#E2E8E2] px-3 py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={signatureInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSignatureUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => signatureInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E2] bg-[#F5F7F5] px-3 py-1.5 text-xs font-semibold text-[#171C18] hover:border-[#1B5E20]"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#1B5E20]" />
                {letter.signatureImageUrl ? 'Replace Signature PNG' : 'Upload Signature PNG'}
              </button>
              {letter.signatureImageUrl && (
                <button
                  type="button"
                  onClick={() => onChangeLetter({ ...letter, signatureImageUrl: '' })}
                  className="text-xs font-semibold text-rose-700 hover:underline"
                >
                  Remove Signature
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE MULTI-PAGE A4 PREVIEW */}
        <div className="xl:col-span-6 space-y-2.5">
          <div className="rounded-xl border border-[#E2E8E2] bg-white px-3.5 py-2 flex items-center justify-between">
            <span className="text-xs font-bold text-[#171C18]">
              Live A4 Document Preview ({pageSlices.length}{' '}
              {pageSlices.length === 1 ? 'Page' : 'Pages'})
            </span>
            <div className="flex items-center gap-1 text-xs">
              {[0.46, 0.54, 0.66].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setPreviewScale(z)}
                  className={`rounded-lg px-2 py-0.5 font-semibold ${
                    previewScale === z
                      ? 'bg-[#1B5E20] text-white'
                      : 'bg-[#F5F7F5] text-[#4A554A]'
                  }`}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8E2] bg-[#EBEFE8] p-4 max-h-[960px] overflow-auto flex flex-col items-center gap-5">
            {pageSlices.map((sliceHtml, idx) => (
              <div key={idx} className="space-y-1">
                <div className="text-[11px] font-semibold text-[#4A554A] text-center">
                  A4 Page {idx + 1} of {pageSlices.length}
                </div>
                <LetterheadPageCanvas
                  design={letter.letterheadDesign}
                  scale={previewScale}
                  letter={letter}
                  bodyHtmlSlice={sliceHtml}
                  pageNumber={idx + 1}
                  totalPages={pageSlices.length}
                  isFirstPage={idx === 0}
                  isLastPage={idx === pageSlices.length - 1}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Dedicated Hidden Print Container for Exact A4 Multi-Page Printing */}
      <div className="hidden print:block" id="letterhead-document-printable">
        {pageSlices.map((sliceHtml, idx) => (
          <LetterheadPageCanvas
            key={idx}
            design={letter.letterheadDesign}
            letter={letter}
            bodyHtmlSlice={sliceHtml}
            pageNumber={idx + 1}
            totalPages={pageSlices.length}
            isFirstPage={idx === 0}
            isLastPage={idx === pageSlices.length - 1}
            printMode
          />
        ))}
      </div>
    </div>
  );
}
