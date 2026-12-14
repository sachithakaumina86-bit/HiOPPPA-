import { isSafeHref, sanitizeSingleLine, toSafeHref } from './security';
import { PromotionalCampaign, PromotionalCampaignStatus } from './types';

export type PromotionalCampaignDerivedState =
  | 'Active & Live'
  | 'Scheduled'
  | 'Paused'
  | 'Draft'
  | 'Expired'
  | 'Deactivated'
  | 'Countdown Off';

export interface CountdownParts {
  expired: boolean;
  totalSeconds: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export interface PromotionalCampaignValidationResult {
  valid: boolean;
  error?: string;
  normalized?: {
    title: string;
    description: string;
    status: PromotionalCampaignStatus;
    countdownEnabled: boolean;
    startAt: string;
    endAt: string;
    ctaLabel: string;
    ctaHref: string;
    priority: number;
  };
}

const VALID_STATUSES = new Set<PromotionalCampaignStatus>([
  'draft',
  'active',
  'paused',
  'deactivated',
]);

export function parseUtcMs(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

export function isCampaignWithinUtcWindow(
  campaign: Pick<PromotionalCampaign, 'startAt' | 'endAt'>,
  nowMs = Date.now()
): boolean {
  const startMs = parseUtcMs(campaign.startAt);
  const endMs = parseUtcMs(campaign.endAt);
  if (startMs === null || endMs === null) return false;
  if (endMs <= startMs) return false;
  return nowMs >= startMs && nowMs < endMs;
}

export function isCampaignLiveAt(
  campaign: PromotionalCampaign | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!campaign) return false;
  if (campaign.status !== 'active') return false;
  if (campaign.countdownEnabled !== true) return false;
  return isCampaignWithinUtcWindow(campaign, nowMs);
}

export function getCampaignDerivedState(
  campaign: PromotionalCampaign,
  nowMs = Date.now()
): PromotionalCampaignDerivedState {
  if (campaign.status === 'deactivated') return 'Deactivated';
  if (campaign.status === 'paused') return 'Paused';
  if (campaign.status === 'draft') return 'Draft';

  const startMs = parseUtcMs(campaign.startAt);
  const endMs = parseUtcMs(campaign.endAt);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return 'Draft';
  }
  if (nowMs >= endMs) return 'Expired';
  if (nowMs < startMs) return 'Scheduled';
  if (!campaign.countdownEnabled) return 'Countdown Off';
  return 'Active & Live';
}

export function selectActiveCountdownCampaign(
  campaigns: readonly PromotionalCampaign[],
  nowMs = Date.now()
): PromotionalCampaign | null {
  const live = campaigns.filter((c) => isCampaignLiveAt(c, nowMs));
  if (live.length === 0) return null;

  live.sort((a, b) => {
    const prioDiff = (a.priority ?? 100) - (b.priority ?? 100);
    if (prioDiff !== 0) return prioDiff;
    const aUpdated = parseUtcMs(a.updatedAt) ?? 0;
    const bUpdated = parseUtcMs(b.updatedAt) ?? 0;
    if (bUpdated !== aUpdated) return bUpdated - aUpdated;
    return a.id.localeCompare(b.id);
  });

  return live[0] || null;
}

export function computeCountdownParts(
  endAtIso: string | null | undefined,
  nowMs = Date.now()
): CountdownParts {
  const endMs = parseUtcMs(endAtIso);
  if (endMs === null) {
    return {
      expired: true,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    };
  }

  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return {
      expired: true,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    expired: false,
    totalSeconds,
    days,
    hours,
    minutes,
    seconds,
  };
}

export function formatUtcForDateTimeLocalInput(iso: string | null | undefined): string {
  const ms = parseUtcMs(iso);
  if (ms === null) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}`;
}

export function parseDateTimeLocalAsUtcIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed) ? trimmed : `${trimmed}:00.000Z`;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function validatePromotionalCampaignInput(
  raw: unknown
): PromotionalCampaignValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Campaign payload must be an object.' };
  }

  const body = raw as Record<string, unknown>;
  const title = sanitizeSingleLine(typeof body.title === 'string' ? body.title : '', 140);
  if (title.length < 3) {
    return { valid: false, error: 'Campaign title must be at least 3 characters.' };
  }

  const description = sanitizeSingleLine(
    typeof body.description === 'string' ? body.description : '',
    300
  );

  const rawStatus = typeof body.status === 'string' ? body.status.trim() : 'draft';
  if (!VALID_STATUSES.has(rawStatus as PromotionalCampaignStatus)) {
    return { valid: false, error: 'Invalid campaign status.' };
  }
  const status = rawStatus as PromotionalCampaignStatus;

  const countdownEnabled =
    typeof body.countdownEnabled === 'boolean' ? body.countdownEnabled : true;

  const startMs = parseUtcMs(typeof body.startAt === 'string' ? body.startAt : '');
  const endMs = parseUtcMs(typeof body.endAt === 'string' ? body.endAt : '');

  if (startMs === null) {
    return { valid: false, error: 'Start date and time (UTC) is required.' };
  }
  if (endMs === null) {
    return { valid: false, error: 'End date and time (UTC) is required.' };
  }
  if (endMs <= startMs) {
    return { valid: false, error: 'Campaign end time must be strictly after start time.' };
  }

  const ctaLabel = sanitizeSingleLine(
    typeof body.ctaLabel === 'string' ? body.ctaLabel : '',
    40
  );
  const rawCtaHref = typeof body.ctaHref === 'string' ? body.ctaHref.trim() : '';
  if (rawCtaHref && !isSafeHref(rawCtaHref)) {
    return {
      valid: false,
      error: 'CTA link must be a valid relative path (starting with /) or http(s) URL.',
    };
  }
  const safeHref = rawCtaHref
    ? toSafeHref(rawCtaHref, '/shop?collection=offers').slice(0, 200)
    : '/shop?collection=offers';

  const rawPriority = Number(body.priority);
  const priority = Number.isFinite(rawPriority)
    ? Math.min(999, Math.max(1, Math.round(rawPriority)))
    : 100;

  return {
    valid: true,
    normalized: {
      title,
      description,
      status,
      countdownEnabled,
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      ctaLabel,
      ctaHref: safeHref,
      priority,
    },
  };
}
