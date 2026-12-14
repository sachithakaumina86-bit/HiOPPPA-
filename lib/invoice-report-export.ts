import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { COMPANY_INFO } from './catalog';
import { InvoicePdfContext } from './invoice-pdf';
import {
  formatInvoiceReportTableSpec,
  InvoiceReportFilterState,
  InvoiceReportTableSpec,
  InvoiceReportType,
  BuiltInvoiceReports,
} from './invoice-reports';

function safeFileSegment(raw: string): string {
  return (raw || 'report').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function escapeSafeCsvCell(raw: unknown): string {
  const text = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = neutralizeSpreadsheetFormula(text);
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildInvoiceReportCsvString(spec: InvoiceReportTableSpec): string {
  const lines = [
    spec.headers.map(escapeSafeCsvCell).join(','),
    ...spec.rows.map((row) => row.map(escapeSafeCsvCell).join(',')),
  ];
  if (spec.totalsRow) {
    lines.push(spec.totalsRow.map(escapeSafeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

function triggerDownloadBlob(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportInvoiceReportCsv(params: {
  reportType: InvoiceReportType;
  reports: BuiltInvoiceReports;
  currency: string;
}): void {
  const spec = formatInvoiceReportTableSpec(params);
  const csv = buildInvoiceReportCsvString(spec);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownloadBlob(
    blob,
    `hi-oppa-${safeFileSegment(params.reportType)}-${params.reports.todayIso}.csv`
  );
}

// ============================================================================
// Minimal Pure-TypeScript OOXML (.xlsx) Generator (Zero Third-Party CVEs)
// ============================================================================

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toExcelColName(colIndexZeroBased: number): string {
  let col = colIndexZeroBased + 1;
  let name = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    col = Math.floor((col - 1) / 26);
  }
  return name;
}

function makeCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC32_TABLE = makeCrc32Table();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const sum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of localChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  out.set(eocd, cursor);
  return out;
}

function renderXlsxCell(
  rowIdx1Based: number,
  colIdxZeroBased: number,
  val: string | number,
  styleIndex: number
): string {
  const ref = `${toExcelColName(colIdxZeroBased)}${rowIdx1Based}`;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `<c r="${ref}" s="${styleIndex}" t="n"><v>${val}</v></c>`;
  }
  const safeStr = neutralizeSpreadsheetFormula(String(val ?? '')).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ');
  return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    safeStr
  )}</t></is></c>`;
}

export function buildXlsxBytes(params: {
  sheetTitle: string;
  spec: InvoiceReportTableSpec;
  metadataLines: string[];
}): Uint8Array {
  const encoder = new TextEncoder();
  const { spec, metadataLines } = params;

  const colCount = Math.max(1, spec.headers.length);
  const colWidthsXml = Array.from({ length: colCount }, (_, i) => {
    const headerLen = String(spec.headers[i] || '').length;
    const width = Math.min(40, Math.max(13, headerLen + 4));
    return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
  }).join('');

  const rowsXml: string[] = [];
  let rowNum = 1;

  rowsXml.push(
    `<row r="${rowNum}">${renderXlsxCell(rowNum, 0, spec.title, 1)}</row>`
  );
  rowNum += 1;

  for (const line of metadataLines) {
    rowsXml.push(
      `<row r="${rowNum}">${renderXlsxCell(rowNum, 0, line, 0)}</row>`
    );
    rowNum += 1;
  }
  rowNum += 1;

  const headerCells = spec.headers
    .map((h, colIdx) => renderXlsxCell(rowNum, colIdx, h, 2))
    .join('');
  rowsXml.push(`<row r="${rowNum}">${headerCells}</row>`);
  rowNum += 1;

  for (const dataRow of spec.rows) {
    const cells = dataRow
      .map((cellVal, colIdx) => {
        const isNum = typeof cellVal === 'number';
        return renderXlsxCell(rowNum, colIdx, cellVal, isNum ? 3 : 0);
      })
      .join('');
    rowsXml.push(`<row r="${rowNum}">${cells}</row>`);
    rowNum += 1;
  }

  if (spec.totalsRow) {
    const totalCells = spec.totalsRow
      .map((cellVal, colIdx) => renderXlsxCell(rowNum, colIdx, cellVal, typeof cellVal === 'number' ? 5 : 4))
      .join('');
    rowsXml.push(`<row r="${rowNum}">${totalCells}</row>`);
  }

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colWidthsXml}</cols>
  <sheetData>${rowsXml.join('')}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
  <fonts count="3">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF1B5E20"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1B5E20"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8F5E9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top style="thin"><color rgb="FFA5D6A7"/></top><bottom style="thin"><color rgb="FF1B5E20"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;

  const safeSheetTab = escapeXml(params.sheetTitle.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Report');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${safeSheetTab}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return createStoredZip([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ]);
}

export function exportInvoiceReportXlsx(params: {
  reportType: InvoiceReportType;
  reports: BuiltInvoiceReports;
  filter: InvoiceReportFilterState;
  currency: string;
  companyName?: string;
}): void {
  const spec = formatInvoiceReportTableSpec(params);
  const rangeLabel = params.reports.bounds.startIso || params.reports.bounds.endIso
    ? `${params.reports.bounds.startIso || '...'} to ${params.reports.bounds.endIso || '...'}`
    : 'All Time';

  const bytes = buildXlsxBytes({
    sheetTitle: spec.title,
    spec,
    metadataLines: [
      `${params.companyName || COMPANY_INFO.legalEntity} • Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
      `Date Range (${params.filter.dateBasis === 'dueDate' ? 'Due Date' : 'Issue Date'}): ${rangeLabel} • ${spec.subtitle}`,
    ],
  });

  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownloadBlob(
    blob,
    `hi-oppa-${safeFileSegment(params.reportType)}-${params.reports.todayIso}.xlsx`
  );
}

// ============================================================================
// Corporate A4 Report PDF Generator
// ============================================================================

export function buildInvoiceReportPdfDoc(params: {
  reportType: InvoiceReportType;
  reports: BuiltInvoiceReports;
  filter: InvoiceReportFilterState;
  currency: string;
  context?: InvoicePdfContext;
}): jsPDF {
  const { reportType, reports, filter, currency, context } = params;
  const spec = formatInvoiceReportTableSpec({ reportType, reports, currency });

  const useLandscape = spec.headers.length >= 7;
  const doc = new jsPDF({
    orientation: useLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const brandGreen: [number, number, number] = [27, 94, 32];
  const darkInk: [number, number, number] = [23, 28, 24];
  const mutedInk: [number, number, number] = [74, 85, 74];
  const hairline: [number, number, number] = [214, 224, 214];
  const softFill: [number, number, number] = [243, 247, 243];

  const companyName =
    context?.businessSettings?.companyName?.trim() || COMPANY_INFO.legalEntity;
  const regNo =
    context?.businessSettings?.registrationNumber?.trim() || COMPANY_INFO.registrationNo;
  const address =
    context?.businessSettings?.headquartersAddress?.trim() || COMPANY_INFO.headquarters;

  doc.setFillColor(...brandGreen);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...darkInk);
  doc.text(companyName, marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedInk);
  doc.text(`Reg: ${regNo}  •  ${address}`, marginX, 17.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...brandGreen);
  doc.text(spec.title.toUpperCase(), pageWidth - marginX, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedInk);
  const rangeText =
    reports.bounds.startIso || reports.bounds.endIso
      ? `${reports.bounds.startIso || 'Start'} to ${reports.bounds.endIso || 'End'}`
      : 'All Time';
  doc.text(
    `Date Basis: ${filter.dateBasis === 'dueDate' ? 'Due Date' : 'Issue Date'}  •  Period: ${rangeText}`,
    pageWidth - marginX,
    17.5,
    { align: 'right' }
  );

  doc.setDrawColor(...hairline);
  doc.line(marginX, 21, pageWidth - marginX, 21);

  const s = reports.summary;
  const summaryBoxes = [
    { label: 'Active Invoices', val: String(s.activeInvoicesCount) },
    {
      label: 'Total Invoice Value',
      val: `${currency} ${s.totalInvoiceValueLkr.toLocaleString('en-LK', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
    {
      label: 'Collected Amount',
      val: `${currency} ${s.totalAmountCollectedLkr.toLocaleString('en-LK', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
    {
      label: 'Outstanding Due',
      val: `${currency} ${s.totalOutstandingBalanceLkr.toLocaleString('en-LK', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
  ];

  const boxGap = 3;
  const boxW = (contentWidth - boxGap * (summaryBoxes.length - 1)) / summaryBoxes.length;
  summaryBoxes.forEach((box, idx) => {
    const bx = marginX + idx * (boxW + boxGap);
    doc.setFillColor(...softFill);
    doc.setDrawColor(...hairline);
    doc.roundedRect(bx, 24, boxW, 13, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...mutedInk);
    doc.text(box.label.toUpperCase(), bx + 3, 28.5);
    doc.setFontSize(9.5);
    doc.setTextColor(...brandGreen);
    doc.text(box.val, bx + 3, 34);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedInk);
  doc.text(
    `Scope: ${spec.subtitle}  •  Paid: ${s.paidCount}  •  Partial: ${s.partiallyPaidCount}  •  Unpaid: ${s.unpaidCount}  •  Overdue: ${s.overdueCount}  •  Cancelled: ${s.cancelledCount}  •  Drafts (excl.): ${s.draftCount}`,
    marginX,
    42
  );

  const numericSet = new Set(spec.numericColIndices);
  const columnStyles: Record<number, { halign: 'right' | 'left' }> = {};
  spec.headers.forEach((_, idx) => {
    columnStyles[idx] = { halign: numericSet.has(idx) ? 'right' : 'left' };
  });

  const bodyRows = spec.rows.map((row) =>
    row.map((cell, idx) =>
      typeof cell === 'number' && numericSet.has(idx) && spec.headers[idx]?.includes(currency)
        ? cell.toLocaleString('en-LK', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : String(cell ?? '')
    )
  );

  if (spec.totalsRow) {
    bodyRows.push(
      spec.totalsRow.map((cell, idx) =>
        typeof cell === 'number' && numericSet.has(idx) && spec.headers[idx]?.includes(currency)
          ? cell.toLocaleString('en-LK', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : String(cell ?? '')
      )
    );
  }

  autoTable(doc, {
    startY: 45,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [spec.headers],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      cellPadding: 2.2,
      textColor: darkInk,
      lineColor: hairline,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: brandGreen,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
    },
    alternateRowStyles: {
      fillColor: [250, 252, 250],
    },
    columnStyles,
    didParseCell(data) {
      if (spec.totalsRow && data.row.index === bodyRows.length - 1 && data.section === 'body') {
        data.cell.styles.fillColor = [232, 245, 233];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = brandGreen;
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  const generatedStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const fy = pageHeight - 9;
    doc.setDrawColor(...hairline);
    doc.line(marginX, fy - 4, pageWidth - marginX, fy - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...mutedInk);
    doc.text(
      `${companyName} • Generated ${generatedStamp} • Confidential Billing Report`,
      marginX,
      fy
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, fy, { align: 'right' });
  }

  return doc;
}

export function exportInvoiceReportPdf(params: {
  reportType: InvoiceReportType;
  reports: BuiltInvoiceReports;
  filter: InvoiceReportFilterState;
  currency: string;
  context?: InvoicePdfContext;
}): void {
  const doc = buildInvoiceReportPdfDoc(params);
  const blob = doc.output('blob');
  triggerDownloadBlob(
    blob,
    `hi-oppa-${safeFileSegment(params.reportType)}-${params.reports.todayIso}.pdf`
  );
}
