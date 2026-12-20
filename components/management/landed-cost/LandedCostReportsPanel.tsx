'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3, Download, FileText } from 'lucide-react';
import {
  buildLandedCostReport,
  downloadLandedCostCsv,
  downloadLandedCostPdf,
  LandedCostReportKey,
} from '@/lib/landed-cost-export';
import { logLandedCostExportApi } from '@/lib/landed-cost-service';
import { LandedCostShipment } from '@/lib/types';

const REPORT_OPTIONS: Array<{ key: LandedCostReportKey; label: string }> = [
  { key: 'shipment_summary', label: 'Shipment Cost Summary' },
  { key: 'product_landed_cost', label: 'Product-wise Landed Cost' },
  { key: 'expense_breakdown', label: 'Expense Category Breakdown' },
  { key: 'allocation_detail', label: 'Cost Allocation Report' },
  { key: 'historical_comparison', label: 'Historical Shipment Comparison' },
];

export function LandedCostReportsPanel({
  shipments,
  canExport,
}: {
  shipments: LandedCostShipment[];
  canExport: boolean;
}) {
  const [reportKey, setReportKey] = useState<LandedCostReportKey>('shipment_summary');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>('all');

  const selectedShipment = useMemo(
    () =>
      selectedShipmentId === 'all'
        ? null
        : shipments.find((s) => s.id === selectedShipmentId) || null,
    [selectedShipmentId, shipments]
  );

  const report = useMemo(
    () => buildLandedCostReport(reportKey, shipments, selectedShipment),
    [reportKey, shipments, selectedShipment]
  );

  const handleExport = async (format: 'csv' | 'pdf') => {
    if (format === 'csv') downloadLandedCostCsv(report);
    else downloadLandedCostPdf(report);
    await logLandedCostExportApi({
      reportType: report.key,
      format,
      shipmentReference: selectedShipment?.shipmentReference || 'all-shipments',
    }).catch(() => {});
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#171c18] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#1b5e20]" />
              Landed Cost Reports & Exports
            </h3>
            <p className="text-xs text-[#717a6d]">
              CSV exports are formula-injection safe. PDF reports use formatted landscape A4 tables.
            </p>
          </div>
          {canExport && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={report.rows.length === 0}
                onClick={() => void handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-[#1b5e20]" /> Export CSV
              </button>
              <button
                type="button"
                disabled={report.rows.length === 0}
                onClick={() => void handleExport('pdf')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" /> Export PDF
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setReportKey(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                reportKey === opt.key
                  ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                  : 'bg-[#f5f7f5] text-[#4a554a] border-[#e6ebe6] hover:bg-[#e8f5e9]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {reportKey !== 'historical_comparison' && (
          <div className="flex items-center gap-2 text-xs">
            <label className="font-bold text-[#4a554a]">Filter Shipment:</label>
            <select
              value={selectedShipmentId}
              onChange={(e) => setSelectedShipmentId(e.target.value)}
              className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-1.5 text-xs"
            >
              <option value="all">All Shipments ({shipments.length})</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shipmentReference} — {s.supplierName} ({s.shipmentDate})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#e6ebe6] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#e6ebe6] bg-[#f5f7f5]">
          <div className="text-xs font-extrabold text-[#171c18]">{report.title}</div>
          <div className="text-[11px] text-[#4a554a]">
            {report.subtitle} · {report.totalsNote}
          </div>
        </div>
        {report.rows.length === 0 ? (
          <p className="text-xs text-[#717a6d] text-center py-8">
            No shipment data available for this report yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-white text-[#4a554a] uppercase text-[10px] tracking-wider border-b border-[#e6ebe6]">
                  {report.headers.map((h) => (
                    <th key={h} className="text-left p-2.5 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {report.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-[#f5f7f5]/60">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="p-2.5 whitespace-nowrap font-mono text-[#171c18]">
                        {String(cell ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
