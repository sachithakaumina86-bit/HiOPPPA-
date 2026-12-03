'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { Snowflake } from 'lucide-react';

interface FlakeSpec {
  id: number;
  leftPercent: number;
  sizeClass: string;
  duration: number;
  delay: number;
  drift: number;
  opacityClass: string;
}

const SNOWFLAKES: FlakeSpec[] = [
  { id: 1, leftPercent: 3, sizeClass: 'w-3 h-3', duration: 13, delay: 0.2, drift: 18, opacityClass: 'text-white/75' },
  { id: 2, leftPercent: 8, sizeClass: 'w-2.5 h-2.5', duration: 11, delay: 2.1, drift: -14, opacityClass: 'text-[#e8f5e9]/80' },
  { id: 3, leftPercent: 14, sizeClass: 'w-3.5 h-3.5', duration: 15, delay: 1.4, drift: 22, opacityClass: 'text-white/70' },
  { id: 4, leftPercent: 20, sizeClass: 'w-2.5 h-2.5', duration: 10, delay: 4.3, drift: -16, opacityClass: 'text-[#c8e6c9]/75' },
  { id: 5, leftPercent: 25, sizeClass: 'w-3 h-3', duration: 14, delay: 0.9, drift: 15, opacityClass: 'text-white/80' },
  { id: 6, leftPercent: 31, sizeClass: 'w-4 h-4', duration: 16, delay: 3.5, drift: -20, opacityClass: 'text-white/65' },
  { id: 7, leftPercent: 37, sizeClass: 'w-2.5 h-2.5', duration: 12, delay: 5.1, drift: 12, opacityClass: 'text-[#e8f5e9]/75' },
  { id: 8, leftPercent: 43, sizeClass: 'w-3 h-3', duration: 13.5, delay: 1.8, drift: -18, opacityClass: 'text-white/75' },
  { id: 9, leftPercent: 49, sizeClass: 'w-3.5 h-3.5', duration: 15.5, delay: 2.7, drift: 20, opacityClass: 'text-[#c8e6c9]/70' },
  { id: 10, leftPercent: 54, sizeClass: 'w-2.5 h-2.5', duration: 11.5, delay: 0.5, drift: -12, opacityClass: 'text-white/80' },
  { id: 11, leftPercent: 60, sizeClass: 'w-3 h-3', duration: 14.5, delay: 4.0, drift: 16, opacityClass: 'text-white/70' },
  { id: 12, leftPercent: 66, sizeClass: 'w-4 h-4', duration: 16.5, delay: 1.1, drift: -22, opacityClass: 'text-[#e8f5e9]/75' },
  { id: 13, leftPercent: 72, sizeClass: 'w-2.5 h-2.5', duration: 10.5, delay: 3.1, drift: 14, opacityClass: 'text-white/80' },
  { id: 14, leftPercent: 78, sizeClass: 'w-3 h-3', duration: 13, delay: 5.6, drift: -16, opacityClass: 'text-[#c8e6c9]/75' },
  { id: 15, leftPercent: 83, sizeClass: 'w-3.5 h-3.5', duration: 15, delay: 2.4, drift: 19, opacityClass: 'text-white/70' },
  { id: 16, leftPercent: 89, sizeClass: 'w-2.5 h-2.5', duration: 12, delay: 0.7, drift: -14, opacityClass: 'text-white/80' },
  { id: 17, leftPercent: 94, sizeClass: 'w-3 h-3', duration: 14, delay: 3.9, drift: 15, opacityClass: 'text-[#e8f5e9]/75' },
  { id: 18, leftPercent: 11, sizeClass: 'w-2 h-2', duration: 9.5, delay: 6.2, drift: -10, opacityClass: 'text-white/70' },
  { id: 19, leftPercent: 46, sizeClass: 'w-2 h-2', duration: 10, delay: 6.8, drift: 12, opacityClass: 'text-[#e8f5e9]/70' },
  { id: 20, leftPercent: 75, sizeClass: 'w-2 h-2', duration: 11, delay: 7.4, drift: -13, opacityClass: 'text-white/75' },
  { id: 21, leftPercent: 28, sizeClass: 'w-3 h-3', duration: 14.5, delay: 8.1, drift: 17, opacityClass: 'text-white/70' },
  { id: 22, leftPercent: 63, sizeClass: 'w-3 h-3', duration: 13.5, delay: 8.6, drift: -15, opacityClass: 'text-[#c8e6c9]/70' },
];

const EXCLUDED_PREFIXES = [
  '/admin',
  '/director-dashboard',
  '/owner-dashboard',
  '/dashboard-selection',
];

const emptySubscribe = () => () => {};

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {};
  }
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  mql.addEventListener?.('change', callback);
  return () => mql.removeEventListener?.('change', callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function FestiveSeasonOverlay() {
  const pathname = usePathname() || '/';
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const [userSnowPref, setUserSnowPref] = useState<boolean | null>(null);
  const snowEnabled = userSnowPref !== null ? userSnowPref : !prefersReducedMotion;

  const isExcluded = EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (isExcluded) {
    return null;
  }

  return (
    <>
      {mounted && snowEnabled && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 pointer-events-none overflow-hidden select-none"
        >
          {SNOWFLAKES.map((flake) => (
            <motion.div
              key={flake.id}
              initial={{ y: '-8vh', x: 0, rotate: 0 }}
              animate={{
                y: '108vh',
                x: [0, flake.drift, -flake.drift * 0.6, 0],
                rotate: [0, 180, 360],
              }}
              transition={{
                y: {
                  duration: flake.duration,
                  delay: flake.delay,
                  repeat: Infinity,
                  ease: 'linear',
                },
                x: {
                  duration: flake.duration * 0.65,
                  delay: flake.delay,
                  repeat: Infinity,
                  ease: 'easeInOut',
                },
                rotate: {
                  duration: flake.duration,
                  delay: flake.delay,
                  repeat: Infinity,
                  ease: 'linear',
                },
              }}
              style={{ left: `${flake.leftPercent}%` }}
              className={`absolute top-0 will-change-transform drop-shadow-[0_1px_2px_rgba(27,94,32,0.35)] ${flake.opacityClass}`}
            >
              <Snowflake className={flake.sizeClass} />
            </motion.div>
          ))}
        </div>
      )}

      <div className="fixed bottom-4 left-4 z-40 pointer-events-auto">
        <button
          type="button"
          onClick={() => setUserSnowPref(!snowEnabled)}
          aria-label={snowEnabled ? 'Turn off festive snowfall' : 'Turn on festive snowfall'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 hover:bg-[#e8f5e9] border border-[#e2e8e2] shadow-sm text-[11px] font-bold text-[#1b5e20] backdrop-blur-xs transition-colors"
        >
          <Snowflake className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>{snowEnabled ? 'Holiday Snow: On' : 'Holiday Snow: Off'}</span>
        </button>
      </div>
    </>
  );
}
