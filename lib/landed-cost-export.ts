import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { neutralizeCsvCell } from './data-protection-config';
import { ALLOCATION_METHOD_LABELS, EXPENSE_GROUP_LABELS, SHIPPING_METHOD_LABELS } from './landed-cost-engine';
import { LandedCostShipment } from './types';

export type LandedCostReportKey =
  | 'shipment_summary'
  | 'product_landed_cost'
  | 'expense_breakdown'
  | 'allocation_detail'
  | 'historical_comparison';

export interface LandedCostReportTable {
  key: LandedCostReportKey;
  title: string;
  subtitle: string;
  totalsNote: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function fmt(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  return safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function safeSlug(raw: string): string {
  return (raw || 'landed-cost')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function buildLandedCostReport(
  reportKey: LandedCostReportKey,
  shipments: LandedCostShipment[],
  selectedShipment: LandedCostShipment | null
): LandedCostReportTable {
  if (reportKey === 'shipment_summary') {
    const list = selectedShipment ? [selectedShipment] : shipments;
    const totalLanded = list.reduce((a, s) => a + (s.calculationSnapshot?.totalLandedCostLkr || 0), 0);
    const totalExpenses = list.reduce((a, s) => a + (s.calculationSnapshot?.totalShipmentExpensesLkr || 0), 0);
    return {
      key: reportKey,
      title: 'Shipment Cost Summary',
      subtitle: selectedShipment
        ? `Shipment ${selectedShipment.shipmentReference} (${selectedShipment.supplierName})`
        : `${list.length} shipment(s) included`,
      totalsNote: `Total Shipment Expenses: LKR ${fmt(totalExpenses)} | Total Landed Cost: LKR ${fmt(totalLanded)}`,
      headers: [
        'Reference',
        'Supplier',
        'Origin',
        'Method',
        'Date',
        'Status',
        'Currency / Rate',
        'Product Cost (LKR)',
        'International (LKR)',
        'Import (LKR)',
        'Local (LKR)',
        'Custom (LKR)',
        'Total Expenses (LKR)',
        'Total Landed (LKR)',
        'Overhead %',
      ],
      rows: list.map((s) => {
        const snap = s.calculationSnapshot;
        return [
          s.shipmentReference,
          s.supplierName,
          s.originCountry,
          SHIPPING_METHOD_LABELS[s.shippingMethod] || s.shippingMethod,
          s.shipmentDate,
          s.status,
          `${s.currency} @ ${s.exchangeRateToLkr}`,
          fmt(snap.totalProductPurchaseLkr),
          fmt(snap.totalInternationalLkr),
          fmt(snap.totalImportLkr),
          fmt(snap.totalLocalLkr),
          fmt(snap.totalCustomLkr),
          fmt(snap.totalShipmentExpensesLkr),
          fmt(snap.totalLandedCostLkr),
          `${snap.overheadRatioPercent.toFixed(2)}%`,
        ];
      }),
    };
  }

  if (reportKey === 'product_landed_cost') {
    const list = selectedShipment ? [selectedShipment] : shipments;
    const rows: Array<Array<string | number>> = [];
    let totalUnits = 0;
    let totalLanded = 0;
    for (const s of list) {
      for (const b of s.calculationSnapshot?.productBreakdowns || []) {
        totalUnits += b.quantity;
        totalLanded += b.totalLandedCostLkr;
        rows.push([
          s.shipmentReference,
          b.sku,
          b.variantLabel ? `${b.productName} (${b.variantLabel})` : b.productName,
          b.quantity,
          `${s.currency} ${fmt(b.unitPriceForeign)}`,
          fmt(b.linePurchaseLkr),
          fmt(b.allocatedInternationalLkr),
          fmt(b.allocatedImportLkr),
          fmt(b.allocatedLocalLkr),
          fmt(b.allocatedCustomLkr),
          fmt(b.totalLandedCostLkr),
          fmt(b.landedCostPerUnitLkr),
          `${b.upliftPercent.toFixed(2)}%`,
        ]);
      }
    }
    return {
      key: reportKey,
      title: 'Product-wise Landed Cost Report',
      subtitle: selectedShipment
        ? `Shipment ${selectedShipment.shipmentReference} (${selectedShipment.currency} @ ${selectedShipment.exchangeRateToLkr})`
        : `Across ${list.length} shipment(s)`,
      totalsNote: `Total Units: ${totalUnits} | Total Landed Cost: LKR ${fmt(totalLanded)}`,
      headers: [
        'Shipment',
        'SKU',
        'Product / Variation',
        'Qty',
        'Unit Price (FC)',
        'Purchase (LKR)',
        'Intl (LKR)',
        'Import (LKR)',
        'Local (LKR)',
        'Custom (LKR)',
        'Total Landed (LKR)',
        'Landed / Unit (LKR)',
        'Uplift %',
      ],
      rows,
    };
  }

  if (reportKey === 'expense_breakdown') {
    const list = selectedShipment ? [selectedShipment] : shipments;
    const grouped = new Map<string, { group: string; category: string; count: number; totalLkr: number }>();
    let grandTotal = 0;
    for (const s of list) {
      for (const e of s.expenses || []) {
        const key = `${e.group}__${e.categoryLabel}`;
        const cur = grouped.get(key) || {
          group: EXPENSE_GROUP_LABELS[e.group] || e.group,
          category: e.categoryLabel,
          count: 0,
          totalLkr: 0,
        };
        cur.count += 1;
        cur.totalLkr += e.amountLkr;
        grandTotal += e.amountLkr;
        grouped.set(key, cur);
      }
    }
    const rows = Array.from(grouped.values())
      .sort((a, b) => b.totalLkr - a.totalLkr)
      .map((g) => [
        g.group,
        g.category,
        g.count,
        fmt(g.totalLkr),
        grandTotal > 0 ? `${((g.totalLkr / grandTotal) * 100).toFixed(2)}%` : '0.00%',
      ]);
    return {
      key: reportKey,
      title: 'Expense Category Breakdown',
      subtitle: selectedShipment
        ? `Shipment ${selectedShipment.shipmentReference}`
        : `Aggregated across ${list.length} shipment(s)`,
      totalsNote: `Total Shipment Expenses: LKR ${fmt(grandTotal)}`,
      headers: ['Cost Group', 'Category', 'Entries', 'Amount (LKR)', '% of Expenses'],
      rows,
    };
  }

  if (reportKey === 'allocation_detail') {
    const target = selectedShipment ? [selectedShipment] : shipments.slice(0, 5);
    const rows: Array<Array<string | number>> = [];
    for (const s of target) {
      for (const alloc of s.calculationSnapshot?.expenseAllocations || []) {
        for (const sh of alloc.shares) {
          rows.push([
            s.shipmentReference,
            alloc.categoryLabel,
            EXPENSE_GROUP_LABELS[alloc.group] || alloc.group,
            ALLOCATION_METHOD_LABELS[alloc.allocationMethod] || alloc.allocationMethod,
            fmt(alloc.originalAmountLkr),
            sh.sku,
            sh.variantLabel ? `${sh.productName} (${sh.variantLabel})` : sh.productName,
            `${sh.sharePercent.toFixed(2)}%`,
            fmt(sh.allocatedLkr),
            fmt(alloc.roundingAdjustmentLkr),
          ]);
        }
      }
    }
    return {
      key: reportKey,
      title: 'Cost Allocation Report',
      subtitle: selectedShipment
        ? `Exact-cent expense shares for ${selectedShipment.shipmentReference}`
        : `Showing up to ${target.length} shipment(s)`,
      totalsNote: `Total Allocation Rows: ${rows.length} (Largest-Remainder cent reconciliation applied)`,
      headers: [
        'Shipment',
        'Expense Category',
        'Group',
        'Method',
        'Original (LKR)',
        'SKU',
        'Product',
        'Share %',
        'Allocated (LKR)',
        'Rounding Adj (LKR)',
      ],
      rows,
    };
  }

  // historical_comparison
  const active = shipments.filter((s) => s.status !== 'cancelled');
  const sorted = [...active].sort((a, b) => a.shipmentDate.localeCompare(b.shipmentDate));
  return {
    key: reportKey,
    title: 'Historical Shipment Comparison',
    subtitle: `${sorted.length} active/finalized shipment(s) ordered chronologically`,
    totalsNote: 'Exchange rates reflect preserved historical shipment snapshots.',
    headers: [
      'Date',
      'Reference',
      'Supplier',
      'Status',
      'Exchange Rate',
      'Total Units',
      'Purchase (LKR)',
      'Total Expenses (LKR)',
      'Total Landed (LKR)',
      'Avg Landed / Unit (LKR)',
      'Overhead %',
    ],
    rows: sorted.map((s) => {
      const snap = s.calculationSnapshot;
      const avgUnit = snap.totalQuantity > 0 ? snap.totalLandedCostLkr / snap.totalQuantity : 0;
      return [
        s.shipmentDate,
        s.shipmentReference,
        s.supplierName,
        s.status,
        `${s.currency} @ ${s.exchangeRateToLkr}`,
        snap.totalQuantity,
        fmt(snap.totalProductPurchaseLkr),
        fmt(snap.totalShipmentExpensesLkr),
        fmt(snap.totalLandedCostLkr),
        fmt(avgUnit),
        `${snap.overheadRatioPercent.toFixed(2)}%`,
      ];
    }),
  };
}

export function serializeReportToSafeCsv(report: LandedCostReportTable): string {
  const headerLine = report.headers.map((h) => neutralizeCsvCell(h)).join(',');
  const dataLines = report.rows.map((r) => r.map((cell) => neutralizeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function downloadLandedCostCsv(report: LandedCostReportTable, tag?: string): void {
  const dateTag = tag || new Date().toISOString().slice(0, 10);
  const csv = serializeReportToSafeCsv(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hi-oppa-${safeSlug(report.title)}-${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadLandedCostPdf(report: LandedCostReportTable, tag?: string): void {
  const dateTag = tag || new Date().toISOString().slice(0, 10);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setTextColor(27, 94, 32);
  doc.text(`HI OPPA ERP — ${report.title}`, 14, 14);

  doc.setFontSize(9);
  doc.setTextColor(74, 85, 74);
  doc.text(`${report.subtitle}  |  Generated: ${new Date().toLocaleString()}`, 14, 20);
  doc.text(report.totalsNote, 14, 25);

  autoTable(doc, {
    startY: 30,
    head: [report.headers],
    body: report.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    styles: {
      fontSize: 7,
      cellPadding: 1.8,
      textColor: [23, 28, 24],
      lineColor: [230, 235, 230],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [27, 94, 32],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [245, 247, 245],
    },
    margin: { left: 14, right: 14, bottom: 14 },
  });

  doc.save(`hi-oppa-${safeSlug(report.title)}-${dateTag}.pdf`);
}
