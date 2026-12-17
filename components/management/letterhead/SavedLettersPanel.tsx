'use client';

import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileCheck2,
  FileEdit,
  FolderOpen,
  Search,
  Trash2,
} from 'lucide-react';
import { downloadLetterDocumentPdf } from '@/lib/letterhead-pdf';
import {
  CorporateLetterDocument,
  LetterCategory,
  LetterStatus,
} from '@/lib/letterhead-types';

interface SavedLettersPanelProps {
  letters: CorporateLetterDocument[];
  loading: boolean;
  onOpenLetter: (letter: CorporateLetterDocument) => void;
  onDuplicateLetter: (letter: CorporateLetterDocument) => Promise<void>;
  onDeleteLetter: (letter: CorporateLetterDocument) => Promise<void>;
  onNotify: (kind: 'success' | 'error', message: string) => void;
}

const CATEGORY_LABELS: Record<LetterCategory, string> = {
  general: 'General Communication',
  customer: 'Customer Letter',
  supplier: 'Supplier Letter',
  partner: 'Partner Letter',
  request: 'Official Request',
  payment: 'Payment Notification',
  confirmation: 'Business Confirmation',
  meeting: 'Meeting Request',
  custom: 'Custom Letter',
};

export function SavedLettersPanel({
  letters,
  loading,
  onOpenLetter,
  onDuplicateLetter,
  onDeleteLetter,
  onNotify,
}: SavedLettersPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LetterStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LetterCategory>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CorporateLetterDocument | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters.filter((ltr) => {
      if (statusFilter !== 'all' && ltr.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && ltr.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ltr.subject.toLowerCase().includes(q) ||
        ltr.referenceNumber.toLowerCase().includes(q) ||
        ltr.recipientName.toLowerCase().includes(q) ||
        ltr.recipientCompany.toLowerCase().includes(q)
      );
    });
  }, [letters, searchQuery, statusFilter, categoryFilter]);

  const handleDownloadPdf = async (letter: CorporateLetterDocument) => {
    setBusyId(letter.id);
    try {
      await downloadLetterDocumentPdf(letter);
      onNotify('success', `Downloaded PDF for "${letter.subject || letter.referenceNumber}".`);
    } catch {
      onNotify('error', 'Failed to export letter PDF.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-[#E2E8E2] bg-white p-4 flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#4A554A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by subject, reference #, recipient, company..."
            className="w-full rounded-xl border border-[#E2E8E2] pl-9 pr-3 py-2 text-sm text-[#171C18] focus:border-[#1B5E20] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E2E8E2] p-0.5 bg-[#F5F7F5]">
            {(
              [
                ['all', 'All'],
                ['draft', 'Drafts'],
                ['final', 'Final Letters'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  statusFilter === val
                    ? 'bg-[#1B5E20] text-white'
                    : 'text-[#4A554A] hover:text-[#171C18]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | LetterCategory)}
            className="rounded-xl border border-[#E2E8E2] px-3 py-2 text-xs font-semibold text-[#171C18] bg-white"
          >
            <option value="all">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table / Cards List */}
      <div className="rounded-2xl border border-[#E2E8E2] bg-white overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#4A554A]">
            Loading saved corporate letters...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#171C18]">No saved letters match this view.</p>
            <p className="text-xs text-[#4A554A]">
              Compose a letter in Create New Letter and save it as a draft or final document.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8E2]">
            {filtered.map((letter) => (
              <div
                key={letter.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F5F7F5]/60 transition"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-[#1B5E20] bg-[#E8F5E9] px-2 py-0.5 rounded">
                      {letter.referenceNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                        letter.status === 'final'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {letter.status === 'final' ? (
                        <FileCheck2 className="w-3 h-3" />
                      ) : (
                        <FileEdit className="w-3 h-3" />
                      )}
                      {letter.status === 'final' ? 'Final' : 'Draft'}
                    </span>
                    <span className="text-[11px] font-medium text-[#4A554A]">
                      {CATEGORY_LABELS[letter.category] || letter.category}
                    </span>
                    <span className="text-[11px] text-[#4A554A]">
                      • Design: {letter.letterheadDesign?.templateName || 'Custom'}
                    </span>
                  </div>

                  <h4 className="text-sm font-bold text-[#171C18] truncate">
                    {letter.subject || 'Untitled Corporate Letter'}
                  </h4>

                  <div className="text-xs text-[#4A554A] flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      To:{' '}
                      <strong className="text-[#171C18]">
                        {letter.recipientName || letter.recipientCompany || 'Unspecified Recipient'}
                      </strong>
                      {letter.recipientCompany && letter.recipientName
                        ? ` (${letter.recipientCompany})`
                        : ''}
                    </span>
                    <span>Letter Date: {letter.letterDate}</span>
                    {letter.createdByEmail && <span>Author: {letter.createdByEmail}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenLetter(letter)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#154A19]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Open &amp; Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === letter.id}
                    onClick={() => handleDownloadPdf(letter)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B5E20]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#1B5E20] hover:bg-[#E8F5E9] disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    disabled={busyId === letter.id}
                    onClick={async () => {
                      setBusyId(letter.id);
                      try {
                        await onDuplicateLetter(letter);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171C18] hover:bg-[#F5F7F5]"
                    title="Duplicate letter"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(letter)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    title="Delete letter"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E2] max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#171C18]">Delete Saved Letter?</h3>
            <p className="text-xs text-[#4A554A] leading-relaxed">
              This will permanently remove{' '}
              <strong className="text-[#171C18]">{confirmDelete.subject}</strong> (
              {confirmDelete.referenceNumber}). This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-xl border border-[#E2E8E2] px-4 py-2 text-xs font-semibold text-[#4A554A]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  await onDeleteLetter(target);
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
