'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CreditCard,
  Download,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteExpenseReceipt,
  fetchExpenseReceiptBlobUrl,
  replaceExpenseReceipt,
  uploadExpenseReceipt,
} from '@/lib/expense-service';
import { NormalizedExpenseRecord } from '@/lib/expense-validation';
import { ManagementActor } from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  AuditLogRecord,
  ExpenseAttachmentRecord,
  ExpensePaymentRecord,
} from '@/lib/types';

export function ReceiptViewerModal({
  attachment,
  onClose,
}: {
  attachment: ExpenseAttachmentRecord;
  onClose: () => void;
}) {
  const [fetchState, setFetchState] = useState<{
    attachmentId: string;
    blobUrl: string | null;
    contentType: string;
    err: string | null;
  }>({
    attachmentId: '',
    blobUrl: null,
    contentType: attachment.contentType || '',
    err: null,
  });

  const loading = fetchState.attachmentId !== attachment.id;
  const blobUrl = fetchState.attachmentId === attachment.id ? fetchState.blobUrl : null;
  const contentType =
    fetchState.attachmentId === attachment.id
      ? fetchState.contentType
      : attachment.contentType || '';
  const err = fetchState.attachmentId === attachment.id ? fetchState.err : null;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    fetchExpenseReceiptBlobUrl(attachment, false)
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.blobUrl);
          return;
        }
        objectUrl = res.blobUrl;
        setFetchState({
          attachmentId: attachment.id,
          blobUrl: res.blobUrl,
          contentType: res.contentType,
          err: null,
        });
      })
      .catch((error) => {
        if (active) {
          setFetchState({
            attachmentId: attachment.id,
            blobUrl: null,
            contentType: attachment.contentType || '',
            err: toSafeUserMessage(error, 'Unable to load receipt preview.'),
          });
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment]);

  const handleDownload = async () => {
    try {
      const res = await fetchExpenseReceiptBlobUrl(attachment, true);
      const a = document.createElement('a');
      a.href = res.blobUrl;
      a.download = attachment.fileName || 'expense-receipt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(res.blobUrl), 1500);
    } catch (error) {
      setFetchState((prev) => ({
        ...prev,
        attachmentId: attachment.id,
        err: toSafeUserMessage(error, 'Download failed.'),
      }));
    }
  };

  const isPdf = contentType.includes('pdf') || attachment.fileName.toLowerCase().endsWith('.pdf');

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/65" onClick={onClose} />
      <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f5f7f5]">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#171c18] truncate">
              {attachment.fileName}
            </h3>
            <p className="text-[11px] text-[#4a554a]">
              {Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB &bull;{' '}
              {attachment.contentType}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9]"
              aria-label="Close receipt viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 bg-[#f5f7f5] flex items-center justify-center min-h-[360px]">
          {loading ? (
            <div className="text-xs font-semibold text-[#4a554a]">
              Decrypting &amp; loading receipt document...
            </div>
          ) : err ? (
            <div className="p-4 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#93000a]">
              {err}
            </div>
          ) : blobUrl ? (
            isPdf ? (
              <iframe
                src={blobUrl}
                title={attachment.fileName}
                className="w-full h-[68vh] rounded-xl border border-[#e6ebe6] bg-white"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={blobUrl}
                alt={attachment.fileName}
                className="max-w-full max-h-[68vh] object-contain rounded-xl border border-[#e6ebe6] bg-white shadow-xs"
              />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ExpenseDetailModal({
  expense,
  payments,
  attachments,
  auditLogs,
  currency,
  actor,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onClose,
  onEdit,
  onRecordPayment,
  onPreviewAttachment,
}: {
  expense: NormalizedExpenseRecord;
  payments: ExpensePaymentRecord[];
  attachments: ExpenseAttachmentRecord[];
  auditLogs: AuditLogRecord[];
  currency: string;
  actor: ManagementActor | null;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onClose: () => void;
  onEdit: () => void;
  onRecordPayment: () => void;
  onPreviewAttachment: (att: ExpenseAttachmentRecord) => void;
}) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingAtt, setReplacingAtt] = useState<ExpenseAttachmentRecord | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !actor || files.length === 0) return;
    setErrMsg(null);
    setBusyMsg('Uploading receipt document(s)...');
    try {
      for (const file of Array.from(files)) {
        await uploadExpenseReceipt(expense.id, file, actor);
      }
    } catch (err) {
      setErrMsg(toSafeUserMessage(err, 'Failed to upload receipt.'));
    } finally {
      setBusyMsg(null);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (file: File | undefined) => {
    if (!file || !replacingAtt || !actor) return;
    setErrMsg(null);
    setBusyMsg('Replacing receipt document...');
    try {
      await replaceExpenseReceipt(replacingAtt, file, actor);
    } catch (err) {
      setErrMsg(toSafeUserMessage(err, 'Failed to replace receipt.'));
    } finally {
      setBusyMsg(null);
      setReplacingAtt(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleDeleteAttachment = async (att: ExpenseAttachmentRecord) => {
    if (!actor) return;
    setErrMsg(null);
    setBusyMsg(`Removing ${att.fileName}...`);
    try {
      await deleteExpenseReceipt(att, actor);
    } catch (err) {
      setErrMsg(toSafeUserMessage(err, 'Failed to remove attachment.'));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDownloadAttachment = async (att: ExpenseAttachmentRecord) => {
    try {
      const res = await fetchExpenseReceiptBlobUrl(att, true);
      const a = document.createElement('a');
      a.href = res.blobUrl;
      a.download = att.fileName || 'receipt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(res.blobUrl), 1500);
    } catch (err) {
      setErrMsg(toSafeUserMessage(err, 'Download failed.'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/55" onClick={onClose} />
      <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-3 bg-[#f5f7f5]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-extrabold text-[#1b5e20] bg-[#e8f5e9] px-2 py-0.5 rounded">
                {expense.expenseNumber}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                  expense.paymentStatus === 'paid'
                    ? 'bg-[#1b5e20] text-white'
                    : expense.paymentStatus === 'partially_paid'
                    ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784]'
                    : 'bg-[#ffdad6]/80 text-[#93000a]'
                }`}
              >
                {expense.paymentStatus.replace('_', ' ')}
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#171c18] mt-1 truncate">
              {expense.title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {actor && canEdit && expense.outstandingBalanceLkr > 0 && (
              <button
                type="button"
                onClick={onRecordPayment}
                className="h-8 px-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Record Payment</span>
              </button>
            )}
            {actor && canEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="h-8 px-3 rounded-lg border border-[#a5d6a7] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold"
              >
                Edit Expense
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9]"
              aria-label="Close expense detail"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {(errMsg || busyMsg) && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold ${
                errMsg
                  ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
                  : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
              }`}
            >
              {errMsg || busyMsg}
            </div>
          )}

          {/* Metadata & Financial Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Expense Summary
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
                <span className="text-[#4a554a]">Category:</span>
                <span className="font-bold text-[#171c18]">{expense.categoryName}</span>
                <span className="text-[#4a554a]">Expense Date:</span>
                <span className="font-mono font-bold">{expense.expenseDate}</span>
                <span className="text-[#4a554a]">Vendor / Supplier:</span>
                <span className="font-bold">{expense.vendor || 'Unspecified'}</span>
                <span className="text-[#4a554a]">Bill / Ref No:</span>
                <span className="font-mono">{expense.referenceNumber || '—'}</span>
                <span className="text-[#4a554a]">Cost Scope:</span>
                <span className="font-semibold">
                  {expense.costScope === 'landed_import'
                    ? 'Import / Landed Stock Cost'
                    : 'Operating Expense'}
                </span>
                <span className="text-[#4a554a]">Recorded By:</span>
                <span className="truncate">{expense.recordedByEmail}</span>
              </div>
              {(expense.description || expense.notes) && (
                <div className="pt-2 border-t border-[#e6ebe6] text-[11px] text-[#4a554a]">
                  <strong className="text-[#171c18]">Description:</strong>{' '}
                  {expense.description || expense.notes}
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Amount &amp; Settlement Breakdown
              </div>
              <div className="space-y-1 text-[11px] tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Base Amount:</span>
                  <span className="font-semibold">
                    {currency} {expense.baseAmountLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Additional Charges:</span>
                  <span className="font-semibold">
                    +{currency} {expense.additionalChargesLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Tax Amount:</span>
                  <span className="font-semibold">
                    +{currency} {expense.taxLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Discount:</span>
                  <span className="font-semibold text-[#1b5e20]">
                    &minus;{currency} {expense.discountLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-[#e6ebe6] text-xs font-extrabold">
                  <span>Final Total:</span>
                  <span>
                    {currency} {expense.finalAmountLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-[#1b5e20] font-bold">
                  <span>Amount Paid:</span>
                  <span>
                    {currency} {expense.amountPaidLkr.toLocaleString()}
                  </span>
                </div>
                <div
                  className={`flex justify-between font-extrabold ${
                    expense.outstandingBalanceLkr > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
                  }`}
                >
                  <span>Outstanding Balance:</span>
                  <span>
                    {currency} {expense.outstandingBalanceLkr.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Receipts & Supporting Bills */}
          <div className="rounded-xl border border-[#e6ebe6] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Supporting Receipts &amp; Bills ({attachments.length})</span>
              </div>
              {actor && (canCreate || canEdit) && (
                <div>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={(e) => void handleUploadFiles(e.target.files)}
                    className="hidden"
                  />
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={(e) => void handleReplaceFile(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-[#e8f5e9] hover:bg-[#a5d6a7]/50 border border-[#a5d6a7] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Receipt (PDF / JPG / PNG)</span>
                  </button>
                </div>
              )}
            </div>

            {attachments.length === 0 ? (
              <div className="py-5 text-center rounded-lg bg-[#f5f7f5] text-[11px] text-[#4a554a]">
                No receipts or invoices uploaded for this expense yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {attachments.map((att) => {
                  const isPdf = att.contentType.includes('pdf');
                  return (
                    <div
                      key={att.id}
                      className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                          {isPdf ? (
                            <FileText className="w-4 h-4" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-[#171c18] truncate">{att.fileName}</div>
                          <div className="text-[10px] text-[#717a6d]">
                            {Math.max(1, Math.round(att.sizeBytes / 1024))} KB &bull;{' '}
                            {isPdf ? 'PDF' : 'Image'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewAttachment(att)}
                          className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:bg-[#e8f5e9] text-[#1b5e20]"
                          title="Preview receipt"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att)}
                          className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:bg-[#e8f5e9] text-[#1b5e20]"
                          title="Download receipt"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {actor && canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplacingAtt(att);
                              replaceInputRef.current?.click();
                            }}
                            className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:bg-[#e8f5e9] text-[#4a554a]"
                            title="Replace document"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {actor && canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAttachment(att)}
                            className="p-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:bg-[#ffdad6]/50 text-[#ba1a1a]"
                            title="Delete receipt"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payment History Timeline */}
          <div className="rounded-xl border border-[#e6ebe6] p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Payment History ({payments.length})</span>
            </div>
            {payments.length === 0 ? (
              <p className="text-[11px] text-[#4a554a]">
                {expense.paymentStatus === 'paid'
                  ? `Settled in full on ${expense.paymentDate || expense.expenseDate} via ${expense.paymentMethod.replace('_', ' ')}.`
                  : 'No payment installments logged yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[#e6ebe6] border border-[#e6ebe6] rounded-lg overflow-hidden">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="px-3 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <div className="font-bold text-[#171c18]">
                        {p.paymentDate} &bull; {p.paymentMethod.replace('_', ' ').toUpperCase()}
                        {p.referenceNumber ? ` • Ref: ${p.referenceNumber}` : ''}
                      </div>
                      {p.notes && <div className="text-[#4a554a]">{p.notes}</div>}
                    </div>
                    <div className="font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {p.amountLkr.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Trail */}
          {auditLogs.length > 0 && (
            <div className="rounded-xl border border-[#e6ebe6] p-4 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Expense Change &amp; Audit History ({auditLogs.length})</span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px]"
                  >
                    <div className="flex justify-between gap-2 font-bold text-[#171c18]">
                      <span>{log.summary}</span>
                      <span className="text-[10px] text-[#717a6d] shrink-0">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                      </span>
                    </div>
                    {(log.previousValues || log.updatedValues) && (
                      <div className="text-[10px] text-[#4a554a] mt-0.5 font-mono">
                        {log.previousValues ? `Prev: ${log.previousValues}` : ''}
                        {log.previousValues && log.updatedValues ? ' → ' : ''}
                        {log.updatedValues ? `New: ${log.updatedValues}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ExpensePrintReportModal({
  title,
  periodLabel,
  currency,
  totalAmount,
  paidAmount,
  outstandingAmount,
  expenses,
  onClose,
}: {
  title: string;
  periodLabel: string;
  currency: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  expenses: NormalizedExpenseRecord[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/60 no-print" onClick={onClose} />
      <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#e6ebe6] flex items-center justify-between bg-[#f5f7f5] no-print">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Printable Expense PDF Statement
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Save PDF / Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div id="expense-report-printable" className="space-y-5 text-[#171c18]">
            <div className="flex items-start justify-between border-b-2 border-[#1b5e20] pb-4">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-[#1b5e20]">
                  HI OPPA (PVT) LTD — {title}
                </h2>
                <p className="text-xs text-[#4a554a]">
                  Period: {periodLabel} &bull; Generated: {new Date().toLocaleString()}
                </p>
              </div>
              <div className="text-right text-xs">
                <div className="font-bold">Authorized Financial Ledger</div>
                <div className="text-[#4a554a]">{expenses.length} Expense Record(s)</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5]">
                <div className="text-[10px] font-bold uppercase text-[#4a554a]">Total Expenses</div>
                <div className="text-base font-extrabold tabular-nums">
                  {currency} {totalAmount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#e6ebe6] bg-[#e8f5e9]/60">
                <div className="text-[10px] font-bold uppercase text-[#1b5e20]">Total Paid</div>
                <div className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                  {currency} {paidAmount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#e6ebe6] bg-[#ffdad6]/40">
                <div className="text-[10px] font-bold uppercase text-[#93000a]">
                  Outstanding Unpaid
                </div>
                <div className="text-base font-extrabold text-[#ba1a1a] tabular-nums">
                  {currency} {outstandingAmount.toLocaleString()}
                </div>
              </div>
            </div>

            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="border-b border-[#1b5e20] text-[#4a554a] uppercase text-[9px]">
                  <th className="py-2 pr-2 font-extrabold">Expense ID</th>
                  <th className="py-2 pr-2 font-extrabold">Date</th>
                  <th className="py-2 pr-2 font-extrabold">Title</th>
                  <th className="py-2 pr-2 font-extrabold">Category</th>
                  <th className="py-2 pr-2 font-extrabold">Vendor</th>
                  <th className="py-2 pr-2 font-extrabold text-right">Total</th>
                  <th className="py-2 pr-2 font-extrabold text-right">Paid</th>
                  <th className="py-2 pr-2 font-extrabold text-right">Balance</th>
                  <th className="py-2 font-extrabold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2 pr-2 font-mono font-bold">{ex.expenseNumber}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{ex.expenseDate}</td>
                    <td className="py-2 pr-2 font-semibold">{ex.title}</td>
                    <td className="py-2 pr-2">{ex.categoryName}</td>
                    <td className="py-2 pr-2">{ex.vendor}</td>
                    <td className="py-2 pr-2 text-right font-bold tabular-nums">
                      {currency} {ex.finalAmountLkr.toLocaleString()}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      {currency} {ex.amountPaidLkr.toLocaleString()}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      {currency} {ex.outstandingBalanceLkr.toLocaleString()}
                    </td>
                    <td className="py-2 text-right uppercase text-[9px] font-bold">
                      {ex.paymentStatus.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
