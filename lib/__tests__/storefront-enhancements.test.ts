import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeCountdownParts,
  getCampaignDerivedState,
  selectActiveCountdownCampaign,
  validatePromotionalCampaignInput,
} from '../promotional-campaigns';
import {
  buildSkincareAdviceWhatsAppUrl,
  matchesSkincareFilters,
  sanitizeSkinConcerns,
  sanitizeSkinTypes,
} from '../skincare';
import { PromotionalCampaign } from '../types';

function makeCampaign(overrides: Partial<PromotionalCampaign> = {}): PromotionalCampaign {
  return {
    id: 'camp-default',
    title: 'Seoul Radiance Flash Event',
    description: 'Limited-time Korean beauty offers curated by HI OPPA.',
    status: 'active',
    countdownEnabled: true,
    startAt: '2026-12-01T00:00:00.000Z',
    endAt: '2026-12-20T12:00:00.000Z',
    ctaLabel: 'Shop Offers',
    ctaHref: '/shop?collection=offers',
    priority: 10,
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  };
}

describe('HI OPPA Promotional Campaigns & Skincare Enhancements', () => {
  it('1. Computes UTC countdown cleanly across reloads and marks expired timers', () => {
    const endAt = '2026-12-15T12:00:00.000Z';
    const nowBefore = Date.parse('2026-12-14T10:59:59.000Z');
    const reloadOneSecLater = nowBefore + 1000;

    const first = computeCountdownParts(endAt, nowBefore);
    const afterReload = computeCountdownParts(endAt, reloadOneSecLater);

    assert.equal(first.expired, false);
    assert.equal(first.days, 1);
    assert.equal(first.hours, 1);
    assert.equal(first.minutes, 0);
    assert.equal(first.seconds, 1);

    assert.equal(afterReload.expired, false);
    assert.equal(afterReload.totalSeconds, first.totalSeconds - 1);
    assert.equal(afterReload.days, 1);
    assert.equal(afterReload.hours, 1);
    assert.equal(afterReload.minutes, 0);
    assert.equal(afterReload.seconds, 0);

    const atExpiry = computeCountdownParts(endAt, Date.parse(endAt));
    assert.equal(atExpiry.expired, true);
    assert.equal(atExpiry.totalSeconds, 0);
    assert.equal(atExpiry.days, 0);
    assert.equal(atExpiry.hours, 0);
    assert.equal(atExpiry.minutes, 0);
    assert.equal(atExpiry.seconds, 0);
  });

  it('2. Selects lowest-priority-rank live campaign and excludes paused, deactivated, scheduled, expired, and disabled campaigns', () => {
    const nowMs = Date.parse('2026-12-14T12:00:00.000Z');
    const campaigns: PromotionalCampaign[] = [
      makeCampaign({ id: 'paused-rank-1', priority: 1, status: 'paused' }),
      makeCampaign({ id: 'deactivated-rank-1', priority: 1, status: 'deactivated' }),
      makeCampaign({ id: 'draft-rank-1', priority: 1, status: 'draft' }),
      makeCampaign({
        id: 'scheduled-rank-1',
        priority: 1,
        startAt: '2026-12-15T00:00:00.000Z',
        endAt: '2026-12-20T00:00:00.000Z',
      }),
      makeCampaign({
        id: 'expired-rank-1',
        priority: 1,
        startAt: '2026-12-01T00:00:00.000Z',
        endAt: '2026-12-14T11:59:59.000Z',
      }),
      makeCampaign({ id: 'disabled-rank-1', priority: 1, countdownEnabled: false }),
      makeCampaign({ id: 'live-rank-25', priority: 25 }),
      makeCampaign({ id: 'live-rank-2', priority: 2 }),
    ];

    const selected = selectActiveCountdownCampaign(campaigns, nowMs);
    assert.ok(selected);
    assert.equal(selected.id, 'live-rank-2');
    assert.equal(
      selectActiveCountdownCampaign(
        campaigns.filter((c) => c.id !== 'live-rank-2' && c.id !== 'live-rank-25'),
        nowMs
      ),
      null
    );
  });

  it('3. Maps campaign derived lifecycle states accurately', () => {
    const nowMs = Date.parse('2026-12-14T12:00:00.000Z');
    assert.equal(getCampaignDerivedState(makeCampaign(), nowMs), 'Active & Live');
    assert.equal(
      getCampaignDerivedState(makeCampaign({ startAt: '2026-12-15T00:00:00.000Z' }), nowMs),
      'Scheduled'
    );
    assert.equal(
      getCampaignDerivedState(makeCampaign({ status: 'paused' }), nowMs),
      'Paused'
    );
    assert.equal(
      getCampaignDerivedState(makeCampaign({ status: 'draft' }), nowMs),
      'Draft'
    );
    assert.equal(
      getCampaignDerivedState(makeCampaign({ endAt: '2026-12-14T11:00:00.000Z' }), nowMs),
      'Expired'
    );
    assert.equal(
      getCampaignDerivedState(makeCampaign({ status: 'deactivated' }), nowMs),
      'Deactivated'
    );
    assert.equal(
      getCampaignDerivedState(makeCampaign({ countdownEnabled: false }), nowMs),
      'Countdown Off'
    );
  });

  it('4. Validates promotional campaign payloads and rejects invalid dates, status, or unsafe CTA hrefs', () => {
    const unsafeHref = validatePromotionalCampaignInput({
      title: 'Winter K-Beauty Drops',
      description: 'Valid copy',
      status: 'active',
      countdownEnabled: true,
      startAt: '2026-12-10T00:00:00.000Z',
      endAt: '2026-12-20T00:00:00.000Z',
      ctaLabel: 'Claim',
      ctaHref: 'javascript:alert(1)',
      priority: 1,
    });
    assert.equal(unsafeHref.valid, false);

    const invertedWindow = validatePromotionalCampaignInput({
      title: 'Winter K-Beauty Drops',
      status: 'active',
      countdownEnabled: true,
      startAt: '2026-12-20T00:00:00.000Z',
      endAt: '2026-12-10T00:00:00.000Z',
      priority: 5,
    });
    assert.equal(invertedWindow.valid, false);

    const valid = validatePromotionalCampaignInput({
      title: '  Year-End Seoul Sale  ',
      description: '  Curated offers ',
      status: 'active',
      countdownEnabled: true,
      startAt: '2026-12-10T00:00:00.000Z',
      endAt: '2026-12-20T00:00:00.000Z',
      ctaLabel: 'Shop Offers',
      ctaHref: '/shop?collection=offers',
      priority: 0,
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.normalized?.title, 'Year-End Seoul Sale');
    assert.equal(valid.normalized?.priority, 1);
    assert.equal(valid.normalized?.ctaHref, '/shop?collection=offers');
  });

  it('5. Sanitizes skinTypes and skinConcerns with canonical casing and deduplication', () => {
    assert.deepEqual(
      sanitizeSkinTypes([' oily skin ', 'Oily Skin', 'DRY SKIN', '', 'sensitive skin']),
      ['Oily Skin', 'Dry Skin', 'Sensitive Skin']
    );
    assert.deepEqual(
      sanitizeSkinConcerns([' acne & blemishes', 'ACNE & BLEMISHES', 'dullness']),
      ['Acne & Blemishes', 'Dullness']
    );
    assert.deepEqual(sanitizeSkinTypes(undefined), []);
    assert.deepEqual(sanitizeSkinConcerns([]), []);
  });

  it('6. Matches multi-select Skin Type + Skin Concern filters without forcing untagged products', () => {
    const untagged = {};
    const oilyAcne = {
      skinTypes: ['Oily Skin', 'Combination Skin'],
      skinConcerns: ['Acne & Blemishes', 'Large Pores'],
    };
    const universalHydration = {
      skinTypes: ['All Skin Types'],
      skinConcerns: ['Dryness & Dehydration', 'Dullness'],
    };

    // Empty filters keep all products visible including untagged ones
    assert.equal(matchesSkincareFilters(untagged, [], []), true);
    assert.equal(matchesSkincareFilters(oilyAcne, [], []), true);

    // Active filters exclude untagged products rather than guessing
    assert.equal(matchesSkincareFilters(untagged, ['Oily Skin'], []), false);
    assert.equal(matchesSkincareFilters(untagged, [], ['Acne & Blemishes']), false);

    // OR within group; "All Skin Types" matches any skin type filter
    assert.equal(matchesSkincareFilters(oilyAcne, ['Dry Skin', 'Oily Skin'], []), true);
    assert.equal(matchesSkincareFilters(universalHydration, ['Sensitive Skin'], []), true);

    // AND across Skin Type + Skin Concern groups
    assert.equal(
      matchesSkincareFilters(oilyAcne, ['Oily Skin'], ['Large Pores']),
      true
    );
    assert.equal(
      matchesSkincareFilters(oilyAcne, ['Oily Skin'], ['Dullness']),
      false
    );
    assert.equal(
      matchesSkincareFilters(universalHydration, ['Oily Skin'], ['Dullness']),
      true
    );
  });

  it('7. Builds WhatsApp Skincare Advice URLs cleanly and avoids fake fallback numbers when unconfigured', () => {
    const configured = buildSkincareAdviceWhatsAppUrl({
      whatsappNumber: '077 123 4567',
      skinTypes: ['Oily Skin'],
      skinConcerns: ['Acne & Blemishes', 'Large Pores'],
    });
    assert.equal(configured.configured, true);
    assert.equal(configured.digits, '94771234567');
    assert.ok(configured.url?.startsWith('https://wa.me/94771234567?text='));
    assert.ok(decodeURIComponent(configured.url || '').includes('Skin Type: Oily Skin'));
    assert.ok(
      decodeURIComponent(configured.url || '').includes(
        'Skin Concerns: Acne & Blemishes, Large Pores'
      )
    );

    const blank = buildSkincareAdviceWhatsAppUrl({ whatsappNumber: '   ' });
    assert.equal(blank.configured, false);
    assert.equal(blank.url, null);
    assert.equal(blank.digits, '');

    const tooShort = buildSkincareAdviceWhatsAppUrl({ whatsappNumber: '12345' });
    assert.equal(tooShort.configured, false);
    assert.equal(tooShort.url, null);
  });
});
