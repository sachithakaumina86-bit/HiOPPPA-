'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Globe,
  Plus,
  Search,
  Send,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  ManagementActor,
  reviewContentChangeRequest,
  submitContentChangeRequest,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { ContentChangeRequest } from '@/lib/types';

const REQUEST_TYPE_LABELS: Record<ContentChangeRequest['requestType'], string> = {
  product_update: 'Product Detail / Price Update',
  new_product: 'New Korean Product Proposal',
  promotion_request: 'Offer / Flash Deal Proposal',
  website_content: 'Homepage / Banner / Copy Change',
};

export function ContentCoordinationModule({
  requests,
}: {
  requests: ContentChangeRequest[];
}) {
  const { user, role, adminProfile, directorProfile } = useAdminAuth();
  const { products, offers, categories, brands, collections, websiteSettings } = useCms();

  const [statusFilter, setStatusFilter] = useState<
    'all' | ContentChangeRequest['status']
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [reqType, setReqType] = useState<ContentChangeRequest['requestType']>('promotion_request');
  const [targetEntityId, setTargetEntityId] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [proposedChanges, setProposedChanges] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Owner Review Modal
  const [reviewTarget, setReviewTarget] = useState<{
    request: ContentChangeRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actor: (ManagementActor & { name?: string }) | null =
    user && role
      ? {
          uid: user.uid,
          email: user.email || 'staff',
          role,
          name:
            role === 'owner'
              ? adminProfile?.displayName || 'HI OPPA Owner'
              : directorProfile?.displayName || 'HI OPPA Director',
        }
      : null;

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q) ||
        r.requestType.toLowerCase().includes(q)
      );
    });
  }, [requests, searchQuery, statusFilter]);

  const counts = useMemo(
    () => ({
      total: requests.length,
      pending: requests.filter((r) => r.status === 'pending_owner_approval').length,
      approved: requests.filter((r) => r.status === 'approved').length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
    }),
    [requests]
  );

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await submitContentChangeRequest(
        {
          requestType: reqType,
          targetEntityId: targetEntityId.trim() || undefined,
          title,
          summary,
          proposedChanges,
        },
        actor
      );
      setNotice(`Submitted "${title.trim()}" for Owner approval.`);
      setCreateOpen(false);
      setTitle('');
      setSummary('');
      setProposedChanges('');
      setTargetEntityId('');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to submit coordination request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || actor.role !== 'owner' || !reviewTarget || reviewing) return;
    setReviewing(true);
    setError(null);
    setNotice(null);
    try {
      await reviewContentChangeRequest(
        {
          request: reviewTarget.request,
          decision: reviewTarget.decision,
          reviewNote,
        },
        actor
      );
      setNotice(
        `Request "${reviewTarget.request.title}" marked ${reviewTarget.decision}.`
      );
      setReviewTarget(null);
      setReviewNote('');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to submit review decision.'));
    } finally {
      setReviewing(false);
    }
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Read-Only Published Website Summary */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#4a554a]">
            Published Products
          </div>
          <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
            {products.filter((p) => (p.status || 'published') === 'published').length}
          </div>
          <div className="text-[10px] text-[#717a6d]">Live on storefront</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#4a554a]">
            Active Offers
          </div>
          <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
            {offers.filter((o) => o.active && o.status === 'published').length}
          </div>
          <div className="text-[10px] text-[#717a6d]">{offers.length} total offers</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#4a554a]">
            Categories &amp; Brands
          </div>
          <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
            {categories.length} / {brands.length}
          </div>
          <div className="text-[10px] text-[#717a6d]">{collections.length} collections</div>
        </div>
        <div className="bg-white rounded-xl border border-[#a5d6a7] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#1b5e20]">
            Pending Approval
          </div>
          <div className="text-xl font-extrabold text-[#1b5e20] tabular-nums">
            {counts.pending}
          </div>
          <div className="text-[10px] text-[#388e3c]">Awaiting Owner</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#4a554a]">
            Approved Requests
          </div>
          <div className="text-xl font-extrabold text-[#171c18] tabular-nums">
            {counts.approved}
          </div>
          <div className="text-[10px] text-[#717a6d]">{counts.rejected} rejected</div>
        </div>
        <div className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-1">
          <div className="text-[10px] font-extrabold uppercase text-[#4a554a]">
            Storefront State
          </div>
          <div className="text-sm font-extrabold text-[#1b5e20] pt-1 flex items-center gap-1">
            <Globe className="w-3.5 h-3.5" />
            <span>{websiteSettings.sitePublished ? 'Published Live' : 'Maintenance'}</span>
          </div>
          <div className="text-[10px] text-[#717a6d]">CMS governed by Owner</div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${counts.total})`],
              ['pending_owner_approval', `Pending (${counts.pending})`],
              ['approved', `Approved (${counts.approved})`],
              ['rejected', `Rejected (${counts.rejected})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                statusFilter === key
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search requests..."
              className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-52"
            />
          </div>

          {role === 'director' && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setCreateOpen(true);
              }}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Request Content / Promo Change</span>
            </button>
          )}

          {role === 'owner' && (
            <Link
              href="/admin"
              className="h-9 px-3.5 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#a5d6a7]/40 text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Website CMS</span>
            </Link>
          )}
        </div>
      </div>

      {/* Coordination Requests List */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {filteredRequests.length === 0 ? (
          <div className="py-16 text-center px-4 space-y-2">
            <FileCheck2 className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">
              No website coordination requests match this filter
            </p>
            <p className="text-xs text-[#4a554a] max-w-md mx-auto">
              {role === 'director'
                ? 'Submit new product proposals, flash promotion ideas, or homepage updates for Owner review without directly altering protected Website CMS settings.'
                : 'Requests submitted by Directors for catalog changes, promotions, or homepage updates appear here for your approval.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e6ebe6]">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-[#f5f7f5]/50 transition-colors"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-extrabold uppercase text-[#1b5e20]">
                      {REQUEST_TYPE_LABELS[req.requestType]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                        req.status === 'approved'
                          ? 'bg-[#1b5e20] text-white'
                          : req.status === 'rejected'
                          ? 'bg-[#ffdad6]/70 text-[#93000a]'
                          : 'bg-[#e8f5e9] text-[#1b5e20]'
                      }`}
                    >
                      {req.status.replace(/_/g, ' ')}
                    </span>
                    {req.targetEntityId && (
                      <span className="text-[10px] font-mono text-[#717a6d]">
                        Target: {req.targetEntityId}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-[#171c18]">{req.title}</h3>
                    <p className="text-xs font-medium text-[#4a554a] mt-0.5">{req.summary}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] whitespace-pre-wrap">
                    {req.proposedChanges}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#717a6d]">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        Requested by <strong className="text-[#171c18]">{req.requestedByName}</strong> ({req.requestedByEmail})
                      </span>
                    </span>
                    <span>
                      {req.createdAt ? new Date(req.createdAt).toLocaleString() : 'Just now'}
                    </span>
                  </div>

                  {req.ownerReviewNote && (
                    <div className="p-2.5 rounded-lg bg-[#e8f5e9]/70 border border-[#a5d6a7] text-xs text-[#1b5e20]">
                      <strong>Owner Review Note:</strong> {req.ownerReviewNote}
                      {req.reviewedByEmail ? ` (${req.reviewedByEmail})` : ''}
                    </div>
                  )}
                </div>

                {role === 'owner' && req.status === 'pending_owner_approval' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewNote('');
                        setReviewTarget({ request: req, decision: 'approved' });
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewNote('');
                        setReviewTarget({ request: req, decision: 'rejected' });
                      }}
                      className="px-3.5 py-2 rounded-lg border border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Director Create Request Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setCreateOpen(false)} />
          <form
            onSubmit={handleSubmitRequest}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Submit Website Content Request
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  Routed to HI OPPA Owner for review &amp; Website CMS publication.
                </p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Request Category *</label>
                  <select
                    value={reqType}
                    onChange={(e) =>
                      setReqType(e.target.value as ContentChangeRequest['requestType'])
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-semibold"
                  >
                    <option value="promotion_request">Promotion / Deal Request</option>
                    <option value="product_update">Product Update Request</option>
                    <option value="new_product">New Product Request</option>
                    <option value="website_content">Homepage / Banner Request</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Related SKU / Slug (optional)</label>
                  <input
                    value={targetEntityId}
                    onChange={(e) => setTargetEntityId(e.target.value)}
                    placeholder="e.g. anua-toner-250ml"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Request Title *</label>
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Weekend Flash Deal on COSRX & Anua Bundles"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Executive Summary *</label>
                <input
                  required
                  minLength={5}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Short rationale for customer demand / stock alignment"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Proposed Changes Specification *</label>
                <textarea
                  required
                  minLength={5}
                  rows={4}
                  value={proposedChanges}
                  onChange={(e) => setProposedChanges(e.target.value)}
                  placeholder="Exact discount percentage, date window, product SKUs, or homepage section copy requested..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Submit for Owner Approval'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner Review Confirmation Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setReviewTarget(null)} />
          <form
            onSubmit={handleConfirmReview}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                Confirm {reviewTarget.decision === 'approved' ? 'Approval' : 'Rejection'}
              </h3>
              <button type="button" onClick={() => setReviewTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#4a554a]">
              You are about to mark <strong>{reviewTarget.request.title}</strong> as{' '}
              <strong className="uppercase">{reviewTarget.decision}</strong>. The requesting Director will receive an alert.
            </p>

            <div className="text-xs">
              <label className="font-bold block mb-1">Owner Review Note (optional)</label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Notes on pricing alignment, CMS publication timing, or rejection reason..."
                className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reviewing}
                className={`px-5 py-2 rounded-lg text-white text-xs font-bold uppercase ${
                  reviewTarget.decision === 'approved'
                    ? 'bg-[#1b5e20] hover:bg-[#388e3c]'
                    : 'bg-[#ba1a1a] hover:bg-[#93000a]'
                }`}
              >
                {reviewing
                  ? 'Saving...'
                  : reviewTarget.decision === 'approved'
                  ? 'Confirm Approval'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
