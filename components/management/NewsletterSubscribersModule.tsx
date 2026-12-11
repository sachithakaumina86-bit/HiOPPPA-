'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Lock,
  Mail,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { formatIsoDate } from '@/lib/analytics-utils';
import {
  deleteNewsletterSubscriber,
  exportToSafeCsv,
  ManagementActor,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { NewsletterSubscriberRecord } from '@/lib/types';

export function NewsletterSubscribersModule({
  subscribers,
}: {
  subscribers: NewsletterSubscriberRecord[];
}) {
  const { user, role } = useAdminAuth();
  const isOwner = role === 'owner';

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [deleteTarget, setDeleteTarget] = useState<NewsletterSubscriberRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actor: ManagementActor | null = useMemo(
    () =>
      user && role === 'owner'
        ? { uid: user.uid, email: user.email || 'hioppa.lk@gmail.com', role: 'owner' }
        : null,
    [role, user]
  );

  const sourceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of subscribers) {
      if (s.source) set.add(s.source);
    }
    return Array.from(set).sort();
  }, [subscribers]);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...subscribers]
      .sort((a, b) => (b.subscribedAt || '').localeCompare(a.subscribedAt || ''))
      .filter((s) => {
        if (sourceFilter !== 'all' && s.source !== sourceFilter) return false;
        if (q) {
          return (
            s.email.toLowerCase().includes(q) ||
            (s.source || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [search, sourceFilter, subscribers]);

  const homepageCount = useMemo(
    () => subscribers.filter((s) => s.source === 'homepage').length,
    [subscribers]
  );
  const footerCount = useMemo(
    () => subscribers.filter((s) => s.source === 'footer').length,
    [subscribers]
  );

  const confirmDelete = async () => {
    if (!actor || !deleteTarget || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteNewsletterSubscriber(deleteTarget, actor);
      setNotice(`Removed subscriber "${deleteTarget.email}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to remove subscriber right now.'));
    } finally {
      setDeleting(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#ba1a1a] mx-auto" />
        <h2 className="text-base font-extrabold text-[#171c18]">Owner-Only Access</h2>
        <p className="text-xs text-[#4a554a]">
          Newsletter subscriber records contain private customer email addresses and are restricted strictly to the business Owner.
        </p>
      </div>
    );
  }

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
            {error ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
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

      {/* Owner Header & KPI Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2 bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20] block">
                Owner-Only Audience Registry
              </span>
              <h2 className="text-sm font-extrabold text-[#171c18]">
                HI OPPA Newsletter Subscribers
              </h2>
              <p className="text-xs text-[#4a554a]">
                Collected from &ldquo;Stay in the Loop&rdquo; &amp; footer signup forms with duplicate protection.
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-extrabold text-[#1b5e20] tabular-nums">
              {subscribers.length}
            </div>
            <div className="text-[10px] font-bold uppercase text-[#4a554a]">Total Subscribers</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#4a554a]">
            <span>Homepage Loop Form</span>
            <Users className="w-4 h-4 text-[#388e3c]" />
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] tabular-nums">{homepageCount}</div>
          <p className="text-[11px] text-[#717a6d]">Source: homepage</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#4a554a]">
            <span>Footer Signups</span>
            <Mail className="w-4 h-4 text-[#388e3c]" />
          </div>
          <div className="text-2xl font-extrabold text-[#171c18] tabular-nums">{footerCount}</div>
          <p className="text-[11px] text-[#717a6d]">Source: footer</p>
        </div>
      </div>

      {/* Filter & Export Bar */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subscriber email or source..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                sourceFilter === 'all'
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              All ({subscribers.length})
            </button>
            {sourceOptions.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                  sourceFilter === src
                    ? 'bg-[#1b5e20] text-white'
                    : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
                }`}
              >
                {src}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            exportToSafeCsv(
              `hioppa-newsletter-subscribers-${formatIsoDate(new Date())}.csv`,
              ['Email Address', 'Source', 'Subscribed Date/Time'],
              sortedAndFiltered.map((s) => [
                s.email,
                s.source,
                s.subscribedAt ? new Date(s.subscribedAt).toISOString() : '',
              ])
            )
          }
          className="h-9 px-3.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>Export CSV ({sortedAndFiltered.length})</span>
        </button>
      </div>

      {/* Subscribers Table */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {sortedAndFiltered.length === 0 ? (
          <div className="py-14 text-center text-xs text-[#4a554a]">
            {subscribers.length === 0
              ? 'No newsletter subscribers have signed up yet.'
              : 'No subscribers match your active search or source filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Subscriber Email</th>
                  <th className="py-3 px-4 font-extrabold">Signup Source</th>
                  <th className="py-3 px-4 font-extrabold">Subscribed Date &amp; Time</th>
                  <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {sortedAndFiltered.map((sub) => (
                  <tr key={sub.id} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4 font-bold text-[#171c18]">{sub.email}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                        {sub.source || 'storefront'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#4a554a] font-mono text-[11px]">
                      {sub.subscribedAt
                        ? new Date(sub.subscribedAt).toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(sub)}
                        className="p-1.5 rounded-lg text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex items-center gap-1 text-[11px] font-bold"
                        title="Remove subscriber"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/55" onClick={() => setDeleteTarget(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#ba1a1a]/30 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#ba1a1a]">
              <Trash2 className="w-5 h-5" />
              <h3 className="text-base font-extrabold">Remove Newsletter Subscriber</h3>
            </div>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              Are you sure you want to permanently remove{' '}
              <strong className="text-[#171c18]">{deleteTarget.email}</strong> (source:{' '}
              <strong>{deleteTarget.source || 'storefront'}</strong>) from the newsletter subscriber list?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {deleting ? 'Removing...' : 'Remove Subscriber'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
