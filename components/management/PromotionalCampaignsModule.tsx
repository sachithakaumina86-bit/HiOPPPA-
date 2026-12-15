'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  computeCountdownParts,
  formatUtcForDateTimeLocalInput,
  getCampaignDerivedState,
  parseDateTimeLocalAsUtcIso,
  PromotionalCampaignDerivedState,
  selectActiveCountdownCampaign,
} from '@/lib/promotional-campaigns';
import { toSafeUserMessage } from '@/lib/security';
import { PromotionalCampaign, PromotionalCampaignStatus } from '@/lib/types';

interface CampaignFormState {
  id?: string;
  title: string;
  description: string;
  status: PromotionalCampaignStatus;
  countdownEnabled: boolean;
  startLocalUtc: string;
  endLocalUtc: string;
  priority: number;
  ctaLabel: string;
  ctaHref: string;
}

function buildDefaultForm(): CampaignFormState {
  const now = Date.now();
  const startIso = new Date(now).toISOString();
  const endIso = new Date(now + 48 * 3600 * 1000).toISOString();
  return {
    title: '',
    description: '',
    status: 'active',
    countdownEnabled: true,
    startLocalUtc: formatUtcForDateTimeLocalInput(startIso),
    endLocalUtc: formatUtcForDateTimeLocalInput(endIso),
    priority: 10,
    ctaLabel: 'Shop Offers',
    ctaHref: '/shop?collection=offers',
  };
}

function badgeClassForState(state: PromotionalCampaignDerivedState): string {
  switch (state) {
    case 'Active & Live':
      return 'bg-[#e8f5e9] text-[#1b5e20] border-[#81c784]';
    case 'Scheduled':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Paused':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Expired':
    case 'Deactivated':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Countdown Off':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-[#f5f7f5] text-[#4a554a] border-[#e2e8e2]';
  }
}

function formatUtcDisplay(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return `${new Date(ms).toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}

export function PromotionalCampaignsModule() {
  const { user, role } = useAdminAuth();
  const [campaigns, setCampaigns] = useState<PromotionalCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CampaignFormState>(buildDefaultForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PromotionalCampaign | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const initial = setTimeout(() => setNowMs(Date.now()), 0);
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, []);

  const fetchCampaigns = useCallback(async () => {
    if (!user || role !== 'owner') return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/owner/promotional-campaigns', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        ok?: boolean;
        campaigns?: PromotionalCampaign[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to load promotional campaigns.');
      }
      setCampaigns(json.campaigns || []);
    } catch (err) {
      setNotice({
        text: toSafeUserMessage(err, 'Unable to load promotional campaigns.'),
        type: 'err',
      });
    } finally {
      setLoading(false);
    }
  }, [role, user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCampaigns();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchCampaigns]);

  const activeLiveCampaign = useMemo(
    () => (nowMs === null ? null : selectActiveCountdownCampaign(campaigns, nowMs)),
    [campaigns, nowMs]
  );

  const activeLiveCountdown = useMemo(
    () =>
      activeLiveCampaign && nowMs !== null
        ? computeCountdownParts(activeLiveCampaign.endAt, nowMs)
        : null,
    [activeLiveCampaign, nowMs]
  );

  const openCreateModal = () => {
    setForm(buildDefaultForm());
    setModalOpen(true);
  };

  const openEditModal = (c: PromotionalCampaign) => {
    setForm({
      id: c.id,
      title: c.title,
      description: c.description || '',
      status: c.status,
      countdownEnabled: c.countdownEnabled,
      startLocalUtc: formatUtcForDateTimeLocalInput(c.startAt),
      endLocalUtc: formatUtcForDateTimeLocalInput(c.endAt),
      priority: c.priority ?? 100,
      ctaLabel: c.ctaLabel || '',
      ctaHref: c.ctaHref || '/shop?collection=offers',
    });
    setModalOpen(true);
  };

  const applyDurationPresetHours = (hoursFromStart: number) => {
    const startIso = parseDateTimeLocalAsUtcIso(form.startLocalUtc) || new Date().toISOString();
    const startMs = Date.parse(startIso);
    const endIso = new Date(startMs + hoursFromStart * 3600 * 1000).toISOString();
    setForm((prev) => ({
      ...prev,
      startLocalUtc: formatUtcForDateTimeLocalInput(startIso),
      endLocalUtc: formatUtcForDateTimeLocalInput(endIso),
    }));
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;

    const startAt = parseDateTimeLocalAsUtcIso(form.startLocalUtc);
    const endAt = parseDateTimeLocalAsUtcIso(form.endLocalUtc);
    if (!startAt || !endAt) {
      setNotice({ text: 'Please provide valid UTC start and end timestamps.', type: 'err' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const token = await user.getIdToken();
      const method = form.id ? 'PATCH' : 'POST';
      const res = await fetch('/api/owner/promotional-campaigns', {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(form.id ? { id: form.id } : {}),
          title: form.title,
          description: form.description,
          status: form.status,
          countdownEnabled: form.countdownEnabled,
          startAt,
          endAt,
          priority: Number(form.priority) || 100,
          ctaLabel: form.ctaLabel,
          ctaHref: form.ctaHref,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        campaign?: PromotionalCampaign;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Could not save campaign.');
      }

      setModalOpen(false);
      setNotice({
        text: form.id
          ? `Updated promotional campaign "${json.campaign?.title || form.title}".`
          : `Created promotional campaign "${json.campaign?.title || form.title}".`,
        type: 'ok',
      });
      await fetchCampaigns();
    } catch (err) {
      setNotice({
        text: toSafeUserMessage(err, 'Failed to save promotional campaign.'),
        type: 'err',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPatch = async (
    c: PromotionalCampaign,
    patch: { status?: PromotionalCampaignStatus; countdownEnabled?: boolean }
  ) => {
    if (!user || busyId) return;
    setBusyId(c.id);
    setNotice(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/owner/promotional-campaigns', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: c.id, ...patch }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Could not update campaign state.');
      }
      setNotice({ text: `Updated "${c.title}".`, type: 'ok' });
      await fetchCampaigns();
    } catch (err) {
      setNotice({ text: toSafeUserMessage(err, 'Update failed.'), type: 'err' });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!user || !deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    setNotice(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/owner/promotional-campaigns', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: deleteTarget.id }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Delete failed.');
      }
      setNotice({ text: `Deleted "${deleteTarget.title}".`, type: 'ok' });
      setDeleteTarget(null);
      await fetchCampaigns();
    } catch (err) {
      setNotice({ text: toSafeUserMessage(err, 'Delete failed.'), type: 'err' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Owner-Only Governance Banner */}
      <div className="bg-white rounded-2xl border border-[#e2e8e2] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1b5e20] bg-[#e8f5e9] px-2.5 py-0.5 rounded-md">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Owner-Restricted Marketing Control</span>
          </div>
          <h2 className="text-lg font-extrabold text-[#171c18]">
            Storefront Promotional Countdown Campaigns (UTC)
          </h2>
          <p className="text-xs text-[#4a554a] max-w-2xl">
            Schedule time-limited storefront flash offers. All dates operate in strict UTC so the
            public timer stays synchronized on every reload. When no campaign is Active &amp; Live, the
            countdown banner collapses cleanly from the storefront.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchCampaigns()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] text-xs font-bold text-[#171c18] hover:border-[#1b5e20]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Campaign</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-[#e8f5e9] border-[#81c784] text-[#1b5e20]'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Storefront Countdown Preview Card */}
      <div className="bg-[#1b5e20] text-white rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        {activeLiveCampaign && activeLiveCountdown && !activeLiveCountdown.expired ? (
          <>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#94f990]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Currently Displayed on Storefront (Priority #{activeLiveCampaign.priority})</span>
              </div>
              <h3 className="text-xl font-extrabold">{activeLiveCampaign.title}</h3>
              {activeLiveCampaign.description && (
                <p className="text-xs text-white/80 max-w-2xl">{activeLiveCampaign.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2 bg-[#388e3c]/80 px-4 py-2.5 rounded-xl border border-white/20 text-xs font-bold tabular-nums shrink-0">
              <span className="text-[#94f990] uppercase mr-1">Live UTC:</span>
              {activeLiveCountdown.days > 0 && (
                <>
                  <span className="bg-[#1b5e20] px-2 py-1 rounded font-mono text-sm">
                    {activeLiveCountdown.days}d
                  </span>
                  :
                </>
              )}
              <span className="bg-[#1b5e20] px-2 py-1 rounded font-mono text-sm">
                {String(activeLiveCountdown.hours).padStart(2, '0')}h
              </span>
              :
              <span className="bg-[#1b5e20] px-2 py-1 rounded font-mono text-sm">
                {String(activeLiveCountdown.minutes).padStart(2, '0')}m
              </span>
              :
              <span className="bg-[#1b5e20] px-2 py-1 rounded font-mono text-sm">
                {String(activeLiveCountdown.seconds).padStart(2, '0')}s
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5 text-[#94f990]" />
            </div>
            <div>
              <div className="text-sm font-extrabold">No Promotional Countdown Currently Live</div>
              <p className="text-xs text-white/80">
                The promotional banner is currently hidden cleanly on the homepage with zero empty
                spacing. Create or activate a campaign within its UTC window to display it live.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Campaigns List */}
      <div className="bg-white rounded-2xl border border-[#e2e8e2] shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#4a554a]">
            Loading promotional campaigns...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <CalendarClock className="w-8 h-8 text-[#388e3c] mx-auto" />
            <div className="text-sm font-bold text-[#171c18]">No promotional campaigns yet</div>
            <p className="text-xs text-[#4a554a] max-w-md mx-auto">
              Create your first UTC-scheduled flash sale or seasonal campaign banner to showcase on
              the HI OPPA homepage.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Campaign</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8e2]">
            {campaigns.map((c) => {
              const derived =
                nowMs !== null ? getCampaignDerivedState(c, nowMs) : ('Draft' as const);
              const isBusy = busyId === c.id;
              return (
                <div
                  key={c.id}
                  className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded border ${badgeClassForState(
                          derived
                        )}`}
                      >
                        {derived}
                      </span>
                      <span className="text-[11px] font-bold text-[#4a554a] bg-[#f5f7f5] px-2 py-0.5 rounded border border-[#e2e8e2]">
                        Priority #{c.priority}
                      </span>
                      <span className="text-[11px] font-semibold text-[#4a554a]">
                        Countdown: {c.countdownEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <h4 className="text-base font-extrabold text-[#171c18] truncate">{c.title}</h4>
                    {c.description && (
                      <p className="text-xs text-[#4a554a] line-clamp-2">{c.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#4a554a] pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#388e3c]" />
                        <strong>Start:</strong> {formatUtcDisplay(c.startAt)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#1b5e20]" />
                        <strong>End:</strong> {formatUtcDisplay(c.endAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.status !== 'active' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickPatch(c, { status: 'active' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Activate</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickPatch(c, { status: 'paused' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 text-xs font-bold disabled:opacity-50"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    )}

                    {c.status !== 'deactivated' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickPatch(c, { status: 'deactivated' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e2e8e2] text-[#4a554a] hover:text-red-700 hover:border-red-200 text-xs font-bold disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Deactivate</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleQuickPatch(c, { countdownEnabled: !c.countdownEnabled })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20] text-xs font-bold disabled:opacity-50"
                    >
                      <Timer className="w-3.5 h-3.5 text-[#388e3c]" />
                      <span>{c.countdownEnabled ? 'Disable Timer' : 'Enable Timer'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20] text-xs font-bold disabled:opacity-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 text-xs font-bold disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Campaign Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-[#e2e8e2] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-5 border-b border-[#e2e8e2] flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {form.id ? 'Edit Promotional Campaign' : 'Create Promotional Campaign'}
                </h3>
                <p className="text-[11px] text-[#4a554a]">
                  All start and end schedules are evaluated strictly in UTC.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#e2e8e2] text-[#4a554a] hover:text-[#171c18]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveCampaign(e)} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-bold text-[#171c18] block mb-1">Campaign Title *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Seoul K-Beauty Weekend Flash Allocation"
                  className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <div>
                <label className="font-bold text-[#171c18] block mb-1">
                  Promotional Banner Description
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional concise message displayed in the Special Offers header..."
                  className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Start Date &amp; Time (UTC) *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.startLocalUtc}
                    onChange={(e) => setForm({ ...form, startLocalUtc: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    End Date &amp; Time (UTC) *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.endLocalUtc}
                    onChange={(e) => setForm({ ...form, endLocalUtc: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[#4a554a]">Duration Presets:</span>
                {[
                  { label: '+12 Hours', hours: 12 },
                  { label: '+24 Hours', hours: 24 },
                  { label: '+48 Hours', hours: 48 },
                  { label: '+7 Days', hours: 168 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyDurationPresetHours(preset.hours)}
                    className="px-2.5 py-1 rounded border border-[#e2e8e2] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[11px] font-bold text-[#1b5e20]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as PromotionalCampaignStatus })
                    }
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="draft">Draft</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Priority Rank (1 = Highest)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 100 })}
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.countdownEnabled}
                      onChange={(e) =>
                        setForm({ ...form, countdownEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#1b5e20]"
                    />
                    <span className="font-bold text-[#171c18]">Enable Countdown Timer</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Optional CTA Button Label
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.ctaLabel}
                    onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                    placeholder="e.g., Shop Offers"
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171c18] block mb-1">
                    Optional CTA Link
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.ctaHref}
                    onChange={(e) => setForm({ ...form, ctaHref: e.target.value })}
                    placeholder="/shop?collection=offers"
                    className="w-full bg-[#f5f7f5] border border-[#e2e8e2] rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#e2e8e2] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#e2e8e2] bg-white font-bold text-[#4a554a]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-[#e2e8e2] shadow-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">
              Delete Promotional Campaign?
            </h3>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              This will permanently delete <strong>{deleteTarget.title}</strong> and immediately
              remove it from storefront evaluation. This action is recorded in Owner audit logs.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e2e8e2] text-xs font-bold text-[#171c18]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {busyId === deleteTarget.id ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
