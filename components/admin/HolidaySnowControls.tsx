'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ExternalLink,
  Gauge,
  Save,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { saveWebsiteSettings } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';

interface HolidaySnowControlsProps {
  compact?: boolean;
  showPreview?: boolean;
  onNotify?: (msg: string) => void;
}

const PREVIEW_FLAKES = Array.from({ length: 28 }, (_, idx) => ({
  id: idx + 1,
  leftPercent: ((idx * 37 + 9) % 94) + 3,
  duration: 4.5 + (idx % 5) * 0.9,
  delay: (idx % 6) * 0.4,
  drift: idx % 2 === 0 ? 12 + (idx % 4) * 3 : -(12 + (idx % 4) * 3),
  sizeClass: idx % 3 === 0 ? 'w-3.5 h-3.5' : idx % 2 === 0 ? 'w-3 h-3' : 'w-2.5 h-2.5',
}));

const PRESETS = [
  { label: 'Light Breeze', intensity: 20, speed: 0.7 },
  { label: 'Classic Holiday', intensity: 45, speed: 1.0 },
  { label: 'Winter Wonderland', intensity: 75, speed: 1.3 },
  { label: 'Heavy Flurry', intensity: 100, speed: 2.0 },
] as const;

export function HolidaySnowControls({
  compact = false,
  showPreview = false,
  onNotify,
}: HolidaySnowControlsProps) {
  const { user } = useAdminAuth();
  const { websiteSettings } = useCms();

  const [draftIntensity, setDraftIntensity] = useState<number | null>(null);
  const [draftSpeed, setDraftSpeed] = useState<number | null>(null);
  const [toggling, setToggling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const isEnabled = websiteSettings.holidaySnowEnabled !== false;
  const savedIntensity = Math.min(100, Math.max(10, websiteSettings.holidaySnowIntensity ?? 45));
  const savedSpeed = Math.min(2.5, Math.max(0.5, websiteSettings.holidaySnowSpeed ?? 1));

  const intensity = draftIntensity ?? savedIntensity;
  const speed = draftSpeed ?? savedSpeed;
  const hasUnsavedAdjustments = draftIntensity !== null || draftSpeed !== null;

  const activeFlakeCount = Math.round(8 + (intensity / 100) * 72);
  const previewCount = Math.max(4, Math.round((intensity / 100) * PREVIEW_FLAKES.length));

  const intensityLabel = useMemo(() => {
    if (intensity <= 25) return 'Light';
    if (intensity <= 55) return 'Balanced';
    if (intensity <= 80) return 'Heavy';
    return 'Blizzard';
  }, [intensity]);

  const speedLabel = useMemo(() => {
    if (speed <= 0.75) return 'Gentle Slow';
    if (speed <= 1.25) return 'Classic Float';
    if (speed <= 1.8) return 'Brisk Fall';
    return 'Fast Flurry';
  }, [speed]);

  const emitNotice = (msg: string) => {
    setNotice(msg);
    onNotify?.(msg);
  };

  const handleToggleSnow = async () => {
    if (!actor || toggling) return;
    setToggling(true);
    setNotice(null);
    setError(null);
    const nextEnabled = !isEnabled;
    try {
      await saveWebsiteSettings(
        {
          ...websiteSettings,
          id: 'main',
          holidaySnowEnabled: nextEnabled,
          holidaySnowIntensity: intensity,
          holidaySnowSpeed: speed,
        },
        actor
      );
      setDraftIntensity(null);
      setDraftSpeed(null);
      emitNotice(
        nextEnabled
          ? 'Holiday Snow activated on the HI OPPA storefront.'
          : 'Holiday Snow turned off across the HI OPPA storefront.'
      );
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update Holiday Snow setting.'));
    } finally {
      setToggling(false);
    }
  };

  const handleApplyAdjustments = async (
    nextIntensity = intensity,
    nextSpeed = speed,
    presetName?: string
  ) => {
    if (!actor || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    const clampedIntensity = Math.min(100, Math.max(10, Math.round(nextIntensity)));
    const clampedSpeed = Math.min(2.5, Math.max(0.5, Math.round(nextSpeed * 10) / 10));
    try {
      await saveWebsiteSettings(
        {
          ...websiteSettings,
          id: 'main',
          holidaySnowEnabled: true,
          holidaySnowIntensity: clampedIntensity,
          holidaySnowSpeed: clampedSpeed,
        },
        actor
      );
      setDraftIntensity(null);
      setDraftSpeed(null);
      emitNotice(
        presetName
          ? `Applied "${presetName}" snowfall preset (${clampedIntensity}% amount, ${clampedSpeed.toFixed(1)}x speed).`
          : `Saved Holiday Snow adjustments (${clampedIntensity}% amount, ${clampedSpeed.toFixed(1)}x speed).`
      );
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save snowfall adjustments.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-[#e6ebe6] p-5 md:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isEnabled ? 'bg-[#1b5e20] text-[#94f990]' : 'bg-[#f5f7f5] text-[#717a6d]'
            }`}
          >
            <Snowflake className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Holiday Snow Effect
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
                  isEnabled
                    ? 'bg-[#e8f5e9] text-[#1b5e20]'
                    : 'bg-[#f5f7f5] text-[#717a6d] border border-[#e6ebe6]'
                }`}
              >
                {isEnabled ? 'On — Live on Storefront' : 'Off'}
              </span>
            </div>
            <p className="text-xs text-[#4a554a] mt-0.5">
              Control festive snowfall visibility, snowflake amount, and falling speed across customer
              storefront pages.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {compact && (
            <Link
              href="/admin/holiday-snow"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:border-[#1b5e20] text-[#171c18] text-xs font-bold transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Full Menu</span>
            </Link>
          )}
          <button
            type="button"
            disabled={toggling || !actor}
            onClick={handleToggleSnow}
            aria-pressed={isEnabled}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all shadow-xs disabled:opacity-60 ${
              isEnabled
                ? 'bg-[#1b5e20] hover:bg-[#388e3c] text-white'
                : 'bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#1b5e20] text-[#1b5e20]'
            }`}
          >
            <Snowflake className="w-4 h-4" />
            <span>
              {toggling
                ? 'Updating...'
                : isEnabled
                ? 'Holiday Snow: On'
                : 'Holiday Snow: Off'}
            </span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#ba1a1a] flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isEnabled ? (
        <div className="space-y-5 pt-4 border-t border-[#e6ebe6]">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4a554a] mr-1">
                Presets:
              </span>
              {PRESETS.map((preset) => {
                const activePreset =
                  Math.abs(intensity - preset.intensity) <= 2 &&
                  Math.abs(speed - preset.speed) < 0.08;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setDraftIntensity(preset.intensity);
                      setDraftSpeed(preset.speed);
                      void handleApplyAdjustments(preset.intensity, preset.speed, preset.label);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors border ${
                      activePreset
                        ? 'bg-[#e8f5e9] border-[#1b5e20] text-[#1b5e20]'
                        : 'bg-[#f5f7f5] hover:bg-[#e8f5e9]/60 border-[#e6ebe6] text-[#171c18]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1b5e20] hover:underline"
            >
              <span>Inspect Live Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Adjustment Sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={compact ? 'snow-amount-overview' : 'snow-amount-page'}
                  className="text-xs font-extrabold text-[#171c18] flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-[#388e3c]" />
                  <span>Amount of Snowfall</span>
                </label>
                <span className="text-xs font-extrabold text-[#1b5e20] bg-[#e8f5e9] px-2 py-0.5 rounded tabular-nums">
                  {intensity}% &bull; {intensityLabel} ({activeFlakeCount} flakes)
                </span>
              </div>
              <input
                id={compact ? 'snow-amount-overview' : 'snow-amount-page'}
                type="range"
                min={10}
                max={100}
                step={5}
                value={intensity}
                onChange={(e) => setDraftIntensity(Number(e.target.value))}
                className="w-full accent-[#1b5e20] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#717a6d]">
                <span>Light (10%)</span>
                <span>Balanced (50%)</span>
                <span>Heavy (100%)</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={compact ? 'snow-speed-overview' : 'snow-speed-page'}
                  className="text-xs font-extrabold text-[#171c18] flex items-center gap-1.5"
                >
                  <Gauge className="w-4 h-4 text-[#388e3c]" />
                  <span>Falling Speed</span>
                </label>
                <span className="text-xs font-extrabold text-[#1b5e20] bg-[#e8f5e9] px-2 py-0.5 rounded tabular-nums">
                  {speed.toFixed(1)}x &bull; {speedLabel}
                </span>
              </div>
              <input
                id={compact ? 'snow-speed-overview' : 'snow-speed-page'}
                type="range"
                min={0.5}
                max={2.5}
                step={0.1}
                value={speed}
                onChange={(e) => setDraftSpeed(Number(e.target.value))}
                className="w-full accent-[#1b5e20] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#717a6d]">
                <span>0.5x Gentle</span>
                <span>1.0x Normal</span>
                <span>2.5x Fast Flurry</span>
              </div>
            </div>
          </div>

          {showPreview && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#171c18]">Live Snowfall Preview</span>
                <span className="text-[11px] text-[#4a554a]">
                  Showing {activeFlakeCount} flakes across storefront at {speed.toFixed(1)}x speed
                </span>
              </div>
              <div className="relative h-44 rounded-2xl bg-gradient-to-br from-[#0f3814] via-[#1b5e20] to-[#2e7d32] border border-[#1b5e20] overflow-hidden flex items-center justify-center">
                <div
                  key={`preview-${previewCount}-${speed.toFixed(1)}`}
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                >
                  {PREVIEW_FLAKES.slice(0, previewCount).map((flake) => (
                    <motion.div
                      key={flake.id}
                      initial={{ y: -24, x: 0, rotate: 0 }}
                      animate={{
                        y: 200,
                        x: [0, flake.drift, -flake.drift * 0.5, 0],
                        rotate: [0, 180, 360],
                      }}
                      transition={{
                        y: {
                          duration: flake.duration / speed,
                          delay: flake.delay * 0.25,
                          repeat: Infinity,
                          ease: 'linear',
                        },
                        x: {
                          duration: (flake.duration * 0.7) / speed,
                          delay: flake.delay * 0.25,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        },
                        rotate: {
                          duration: flake.duration / speed,
                          delay: flake.delay * 0.25,
                          repeat: Infinity,
                          ease: 'linear',
                        },
                      }}
                      style={{ left: `${flake.leftPercent}%` }}
                      className="absolute top-0 text-white/80 drop-shadow-xs"
                    >
                      <Snowflake className={flake.sizeClass} />
                    </motion.div>
                  ))}
                </div>
                <div className="relative z-10 text-center px-4">
                  <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-xs px-3 py-1 rounded-full text-[11px] font-bold text-[#94f990] border border-white/20 mb-2">
                    <Snowflake className="w-3.5 h-3.5" />
                    <span>HI OPPA Festive Season</span>
                  </div>
                  <p className="text-sm font-extrabold text-white">
                    Storefront Snowfall Active ({intensity}% intensity &bull; {speed.toFixed(1)}x
                    speed)
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#4a554a]">
              {hasUnsavedAdjustments
                ? 'Click "Apply Snowfall Settings" to push your slider changes to the website.'
                : 'Your storefront is currently synced with these snowfall settings.'}
            </span>
            <button
              type="button"
              disabled={saving || !actor}
              onClick={() => void handleApplyAdjustments()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Apply Snowfall Settings'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#4a554a] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>
            Holiday Snow is currently turned <strong>Off</strong> on your storefront. Click the{' '}
            <strong>Holiday Snow: Off</strong> button above to turn it on and reveal amount and
            speed controls.
          </span>
        </div>
      )}
    </section>
  );
}
