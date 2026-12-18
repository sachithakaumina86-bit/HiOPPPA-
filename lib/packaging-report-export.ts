import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PackagingReportTableSpec } from './packaging-phase4-reports';
import { downloadPackagingCsv } from './packaging-service';

function safeSlug(raw: string): string {
  return (raw || 'packaging-report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function exportPackagingReportCsv(spec: PackagingReportTableSpec, dateTag?: string): void {
  const tag = dateTag || new Date().toISOString().slice(0, 10);
  downloadPackagingCsv(`hi-oppa-${safeSlug(spec.title)}-${tag}.csv`, spec.headers, spec.rows);
}

export function exportPackagingReportPdf(spec: PackagingReportTableSpec, dateTag?: string): void {
  const tag = dateTag || new Date().toISOString().slice(0, 10);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setTextColor(27, 94, 32); // #1b5e20
  doc.text(`HI OPPA ERP — ${spec.title}`, 14, 14);

  doc.setFontSize(9);
  doc.setTextColor(92, 104, 92);
  doc.text(`${spec.subtitle}  |  Generated: ${new Date().toLocaleString()}`, 14, 20);
  doc.text(spec.totalsNote, 14, 25);

  autoTable(doc, {
    startY: 30,
    head: [spec.headers],
    body: spec.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [17, 24, 17],
      lineColor: [230, 235, 230],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [27, 94, 32],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 248],
    },
    margin: { left: 14, right: 14, bottom: 14 },
  });

  doc.save(`hi-oppa-${safeSlug(spec.title)}-${tag}.pdf`);
}
