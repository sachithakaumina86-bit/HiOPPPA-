import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ASSETS, COMPANY_INFO } from './catalog';
import {
  formatInvoicePaymentMethodLabel,
  formatInvoiceStatusLabel,
  getInvoiceAmountPaid,
  getInvoiceOutstandingBalance,
  isInvoiceOverdue,
  normalizeInvoiceCustomerSource,
} from './invoice-validation';
import {
  BusinessSettings,
  ContactSettings,
  InvoiceCustomerSource,
  InvoiceRecord,
  PaymentRecord,
  WebsiteSettings,
} from './types';

export interface InvoicePdfDocumentInput {
  id?: string;
  invoiceNumber: string;
  isDraftNumber: boolean;
  status: InvoiceRecord['status'];
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency: string;
  referenceCode?: string;
  linkedOrderId?: string;
  linkedWalkInSaleId?: string;
  customerSource?: InvoiceCustomerSource;
  customerSnapshot: InvoiceRecord['customerSnapshot'];
  items: InvoiceRecord['items'];
  itemCount: number;
  subtotalLkr: number;
  lineDiscountTotalLkr: number;
  invoiceDiscountType: 'fixed' | 'percentage';
  invoiceDiscountValue: number;
  invoiceDiscountAmountLkr: number;
  taxRatePercent: number;
  taxAmountLkr: number;
  additionalChargeLkr: number;
  grandTotalLkr: number;
  amountPaidLkr?: number;
  outstandingBalanceLkr?: number;
  paymentCount?: number;
  notes?: string;
  termsAndConditions?: string;
  createdByEmail?: string;
  issuedByEmail?: string;
  issuedAt?: string;
  sentAt?: string;
  cancelledAt?: string;
  cancelledByEmail?: string;
  cancellationReason?: string;
}

export interface InvoicePdfContext {
  businessSettings?: BusinessSettings | null;
  websiteSettings?: Partial<WebsiteSettings> | null;
  contactSettings?: Partial<ContactSettings> | null;
}

interface LoadedLogoAsset {
  dataUrl: string;
  aspectRatio: number;
}

function formatMoney(currency: string, amount: number): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function safeFileSegment(raw: string): string {
  return (raw || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
}

async function fetchImageAsPng(url: string): Promise<LoadedLogoAsset | null> {
  if (typeof window === 'undefined' || !url) return null;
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
    const maxW = 480;
    const scale = Math.min(1, maxW / img.naturalWidth);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      aspectRatio: img.naturalWidth / img.naturalHeight,
    };
  } catch {
    return null;
  }
}

async function resolveCompanyLogo(ctx: InvoicePdfContext): Promise<LoadedLogoAsset | null> {
  const configured = ctx.websiteSettings?.logoUrl?.trim();
  if (configured) {
    const loaded = await fetchImageAsPng(configured);
    if (loaded) return loaded;
  }
  return fetchImageAsPng(ASSETS.hiOppaLogo);
}

function resolveCompanyInfo(ctx: InvoicePdfContext) {
  const brandName = ctx.websiteSettings?.websiteName?.trim() || COMPANY_INFO.brandName;
  const companyName = ctx.businessSettings?.companyName?.trim() || COMPANY_INFO.legalEntity;
  const registrationNumber =
    ctx.businessSettings?.registrationNumber?.trim() || COMPANY_INFO.registrationNo;
  const taxId = ctx.businessSettings?.taxId?.trim() || '';
  const headquartersAddress =
    ctx.businessSettings?.headquartersAddress?.trim() ||
    ctx.contactSettings?.officeAddress?.trim() ||
    COMPANY_INFO.headquarters;
  const phone =
    ctx.contactSettings?.companyHotline?.trim() ||
    ctx.contactSettings?.whatsappDisplay?.trim() ||
    ctx.contactSettings?.primaryPhone?.trim() ||
    COMPANY_INFO.whatsappDisplay;
  const email =
    ctx.contactSettings?.email?.trim() ||
    ctx.contactSettings?.supportEmail?.trim() ||
    COMPANY_INFO.email;
  const primaryBank = ctx.contactSettings?.primaryBank;
  const bankInstructions = ctx.contactSettings?.bankInstructions?.trim() || '';

  return {
    brandName,
    companyName,
    registrationNumber,
    taxId,
    headquartersAddress,
    phone,
    email,
    primaryBank,
    bankInstructions,
  };
}

function getLastAutoTableFinalY(doc: jsPDF, fallbackY: number): number {
  const holder = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return typeof holder.lastAutoTable?.finalY === 'number'
    ? holder.lastAutoTable.finalY
    : fallbackY;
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

export async function generateInvoicePdfBlob(
  invoice: InvoicePdfDocumentInput,
  context: InvoicePdfContext
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182

  const company = resolveCompanyInfo(context);
  const logo = await resolveCompanyLogo(context);
  const currency = invoice.currency || context.websiteSettings?.currencyCode || 'LKR';

  const overdue = isInvoiceOverdue({
    status: invoice.status,
    dueDate: invoice.dueDate,
    grandTotalLkr: invoice.grandTotalLkr,
    amountPaidLkr: invoice.amountPaidLkr,
    outstandingBalanceLkr: invoice.outstandingBalanceLkr,
  });
  const paidAmount = getInvoiceAmountPaid(invoice);
  const outstandingAmount = getInvoiceOutstandingBalance({
    status: invoice.status,
    grandTotalLkr: invoice.grandTotalLkr,
    amountPaidLkr: invoice.amountPaidLkr,
    outstandingBalanceLkr: invoice.outstandingBalanceLkr,
  });
  const statusLabel = formatInvoiceStatusLabel(invoice.status, overdue).toUpperCase();

  // Palette (clean, high-contrast, B&W print safe)
  const darkInk: [number, number, number] = [23, 28, 24];
  const mutedInk: [number, number, number] = [74, 85, 74];
  const subtleInk: [number, number, number] = [113, 122, 109];
  const brandGreen: [number, number, number] = [27, 94, 32];
  const softGreenFill: [number, number, number] = [242, 247, 242];
  const hairline: [number, number, number] = [210, 220, 210];
  const dangerRed: [number, number, number] = [147, 0, 10];
  const dangerFill: [number, number, number] = [255, 240, 238];

  // Top Accent Rule
  doc.setFillColor(...brandGreen);
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  let cursorY = 12;

  // === LEFT HEADER: Logo + Company Identity ===
  let leftTextX = marginX;
  let leftMaxW = 104;
  let logoBottomY = cursorY;

  if (logo) {
    const targetH = 13;
    const targetW = Math.min(34, targetH * logo.aspectRatio);
    doc.addImage(logo.dataUrl, 'PNG', marginX, cursorY, targetW, targetH);
    leftTextX = marginX + targetW + 3.5;
    leftMaxW = 104 - targetW - 3.5;
    logoBottomY = cursorY + targetH;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...brandGreen);
  doc.text(company.brandName, leftTextX, cursorY + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...darkInk);
  const legalLines = doc.splitTextToSize(company.companyName, Math.max(55, leftMaxW));
  doc.text(legalLines, leftTextX, cursorY + 9);

  let leftY = Math.max(logoBottomY + 2.5, cursorY + 9 + legalLines.length * 3.8 + 1);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedInk);

  const regLine = company.taxId
    ? `Reg. No: ${company.registrationNumber}  |  Tax / VAT ID: ${company.taxId}`
    : `Reg. No: ${company.registrationNumber}`;
  doc.text(regLine, marginX, leftY);
  leftY += 4;

  const addrLines = doc.splitTextToSize(company.headquartersAddress, 104);
  doc.text(addrLines, marginX, leftY);
  leftY += addrLines.length * 3.6;

  doc.text(`Tel: ${company.phone}  |  Email: ${company.email}`, marginX, leftY);
  leftY += 4;

  // === RIGHT HEADER: Document Title & Metadata Card ===
  const rightColX = pageWidth - marginX - 72;
  const rightColW = 72;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  if (invoice.status === 'cancelled') {
    doc.setTextColor(...dangerRed);
  } else if (invoice.status === 'draft') {
    doc.setTextColor(...mutedInk);
  } else {
    doc.setTextColor(...brandGreen);
  }
  const headingText =
    invoice.status === 'draft'
      ? 'DRAFT INVOICE'
      : invoice.status === 'cancelled'
        ? 'CANCELLED INVOICE'
        : 'INVOICE';
  doc.text(headingText, pageWidth - marginX, cursorY + 5, { align: 'right' });

  // Status badge below title
  const badgeTextW = Math.max(24, doc.getTextWidth(statusLabel) * 0.48 + 8);
  const badgeX = pageWidth - marginX - badgeTextW;
  const badgeY = cursorY + 7.5;
  if (invoice.status === 'cancelled' || overdue) {
    doc.setFillColor(...dangerFill);
    doc.setDrawColor(...dangerRed);
  } else {
    doc.setFillColor(...softGreenFill);
    doc.setDrawColor(...brandGreen);
  }
  doc.setLineWidth(0.25);
  doc.roundedRect(badgeX, badgeY, badgeTextW, 5.5, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...(invoice.status === 'cancelled' || overdue ? dangerRed : brandGreen));
  doc.text(statusLabel, badgeX + badgeTextW / 2, badgeY + 3.9, { align: 'center' });

  // Invoice metadata table
  const metaRows: Array<[string, string]> = [
    ['Invoice No:', invoice.invoiceNumber],
    ['Issue Date:', invoice.issueDate],
    ['Due Date:', invoice.dueDate],
    ['Terms:', invoice.paymentTerms || 'Due on Receipt'],
  ];
  if (invoice.referenceCode) {
    metaRows.push(['Reference:', invoice.referenceCode]);
  }
  if (invoice.linkedOrderId) {
    metaRows.push(['Order Ref:', invoice.linkedOrderId]);
  } else if (invoice.linkedWalkInSaleId) {
    metaRows.push(['POS Ref:', invoice.linkedWalkInSaleId]);
  }
  const customerSource = normalizeInvoiceCustomerSource(invoice.customerSource);
  if (customerSource) {
    metaRows.push(['Customer Source:', customerSource]);
  }

  let rightY = badgeY + 8;
  const metaBoxHeight = metaRows.length * 4.5 + 3.5;
  doc.setFillColor(...softGreenFill);
  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightColX, rightY, rightColW, metaBoxHeight, 1.5, 1.5, 'FD');

  let metaRowY = rightY + 4.3;
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...mutedInk);
    doc.text(label, rightColX + 3, metaRowY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...darkInk);
    const clippedVal = doc.splitTextToSize(val, rightColW - 26)[0] || val;
    doc.text(clippedVal, rightColX + rightColW - 3, metaRowY, { align: 'right' });
    metaRowY += 4.5;
  }
  rightY += metaBoxHeight;

  cursorY = Math.max(leftY, rightY) + 5;

  // Subtle Header Divider
  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.35);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 5;

  // === BILL TO & BILLING SUMMARY BAND ===
  const billToW = 104;
  const summaryCardW = 72;
  const summaryCardX = marginX + contentWidth - summaryCardW;

  const cust = invoice.customerSnapshot;
  const custAddr = [cust.addressLine, cust.city, cust.district].filter(Boolean).join(', ');
  const billToLines: Array<{ text: string; bold?: boolean; size?: number; color?: [number, number, number] }> = [
    { text: cust.name, bold: true, size: 9.5, color: darkInk },
  ];
  if (cust.companyName) {
    billToLines.push({ text: cust.companyName, bold: true, size: 8.3, color: mutedInk });
  }
  billToLines.push({ text: `Tel: ${cust.phone}`, size: 8, color: mutedInk });
  if (cust.email) {
    billToLines.push({ text: `Email: ${cust.email}`, size: 8, color: mutedInk });
  }
  if (custAddr) {
    const wrappedAddr = doc.splitTextToSize(custAddr, billToW - 6);
    wrappedAddr.forEach((line: string) => {
      billToLines.push({ text: line, size: 8, color: mutedInk });
    });
  }
  if (cust.taxId) {
    billToLines.push({ text: `Client Tax ID: ${cust.taxId}`, size: 7.8, color: subtleInk });
  }

  const billCardH = Math.max(25, 10 + billToLines.length * 4.1);
  const summaryRows: Array<[string, string, boolean?]> = [
    ['Currency:', currency],
    ['Invoice Total:', formatMoney(currency, invoice.grandTotalLkr), true],
  ];
  if (invoice.status !== 'draft') {
    summaryRows.push(['Amount Paid:', formatMoney(currency, paidAmount)]);
    summaryRows.push(['Balance Due:', formatMoney(currency, outstandingAmount), true]);
  } else {
    summaryRows.push(['Status:', 'Editable Draft Preview']);
  }
  const summaryCardH = Math.max(billCardH, 10 + summaryRows.length * 4.8);
  const bandHeight = Math.max(billCardH, summaryCardH);

  // Left: Bill To Card
  doc.setFillColor(250, 251, 250);
  doc.setDrawColor(...hairline);
  doc.roundedRect(marginX, cursorY, billToW, bandHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...brandGreen);
  doc.text('BILL TO', marginX + 3.5, cursorY + 4.8);

  let bY = cursorY + 9.2;
  for (const line of billToLines) {
    doc.setFont('helvetica', line.bold ? 'bold' : 'normal');
    doc.setFontSize(line.size || 8);
    doc.setTextColor(...(line.color || darkInk));
    doc.text(line.text, marginX + 3.5, bY);
    bY += 4.1;
  }

  // Right: Balance & Payment Snapshot Card
  doc.setFillColor(...softGreenFill);
  doc.setDrawColor(...hairline);
  doc.roundedRect(summaryCardX, cursorY, summaryCardW, bandHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...brandGreen);
  doc.text('BILLING SUMMARY', summaryCardX + 3.5, cursorY + 4.8);

  let sY = cursorY + 9.5;
  for (const [lbl, val, emphasize] of summaryRows) {
    doc.setFont('helvetica', emphasize ? 'bold' : 'normal');
    doc.setFontSize(emphasize ? 8.3 : 7.8);
    doc.setTextColor(...mutedInk);
    doc.text(lbl, summaryCardX + 3.5, sY);

    doc.setFont('helvetica', 'bold');
    if (lbl === 'Balance Due:' && outstandingAmount > 0 && invoice.status !== 'cancelled') {
      doc.setTextColor(...dangerRed);
    } else if (emphasize) {
      doc.setTextColor(...brandGreen);
    } else {
      doc.setTextColor(...darkInk);
    }
    doc.text(val, summaryCardX + summaryCardW - 3.5, sY, { align: 'right' });
    sY += 4.8;
  }

  cursorY += bandHeight + 6;

  // === LINE ITEMS TABLE (Multi-page safe, repeating headers, no split rows) ===
  const tableBody = invoice.items.map((item, idx) => {
    const descParts: string[] = [item.title];
    const metaParts: string[] = [];
    if (item.sku) metaParts.push(`SKU: ${item.sku}`);
    if (item.variantLabel) metaParts.push(item.variantLabel);
    if (item.pricingTierLabel && item.pricingType !== 'retail') {
      metaParts.push(item.pricingTierLabel);
    }
    if (metaParts.length > 0) {
      descParts.push(metaParts.join('  |  '));
    }
    if (item.description && item.description.trim()) {
      descParts.push(item.description.trim());
    }

    return [
      String(idx + 1),
      descParts.join('\n'),
      String(item.quantity),
      formatMoney(currency, item.unitPriceLkr),
      item.lineDiscountLkr > 0 ? `-${formatMoney(currency, item.lineDiscountLkr)}` : '—',
      formatMoney(currency, item.lineTotalLkr),
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, top: 20, bottom: 22 },
    head: [['No.', 'Product / Service Description', 'Qty', 'Unit Price', 'Discount', 'Amount']],
    body: tableBody,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.6, right: 2.5, bottom: 2.6, left: 2.5 },
      textColor: darkInk,
      lineColor: hairline,
      lineWidth: 0.2,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [236, 243, 236],
      textColor: brandGreen,
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: [165, 200, 168],
      lineWidth: 0.3,
    },
    alternateRowStyles: {
      fillColor: [251, 252, 251],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 80, halign: 'left' },
      2: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0 || data.column.index === 2) {
          data.cell.styles.halign = 'center';
        } else if (data.column.index >= 3) {
          data.cell.styles.halign = 'right';
        }
      }
    },
  });

  let afterTableY = getLastAutoTableFinalY(doc, cursorY + 20) + 6;

  // Compute needed height for Financial Summary + Notes/Bank + Signature
  const grossItemsTotal = invoice.items.reduce(
    (sum, item) => sum + Number(item.unitPriceLkr || 0) * Number(item.quantity || 0),
    0
  );
  const breakdownRows: Array<{ label: string; value: string; bold?: boolean; accent?: 'green' | 'red' }> = [];
  if (invoice.lineDiscountTotalLkr > 0) {
    breakdownRows.push({
      label: `Gross Items (${invoice.itemCount})`,
      value: formatMoney(currency, grossItemsTotal),
    });
    breakdownRows.push({
      label: 'Item Discounts',
      value: `-${formatMoney(currency, invoice.lineDiscountTotalLkr)}`,
      accent: 'green',
    });
  }
  breakdownRows.push({
    label: 'Subtotal',
    value: formatMoney(currency, invoice.subtotalLkr),
    bold: true,
  });
  if (invoice.invoiceDiscountAmountLkr > 0) {
    breakdownRows.push({
      label:
        invoice.invoiceDiscountType === 'percentage'
          ? `Overall Discount (${invoice.invoiceDiscountValue}%)`
          : 'Overall Discount',
      value: `-${formatMoney(currency, invoice.invoiceDiscountAmountLkr)}`,
      accent: 'green',
    });
  }
  if (invoice.additionalChargeLkr > 0) {
    breakdownRows.push({
      label: 'Additional Charges',
      value: formatMoney(currency, invoice.additionalChargeLkr),
    });
  }
  if (invoice.taxRatePercent > 0 || invoice.taxAmountLkr > 0) {
    breakdownRows.push({
      label: `Tax (${invoice.taxRatePercent}%)`,
      value: formatMoney(currency, invoice.taxAmountLkr),
    });
  }

  const estSummaryH = breakdownRows.length * 4.8 + 26;
  const estBottomBlockH = Math.max(estSummaryH, 54) + 28;
  if (afterTableY + estBottomBlockH > pageHeight - 18) {
    doc.addPage();
    afterTableY = 20;
  }

  // === LEFT COLUMN BELOW TABLE: Payment Instructions, Cancellation Reason, Notes, Terms ===
  const leftInfoW = 98;
  let infoY = afterTableY;

  if (invoice.status === 'cancelled') {
    const cancelText = `Reason: ${invoice.cancellationReason || 'Cancelled by authorized management.'}${
      invoice.cancelledByEmail ? ` (${invoice.cancelledByEmail})` : ''
    }`;
    const wrappedCancel = doc.splitTextToSize(cancelText, leftInfoW - 6);
    const cancelH = wrappedCancel.length * 3.8 + 9;
    doc.setFillColor(...dangerFill);
    doc.setDrawColor(...dangerRed);
    doc.roundedRect(marginX, infoY, leftInfoW, cancelH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...dangerRed);
    doc.text('INVOICE CANCELLED', marginX + 3, infoY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.text(wrappedCancel, marginX + 3, infoY + 8.5);
    infoY += cancelH + 4;
  }

  if (company.primaryBank && company.primaryBank.accountNumber) {
    const bankLines: string[] = [
      `${company.primaryBank.bankName}${company.primaryBank.branch ? ` (${company.primaryBank.branch})` : ''}`,
      `Account Name: ${company.primaryBank.accountName}`,
      `Account No: ${company.primaryBank.accountNumber}`,
    ];
    if (company.bankInstructions) {
      bankLines.push(...doc.splitTextToSize(company.bankInstructions, leftInfoW - 6));
    }
    const bankBoxH = bankLines.length * 3.8 + 8.5;
    doc.setFillColor(250, 251, 250);
    doc.setDrawColor(...hairline);
    doc.roundedRect(marginX, infoY, leftInfoW, bankBoxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...brandGreen);
    doc.text('PAYMENT INSTRUCTIONS / BANK DETAILS', marginX + 3, infoY + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...darkInk);
    let bLineY = infoY + 8.5;
    for (const line of bankLines) {
      doc.text(line, marginX + 3, bLineY);
      bLineY += 3.8;
    }
    infoY += bankBoxH + 4;
  }

  if (invoice.notes && invoice.notes.trim()) {
    const wrappedNotes = doc.splitTextToSize(invoice.notes.trim(), leftInfoW - 6);
    const notesH = wrappedNotes.length * 3.8 + 8.5;
    if (infoY + notesH > pageHeight - 36) {
      doc.addPage();
      infoY = 20;
    }
    doc.setFillColor(250, 251, 250);
    doc.setDrawColor(...hairline);
    doc.roundedRect(marginX, infoY, leftInfoW, notesH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...brandGreen);
    doc.text('NOTES', marginX + 3, infoY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.7);
    doc.setTextColor(...darkInk);
    doc.text(wrappedNotes, marginX + 3, infoY + 8.5);
    infoY += notesH + 4;
  }

  if (invoice.termsAndConditions && invoice.termsAndConditions.trim()) {
    const wrappedTerms = doc.splitTextToSize(invoice.termsAndConditions.trim(), leftInfoW - 6);
    const termsH = wrappedTerms.length * 3.7 + 8.5;
    if (infoY + termsH > pageHeight - 36) {
      doc.addPage();
      infoY = 20;
    }
    doc.setFillColor(250, 251, 250);
    doc.setDrawColor(...hairline);
    doc.roundedRect(marginX, infoY, leftInfoW, termsH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...brandGreen);
    doc.text('TERMS & CONDITIONS', marginX + 3, infoY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedInk);
    doc.text(wrappedTerms, marginX + 3, infoY + 8.5);
    infoY += termsH + 4;
  }

  // === RIGHT COLUMN BELOW TABLE: Totals Breakdown Box ===
  const totalsBoxW = 78;
  const totalsBoxX = pageWidth - marginX - totalsBoxW;
  let totalsY = afterTableY;
  // If left side spilled onto a new page, still anchor totals cleanly on the first post-table spot
  const showBalanceRows = invoice.status !== 'draft';
  const extraRowsCount = showBalanceRows ? 2 : 0;
  const totalsBoxH = breakdownRows.length * 5 + 14 + extraRowsCount * 5.2;

  doc.setFillColor(250, 251, 250);
  doc.setDrawColor(...hairline);
  doc.roundedRect(totalsBoxX, totalsY, totalsBoxW, totalsBoxH, 1.5, 1.5, 'FD');

  let tRowY = totalsY + 5.5;
  for (const row of breakdownRows) {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...(row.accent === 'green' ? brandGreen : mutedInk));
    doc.text(row.label, totalsBoxX + 3.5, tRowY);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setTextColor(...(row.accent === 'green' ? brandGreen : darkInk));
    doc.text(row.value, totalsBoxX + totalsBoxW - 3.5, tRowY, { align: 'right' });
    tRowY += 5;
  }

  // Grand Total Highlight Band
  tRowY += 0.5;
  doc.setFillColor(...softGreenFill);
  doc.setDrawColor(...brandGreen);
  doc.setLineWidth(0.3);
  doc.rect(totalsBoxX + 1.5, tRowY - 3.5, totalsBoxW - 3, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...brandGreen);
  doc.text('Grand Total', totalsBoxX + 3.5, tRowY + 1.4);
  doc.text(formatMoney(currency, invoice.grandTotalLkr), totalsBoxX + totalsBoxW - 3.5, tRowY + 1.4, {
    align: 'right',
  });
  tRowY += 9;

  if (showBalanceRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...mutedInk);
    doc.text('Paid Amount', totalsBoxX + 3.5, tRowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...brandGreen);
    doc.text(formatMoney(currency, paidAmount), totalsBoxX + totalsBoxW - 3.5, tRowY, {
      align: 'right',
    });
    tRowY += 5.2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...darkInk);
    doc.text('Outstanding Balance', totalsBoxX + 3.5, tRowY);
    doc.setTextColor(...(outstandingAmount > 0 && invoice.status !== 'cancelled' ? dangerRed : brandGreen));
    doc.text(formatMoney(currency, outstandingAmount), totalsBoxX + totalsBoxW - 3.5, tRowY, {
      align: 'right',
    });
  }

  totalsY += totalsBoxH;

  // === SIGNATURE & CLOSING AREA ===
  let sigY = Math.max(infoY, totalsY) + 10;
  if (sigY + 26 > pageHeight - 18) {
    doc.addPage();
    sigY = 24;
  }

  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.25);
  doc.line(marginX, sigY + 10, marginX + 64, sigY + 10);
  doc.line(pageWidth - marginX - 64, sigY + 10, pageWidth - marginX, sigY + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...darkInk);
  doc.text('Authorized Signatory', marginX, sigY + 14);
  doc.text('Customer Acceptance / Received By', pageWidth - marginX, sigY + 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(...subtleInk);
  const issuerLine = invoice.issuedByEmail || invoice.createdByEmail || company.companyName;
  doc.text(`Prepared by: ${issuerLine}`, marginX, sigY + 17.8);
  doc.text('Signature & Company Stamp', pageWidth - marginX, sigY + 17.8, { align: 'right' });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedInk);
  doc.text(
    `Thank you for your business. For billing inquiries, contact ${company.email} or ${company.phone}.`,
    pageWidth / 2,
    sigY + 25,
    { align: 'center' }
  );

  // === RUNNING HEADERS (Pages 2+) & FOOTERS (All Pages: Page X of Y) ===
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFillColor(...brandGreen);
      doc.rect(0, 0, pageWidth, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...brandGreen);
      doc.text(company.companyName, marginX, 11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...mutedInk);
      doc.text(`Invoice ${invoice.invoiceNumber}  (Continued)`, pageWidth - marginX, 11, {
        align: 'right',
      });
      doc.setDrawColor(...hairline);
      doc.setLineWidth(0.25);
      doc.line(marginX, 14, pageWidth - marginX, 14);
    }

    const footerY = pageHeight - 11;
    doc.setDrawColor(...hairline);
    doc.setLineWidth(0.25);
    doc.line(marginX, footerY - 4, pageWidth - marginX, footerY - 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...subtleInk);
    doc.text(`${company.companyName}  •  Reg: ${company.registrationNumber}`, marginX, footerY);
    doc.text(
      invoice.status === 'draft' ? 'DRAFT PREVIEW' : 'OFFICIAL COMMERCIAL INVOICE',
      pageWidth / 2,
      footerY,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footerY, { align: 'right' });
  }

  return doc.output('blob');
}

export async function downloadInvoicePdf(
  invoice: InvoicePdfDocumentInput,
  context: InvoicePdfContext
): Promise<Blob> {
  const blob = await generateInvoicePdfBlob(invoice, context);
  const filename = `${safeFileSegment(invoice.invoiceNumber)}.pdf`;
  triggerBlobDownload(blob, filename);
  return blob;
}

export async function generatePaymentReceiptPdfBlob(params: {
  payment: PaymentRecord;
  invoice: InvoicePdfDocumentInput;
  context: InvoicePdfContext;
}): Promise<Blob> {
  const { payment, invoice, context } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  const company = resolveCompanyInfo(context);
  const logo = await resolveCompanyLogo(context);
  const currency = invoice.currency || context.websiteSettings?.currencyCode || 'LKR';

  const darkInk: [number, number, number] = [23, 28, 24];
  const mutedInk: [number, number, number] = [74, 85, 74];
  const subtleInk: [number, number, number] = [113, 122, 109];
  const brandGreen: [number, number, number] = [27, 94, 32];
  const softGreenFill: [number, number, number] = [242, 247, 242];
  const hairline: [number, number, number] = [210, 220, 210];
  const dangerRed: [number, number, number] = [147, 0, 10];
  const dangerFill: [number, number, number] = [255, 240, 238];

  const isReversed = payment.status === 'refunded';
  const receiptNumber = payment.receiptNumber || payment.referenceNumber || payment.id;

  doc.setFillColor(...(isReversed ? dangerRed : brandGreen));
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  let y = 14;
  let textX = marginX;
  let logoBottom = y;

  if (logo) {
    const h = 13;
    const w = Math.min(34, h * logo.aspectRatio);
    doc.addImage(logo.dataUrl, 'PNG', marginX, y, w, h);
    textX = marginX + w + 4;
    logoBottom = y + h;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...brandGreen);
  doc.text(company.brandName, textX, y + 4.5);

  doc.setFontSize(8.5);
  doc.setTextColor(...darkInk);
  doc.text(company.companyName, textX, y + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...(isReversed ? dangerRed : brandGreen));
  doc.text(isReversed ? 'PAYMENT REVERSAL RECEIPT' : 'PAYMENT RECEIPT', pageWidth - marginX, y + 5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...darkInk);
  doc.text(receiptNumber, pageWidth - marginX, y + 10.5, { align: 'right' });

  y = Math.max(logoBottom, y + 14) + 3;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedInk);
  doc.text(
    `Reg. No: ${company.registrationNumber}  |  ${company.headquartersAddress}`,
    marginX,
    y
  );
  y += 4;
  doc.text(`Tel: ${company.phone}  |  Email: ${company.email}`, marginX, y);
  y += 5;

  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // Amount Highlight Card
  doc.setFillColor(...(isReversed ? dangerFill : softGreenFill));
  doc.setDrawColor(...(isReversed ? dangerRed : brandGreen));
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentWidth, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...(isReversed ? dangerRed : brandGreen));
  doc.text(
    isReversed ? 'REVERSED PAYMENT AMOUNT' : 'AMOUNT RECEIVED',
    marginX + 5,
    y + 7
  );

  doc.setFontSize(18);
  doc.text(formatMoney(currency, payment.amountLkr), marginX + 5, y + 16.5);

  doc.setFontSize(8.5);
  doc.text(
    isReversed ? 'STATUS: REVERSED' : 'STATUS: VERIFIED & APPLIED',
    pageWidth - marginX - 5,
    y + 12.5,
    { align: 'right' }
  );

  y += 31;

  // Customer & Receipt Details Grid
  const cust = invoice.customerSnapshot;
  const custAddress = [cust.addressLine, cust.city, cust.district].filter(Boolean).join(', ');

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Receipt & Invoice Details', 'Received From (Customer)']],
    body: [
      [
        [
          `Receipt Number: ${receiptNumber}`,
          `Related Invoice: ${payment.invoiceNumber || invoice.invoiceNumber}`,
          `Invoice Issue Date: ${invoice.issueDate}`,
          `Payment Date: ${payment.paymentDate || (payment.createdAt || '').slice(0, 10) || '—'}`,
          `Payment Method: ${formatInvoicePaymentMethodLabel(payment.method)}`,
          `Transaction Ref: ${payment.referenceNumber}`,
        ].join('\n'),
        [
          cust.name,
          ...(cust.companyName ? [cust.companyName] : []),
          `Phone: ${cust.phone}`,
          ...(cust.email ? [`Email: ${cust.email}`] : []),
          ...(custAddress ? [custAddress] : []),
        ].join('\n'),
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 4,
      textColor: darkInk,
      lineColor: hairline,
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: {
      fillColor: [236, 243, 236],
      textColor: brandGreen,
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    columnStyles: {
      0: { cellWidth: contentWidth / 2 },
      1: { cellWidth: contentWidth / 2 },
    },
  });

  y = getLastAutoTableFinalY(doc, y + 40) + 8;

  // Invoice Balance After Payment
  const totalPaid = getInvoiceAmountPaid(invoice);
  const remainingBalance = getInvoiceOutstandingBalance(invoice);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Invoice Settlement Summary', 'Amount']],
    body: [
      ['Invoice Grand Total', formatMoney(currency, invoice.grandTotalLkr)],
      ['This Payment Amount', `${isReversed ? '(Reversed) ' : ''}${formatMoney(currency, payment.amountLkr)}`],
      ['Total Paid Against Invoice', formatMoney(currency, totalPaid)],
      ['Remaining Balance Due', formatMoney(currency, remainingBalance)],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.6,
      cellPadding: 3,
      textColor: darkInk,
      lineColor: hairline,
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [236, 243, 236],
      textColor: brandGreen,
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    columnStyles: {
      0: { cellWidth: contentWidth - 52, fontStyle: 'bold' },
      1: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastAutoTableFinalY(doc, y + 36) + 8;

  if (payment.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...brandGreen);
    doc.text('Payment Notes:', marginX, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...darkInk);
    const wrapped = doc.splitTextToSize(payment.notes, contentWidth);
    doc.text(wrapped, marginX, y);
    y += wrapped.length * 4 + 4;
  }

  if (isReversed && payment.reversalReason) {
    doc.setFillColor(...dangerFill);
    doc.setDrawColor(...dangerRed);
    const revLines = doc.splitTextToSize(
      `Reversal Reason: ${payment.reversalReason}${
        payment.reversedByEmail ? ` (Reversed by ${payment.reversedByEmail})` : ''
      }`,
      contentWidth - 6
    );
    const boxH = revLines.length * 4 + 8;
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...dangerRed);
    doc.text(revLines, marginX + 3, y + 5.5);
    y += boxH + 6;
  }

  y += 10;
  doc.setDrawColor(...hairline);
  doc.line(marginX, y, marginX + 68, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...darkInk);
  doc.text('Recorded & Verified By', marginX, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedInk);
  doc.text(
    payment.recordedByEmail || payment.verifiedByEmail || company.companyName,
    marginX,
    y + 8.5
  );

  const footerY = pageHeight - 12;
  doc.setDrawColor(...hairline);
  doc.line(marginX, footerY - 4, pageWidth - marginX, footerY - 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...subtleInk);
  doc.text(`${company.companyName}  •  Reg: ${company.registrationNumber}`, marginX, footerY);
  doc.text('Page 1 of 1', pageWidth - marginX, footerY, { align: 'right' });

  return doc.output('blob');
}

export async function downloadPaymentReceiptPdf(params: {
  payment: PaymentRecord;
  invoice: InvoicePdfDocumentInput;
  context: InvoicePdfContext;
}): Promise<Blob> {
  const blob = await generatePaymentReceiptPdfBlob(params);
  const receiptId = params.payment.receiptNumber || params.payment.referenceNumber || params.payment.id;
  triggerBlobDownload(blob, `${safeFileSegment(receiptId)}.pdf`);
  return blob;
}
