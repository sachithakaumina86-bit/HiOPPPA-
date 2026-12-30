'use client';

import React, { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { Snowflake } from 'lucide-react';
import { useCms } from './CmsContext';

interface FlakeSpec {
  id: number;
  leftPercent: number;
  sizeClass: string;
  duration: number;
  delay: number;
  drift: number;
  opacityClass: string;
}

const SIZE_CLASSES = ['w-2 h-2', 'w-2.5 h-2.5', 'w-3 h-3', 'w-3.5 h-3.5', 'w-4 h-4'] as const;
const OPACITY_CLASSES = [
  'text-white/75',
  'text-[#e8f5e9]/80',
  'text-white/70',
  'text-[#c8e6c9]/75',
  'text-white/80',
] as const;

const SNOWFLAKES_POOL: FlakeSpec[] = Array.from({ length: 80 }, (_, idx) => ({
  id: idx + 1,
  leftPercent: ((idx * 29 + 3) % 95) + 2,
  sizeClass: SIZE_CLASSES[idx % SIZE_CLASSES.length],
  duration: 9.5 + ((idx * 7) % 8),
  delay: Number((((idx * 13) % 85) / 10).toFixed(1)),
  drift: idx % 2 === 0 ? 10 + ((idx * 3) % 14) : -(10 + ((idx * 3) % 14)),
  opacityClass: OPACITY_CLASSES[idx % OPACITY_CLASSES.length],
}));

const EXCLUDED_PREFIXES = [
  '/account',
  '/admin',
  '/web',
  '/owner',
  '/director',
  '/Management',
  '/management',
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
  const { websiteSettings } = useCms();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );

  const isExcluded = EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  const snowEnabled = websiteSettings.holidaySnowEnabled !== false;

  if (isExcluded || !mounted || !snowEnabled || prefersReducedMotion) {
    return null;
  }

  const intensity = Math.min(100, Math.max(10, websiteSettings.holidaySnowIntensity ?? 45));
  const speed = Math.min(2.5, Math.max(0.5, websiteSettings.holidaySnowSpeed ?? 1));
  const activeCount = Math.round(8 + (intensity / 100) * (SNOWFLAKES_POOL.length - 8));
  const activeFlakes = SNOWFLAKES_POOL.slice(0, activeCount);

  return (
    <div
      key={`snow-${activeCount}-${speed.toFixed(1)}`}
      aria-hidden="true"
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden select-none"
    >
      {activeFlakes.map((flake) => {
        const verticalDuration = Math.max(3.2, flake.duration / speed);
        const swayDuration = Math.max(2.2, (flake.duration * 0.65) / speed);
        const startDelay = flake.delay / Math.max(0.8, speed);

        return (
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
                duration: verticalDuration,
                delay: startDelay,
                repeat: Infinity,
                ease: 'linear',
              },
              x: {
                duration: swayDuration,
                delay: startDelay,
                repeat: Infinity,
                ease: 'easeInOut',
              },
              rotate: {
                duration: verticalDuration,
                delay: startDelay,
                repeat: Infinity,
                ease: 'linear',
              },
            }}
            style={{ left: `${flake.leftPercent}%` }}
            className={`absolute top-0 will-change-transform drop-shadow-[0_1px_2px_rgba(27,94,32,0.35)] ${flake.opacityClass}`}
          >
            <Snowflake className={flake.sizeClass} />
          </motion.div>
        );
      })}
    </div>
  );
}
