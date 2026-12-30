'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BadgeCheck,
  Beaker,
  CheckCircle2,
  Droplets,
  Flame,
  Flower2,
  Gift,
  HandHeart,
  Headphones,
  Leaf,
  Mail,
  MessageCircle,
  Microscope,
  PackageCheck,
  Phone,
  PlaneLanding,
  ShieldCheck,
  Sparkles,
  Sprout,
  Thermometer,
  Truck,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import { HERO_DEFAULT_VIDEO_URL } from '@/lib/cms-defaults';
import { resolveHeroVideoUrl, toTelHref, toWhatsAppHref } from '@/lib/cms-service';
import {
  computeCountdownParts,
  selectActiveCountdownCampaign,
} from '@/lib/promotional-campaigns';
import { toSafeHref, toSafeUserMessage } from '@/lib/security';
import { saveNewsletterSubscription } from '@/lib/store-service';
import { HomepageSection } from '@/lib/types';
import { useCms } from './CmsContext';
import { ProductCard } from './ProductCard';
import { SocialLinks } from './SocialLinks';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

const SECTION_REVEAL_VIEWPORT = { once: true, amount: 0.1 } as const;
const SECTION_REVEAL_TRANSITION = { duration: 0.48, ease: [0.22, 1, 0.36, 1] as const };

export function HomeShowcase() {
  const {
    homepageSections,
    products,
    categories,
    brands,
    activeOffers,
    promotionalCampaigns,
    contactSettings,
    resolvedContactNumbers,
    websiteSettings,
    footerSettings,
    previewMode,
    getProductById,
    getProductBySlug,
    getCategoryBySlug,
    getBrandBySlug,
  } = useCms();
  const { showToast } = useStore();
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [failedVideoUrls, setFailedVideoUrls] = useState<Record<string, boolean>>({});
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);

  const ensureHeroVideoPlaying = (el: HTMLVideoElement | null) => {
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    el.playsInline = true;
    el.playbackRate = 0.9;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore strict browser autoplay gesture restrictions cleanly
      });
    }
  };

  useEffect(() => {
    ensureHeroVideoPlaying(heroVideoRef.current);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureHeroVideoPlaying(heroVideoRef.current);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [activeSlideIndex]);

  useEffect(() => {
    const initial = setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);

  const activeCountdownCampaign = useMemo(
    () => (nowMs === null ? null : selectActiveCountdownCampaign(promotionalCampaigns, nowMs)),
    [promotionalCampaigns, nowMs]
  );

  const countdownParts = useMemo(
    () =>
      activeCountdownCampaign && nowMs !== null
        ? computeCountdownParts(activeCountdownCampaign.endAt, nowMs)
        : null,
    [activeCountdownCampaign, nowMs]
  );

  const visibleSections = useMemo(() => {
    return [...homepageSections]
      .filter((s) => s.enabled && (s.status === 'published' || previewMode))
      .sort((a, b) => a.order - b.order);
  }, [homepageSections, previewMode]);

  const handleHeroNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || newsletterBusy) return;
    setNewsletterBusy(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.trim(), source: 'homepage' }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; email?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Please enter a valid email address.', 'error');
        return;
      }
      await saveNewsletterSubscription(data.email || newsletterEmail.trim(), 'homepage');
      setNewsletterEmail('');
      showToast('Gamsahamnida! You are subscribed to HI OPPA updates.');
    } catch (err) {
      showToast(toSafeUserMessage(err, 'Unable to save subscription right now.'), 'error');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const brandIcon = (slug: string) => {
    switch (slug) {
      case 'medicube':
        return <Beaker className="w-10 h-10" />;
      case 'nongshim':
        return <UtensilsCrossed className="w-10 h-10" />;
      case 'anua':
        return <Leaf className="w-10 h-10" />;
      case 'cosrx':
        return <Microscope className="w-10 h-10" />;
      case 'beauty-of-joseon':
        return <Flower2 className="w-10 h-10" />;
      case 'skin1004':
        return <Sprout className="w-10 h-10" />;
      case 'torriden':
        return <Droplets className="w-10 h-10" />;
      default:
        return <Sparkles className="w-10 h-10" />;
    }
  };

  const renderSection = (section: HomepageSection) => {
    switch (section.sectionKey) {
      case 'hero': {
        const slides =
          section.config.slides && section.config.slides.length > 0
            ? section.config.slides
            : [
                {
                  id: 'default',
                  tabLabel: '01. Korean Imports',
                  badge: '100% Guaranteed Korean Imports',
                  badgeSub: 'Seoul Direct',
                  headlineLine1: section.title || 'DISCOVER THE',
                  headlineHighlight: 'BEST OF KOREA',
                  copy:
                    section.description ||
                    'Your favourite Korean beauty, authentic spicy ramyun, wholesome food, and curated Seoul lifestyle essentials.',
                  ctaLabel: section.config.ctaLabel || 'SHOP KOREAN PRODUCTS',
                  ctaHref: section.config.ctaHref || '/shop',
                  secondaryLabel: section.config.secondaryCtaLabel || 'EXPLORE COLLECTIONS',
                  secondaryHref: section.config.secondaryCtaHref || '#collections',
                  mediaType: 'video' as const,
                  mediaUrl: section.config.videoUrl || HERO_DEFAULT_VIDEO_URL,
                },
              ];

        const safeIndex = activeSlideIndex < slides.length ? activeSlideIndex : 0;
        const currentSlide = slides[safeIndex];
        const heroMediaType =
          currentSlide.mediaType || (section.config.heroImageUrl && !section.config.videoUrl ? 'image' : 'video');
        const configuredVideoSrc = resolveHeroVideoUrl(
          currentSlide.mediaUrl || section.config.videoUrl
        );
        const heroVideoSrc =
          failedVideoUrls[configuredVideoSrc] && configuredVideoSrc !== HERO_DEFAULT_VIDEO_URL
            ? HERO_DEFAULT_VIDEO_URL
            : configuredVideoSrc;
        const heroVideoFailed = Boolean(failedVideoUrls[heroVideoSrc]);
        const heroImgSrc =
          (currentSlide.mediaType === 'image' ? currentSlide.mediaUrl : '') ||
          section.config.heroImageUrl ||
          '';

        return (
          <React.Fragment key={section.id}>
            {/* Compact Pillar Selector Bar */}
            <div className="border-b border-[#e2e8e2] bg-white">
              <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-2 flex items-center justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 w-full sm:w-auto sm:max-w-full lg:min-w-[540px] bg-[#f5f7f5] p-1 rounded-lg border border-[#e2e8e2] text-xs font-bold gap-1">
                  {slides.map((slide, idx) => {
                    const active = idx === safeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setActiveSlideIndex(idx)}
                        className={`py-1.5 px-3 rounded-md text-center flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                          active
                            ? 'bg-[#1b5e20] text-white shadow-xs'
                            : 'text-[#4a554a] hover:text-[#1b5e20] hover:bg-[#e8f5e9]/60'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-[#4caf50] shrink-0" />}
                        <span>{slide.tabLabel}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#388e3c]">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  {section.subtitle || 'Direct Incheon Air Freight • Authentic Korean Imports'}
                </span>
              </div>
            </div>

            {/* Hero Campaign Banner */}
            <section className="relative w-full min-h-[520px] lg:min-h-[600px] flex items-center overflow-hidden bg-[#0a2910]">
              {(heroMediaType === 'image' || heroVideoFailed) && heroImgSrc ? (
                <StoreImage
                  src={heroImgSrc}
                  alt={currentSlide.headlineHighlight || section.title}
                  priority
                  className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none"
                />
              ) : !heroVideoFailed ? (
                <video
                  key={heroVideoSrc}
                  ref={heroVideoRef}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  poster={heroImgSrc || undefined}
                  aria-hidden="true"
                  onLoadedMetadata={(e) => ensureHeroVideoPlaying(e.currentTarget)}
                  onLoadedData={(e) => ensureHeroVideoPlaying(e.currentTarget)}
                  onCanPlay={(e) => ensureHeroVideoPlaying(e.currentTarget)}
                  onError={() =>
                    setFailedVideoUrls((prev) =>
                      prev[heroVideoSrc] ? prev : { ...prev, [heroVideoSrc]: true }
                    )
                  }
                  className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none transform-gpu will-change-transform opacity-100"
                  src={heroVideoSrc}
                />
              ) : null}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-transparent z-10 pointer-events-none"
              />

              <div className="relative z-20 max-w-[1440px] mx-auto px-4 md:px-8 py-14 lg:py-20 w-full">
                <motion.div
                  key={currentSlide.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className="max-w-2xl flex flex-col justify-center"
                >
                  <div className="inline-flex flex-wrap items-center gap-2 bg-black/45 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-white/25 mb-4 w-fit shadow-xs">
                    <BadgeCheck className="w-4 h-4 text-[#94f990]" />
                    <span className="text-xs uppercase font-extrabold tracking-wider text-white">
                      {currentSlide.badge}
                    </span>
                    <span className="text-white/50">•</span>
                    <span className="text-xs font-semibold text-[#94f990]">
                      {currentSlide.badgeSub}
                    </span>
                  </div>

                  <h1 className="text-[28px] min-[375px]:text-4xl md:text-5xl lg:text-[58px] font-extrabold tracking-tight text-white leading-[1.08] mb-4 drop-shadow-sm">
                    {currentSlide.headlineLine1}
                    <br />
                    <span className="text-[#94f990] underline decoration-[#4caf50] decoration-4 underline-offset-4 sm:underline-offset-8">
                      {currentSlide.headlineHighlight}
                    </span>
                  </h1>

                  <p className="text-sm md:text-base text-gray-100 max-w-xl mb-7 leading-relaxed">
                    {currentSlide.copy}
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5">
                    <Link
                      href={toSafeHref(currentSlide.ctaHref, '/shop')}
                      className="inline-flex items-center justify-center h-11 md:h-12 px-6 bg-[#4caf50] hover:bg-[#388e3c] text-white font-bold text-xs md:text-sm rounded-lg shadow-lg hover:shadow-xl transition-all gap-2 tracking-wide uppercase"
                    >
                      <span>{currentSlide.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href={toSafeHref(currentSlide.secondaryHref, '#collections')}
                      className="inline-flex items-center justify-center h-11 md:h-12 px-6 bg-white/10 hover:bg-white/20 text-white border-2 border-white font-bold text-xs md:text-sm rounded-lg backdrop-blur-xs transition-all tracking-wide uppercase"
                    >
                      {currentSlide.secondaryLabel || 'EXPLORE COLLECTIONS'}
                    </Link>
                  </div>
                </motion.div>
              </div>
            </section>
          </React.Fragment>
        );
      }

      case 'collections': {
        const pickedFromConfig = (section.config.categorySlugs || [])
          .map((slug) => getCategoryBySlug(slug))
          .filter((c): c is NonNullable<typeof c> => Boolean(c));
        const seenSlugs = new Set(pickedFromConfig.map((c) => c.slug));
        const extraHomepageCats = categories.filter(
          (c) => c.showOnHomepage !== false && !seenSlugs.has(c.slug)
        );
        const pickedCats =
          pickedFromConfig.length > 0
            ? [...pickedFromConfig, ...extraHomepageCats]
            : categories.filter((c) => c.showOnHomepage !== false);

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-white"
            id="collections"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
                <div>
                  <div className="flex items-center gap-2 text-[#388e3c] text-xs font-bold uppercase tracking-widest mb-1">
                    <span className="w-2 h-2 rounded-full bg-[#388e3c]" />
                    <span>{section.subtitle || 'The 4 Pillars of Korean Living'}</span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
                    {section.title}
                  </h2>
                </div>
                {section.description && (
                  <p className="text-sm text-[#4a554a] max-w-md">{section.description}</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {pickedCats.map((cat, idx) => (
                  <motion.div
                    key={cat.slug}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={SECTION_REVEAL_VIEWPORT}
                    transition={{ duration: 0.35, delay: Math.min(idx * 0.06, 0.24) }}
                  >
                    <Link
                      href={`/category/${cat.slug}`}
                      className="group relative bg-[#f5f7f5] rounded-2xl p-6 border border-[#e2e8e2] hover:border-[#1b5e20] transition-all shadow-xs flex flex-col justify-between h-full"
                    >
                      <div>
                        <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4 overflow-hidden">
                          {cat.image ? (
                            <StoreImage
                              src={cat.image}
                              alt={cat.name}
                              className="w-full h-full object-cover"
                            />
                          ) : idx === 0 ? (
                            <Sparkles className="w-6 h-6" />
                          ) : idx === 1 ? (
                            <UtensilsCrossed className="w-6 h-6" />
                          ) : idx === 2 ? (
                            <Leaf className="w-6 h-6" />
                          ) : (
                            <PackageCheck className="w-6 h-6" />
                          )}
                        </div>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                          {cat.subtitle}
                        </span>
                        <h3 className="text-xl font-extrabold text-[#171c18] mt-1">{cat.name}</h3>
                        <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">{cat.description}</p>
                      </div>
                      <div className="mt-8 pt-4 border-t border-[#e2e8e2] flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1b5e20] flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                          <span>{cat.ctaLabel}</span>
                          <ArrowRight className="w-4 h-4" />
                        </span>
                        <span className="text-[11px] font-semibold text-[#4a554a]">
                          {cat.itemCountLabel}
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'k-beauty': {
        const pickedFromConfig = (section.config.productIds || [])
          .map((id) => getProductById(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));
        const pickedIds = new Set(pickedFromConfig.map((p) => p.id));
        const fallbackBeauty = products.filter(
          (p) => p.mainCategory === 'k-beauty' && !pickedIds.has(p.id)
        );
        const picked = [...pickedFromConfig, ...fallbackBeauty].slice(0, 4);

        const bullets = section.config.spotlightBullets || [
          'Direct Temperature-Shielded Air Freight',
          '100% Genuine Seal Certification',
          'Dermatologist-Tested Daily Formulations',
        ];

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]"
            id="k-beauty"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                    {section.subtitle || 'Clinical Dermatological Regimes'}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="text-sm text-[#4a554a] mt-1">{section.description}</p>
                  )}
                </div>
                <Link
                  href={toSafeHref(section.config.ctaHref, '/category/k-beauty')}
                  className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
                >
                  <span>{section.config.ctaLabel || 'SHOP ALL K-BEAUTY'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                {/* Editorial Clinical Spotlight */}
                <div className="lg:col-span-4 bg-[#1b5e20] text-white rounded-2xl p-8 flex flex-col justify-between shadow-md relative overflow-hidden">
                  <div className="absolute -right-8 -bottom-8 w-48 h-48 bg-[#388e3c] rounded-full blur-2xl opacity-60 pointer-events-none" />
                  <div className="relative z-10">
                    <span className="bg-[#388e3c]/80 text-white text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                      {section.config.spotlightEyebrow || 'Seoul Clinical Partner'}
                    </span>
                    <h3 className="text-2xl md:text-3xl font-extrabold mt-4 leading-snug">
                      {section.config.spotlightTitle || 'MEDICUBE CLINICAL LABS'}
                    </h3>
                    <p className="text-xs text-white/85 mt-3 leading-relaxed">
                      {section.config.spotlightDescription ||
                        "Direct authorized allocation of Korea's most viral pore-tightening panthenol and salmon PDRN DNA eye contour treatments."}
                    </p>
                    <div className="mt-6 space-y-3 text-xs">
                      {bullets.map((b, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#94f990] shrink-0" />
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="relative z-10 mt-8 pt-6 border-t border-white/20">
                    <Link
                      href={toSafeHref(section.config.spotlightCtaHref, '/brand/medicube')}
                      className="inline-flex items-center justify-center w-full py-3 bg-[#4caf50] hover:bg-[#81c784] hover:text-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors shadow-xs"
                    >
                      {section.config.spotlightCtaLabel || 'Explore Medicube Regimes'}
                    </Link>
                  </div>
                </div>

                {/* 4-Card K-Beauty Grid */}
                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {picked.map((prod) => (
                    <ProductCard key={prod.id} product={prod} />
                  ))}
                </div>
              </div>
            </div>
          </motion.section>
        );
      }

      case 'campaign-banner': {
        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="bg-[#1b5e20] text-white py-12 relative overflow-hidden"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6 border border-white/20 bg-[#388e3c]/40 p-8 rounded-2xl">
                <div className="max-w-2xl">
                  <span className="text-xs uppercase font-extrabold tracking-widest text-[#94f990] flex items-center gap-1.5 mb-2">
                    <PlaneLanding className="w-4 h-4" />
                    <span>{section.subtitle || 'Direct Seoul-Colombo Supply Chain'}</span>
                  </span>
                  <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="text-sm text-white/85 mt-2 leading-relaxed">
                      {section.description}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div className="flex flex-col items-center justify-center bg-white/10 px-5 py-3 rounded-xl border border-white/15 text-center">
                    <BadgeCheck className="w-7 h-7 text-[#94f990]" />
                    <span className="text-xs font-bold uppercase mt-1">
                      {section.config.bannerBadge || '100% Genuine Seal'}
                    </span>
                  </div>
                  <Link
                    href={toSafeHref(section.config.ctaHref, '/category/k-beauty')}
                    className="px-6 py-3.5 bg-[#4caf50] hover:bg-[#81c784] hover:text-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors"
                  >
                    {section.config.ctaLabel || 'Explore Authentic Skincare'}
                  </Link>
                </div>
              </div>
            </div>
          </motion.section>
        );
      }

      case 'k-food': {
        const pickedFromConfig = (section.config.productIds || [])
          .map((id) => getProductById(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));
        const pickedIds = new Set(pickedFromConfig.map((p) => p.id));
        const fallbackFood = products.filter(
          (p) => p.mainCategory === 'k-food' && !pickedIds.has(p.id)
        );
        const picked = [...pickedFromConfig, ...fallbackFood].slice(0, 6);

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-white"
            id="k-food"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
                <div>
                  <div className="flex items-center gap-2 text-[#388e3c] text-xs font-bold uppercase tracking-widest mb-1">
                    <span className="w-2 h-2 rounded-full bg-[#388e3c]" />
                    <span>{section.subtitle || 'Seoul Gourmet Pantry & Ramyun'}</span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="text-sm text-[#4a554a] mt-1">{section.description}</p>
                  )}
                </div>
                <Link
                  href={toSafeHref(section.config.ctaHref, '/category/k-food')}
                  className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
                >
                  <span>{section.config.ctaLabel || 'EXPLORE KOREAN FOOD'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {picked.map((prod) => (
                  <ProductCard key={prod.id} product={prod} variant="compact" />
                ))}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'best-sellers': {
        const pickedFromConfig = (section.config.productIds || [])
          .map((id) => getProductById(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));
        const pickedIds = new Set(pickedFromConfig.map((p) => p.id));
        const fallbackBest = products.filter(
          (p) => (p.isBestSeller || p.isFeatured) && !pickedIds.has(p.id)
        );
        const picked = [...pickedFromConfig, ...fallbackBest].slice(0, 3);

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                    {section.subtitle || 'Popular Authentic Korean Curations'}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="text-sm text-[#4a554a] mt-1">{section.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-[#171c18]">
                  <BadgeCheck className="w-4 h-4 text-[#388e3c]" />
                  <span>Authentic Brand Curations</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {picked.map((prod, idx) => (
                  <motion.div
                    key={prod.id}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={SECTION_REVEAL_VIEWPORT}
                    transition={{ duration: 0.35, delay: Math.min(idx * 0.08, 0.24) }}
                  >
                    <ProductCard product={prod} variant="featured" />
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'brands': {
        const pickedFromConfig = (section.config.brandSlugs || [])
          .map((slug) => getBrandBySlug(slug))
          .filter((b): b is NonNullable<typeof b> => Boolean(b));
        const seenBrandSlugs = new Set(pickedFromConfig.map((b) => b.slug));
        const extraBrands = brands.filter(
          (b) => b.featured !== false && !seenBrandSlugs.has(b.slug)
        );
        const pickedBrands = [...pickedFromConfig, ...extraBrands];

        const displayBrands = pickedBrands.length > 0 ? pickedBrands : brands;

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-white"
            id="brands"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="text-center max-w-2xl mx-auto mb-10">
                <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                  {section.subtitle || 'Authorized Korean Trade Houses'}
                </span>
                <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                  {section.title}
                </h2>
                {section.description && (
                  <p className="text-sm text-[#4a554a] mt-2">{section.description}</p>
                )}
              </div>

              <div className="flex flex-wrap justify-center items-stretch gap-3 sm:gap-4">
                {displayBrands.map((brand) => (
                  <Link
                    key={brand.slug}
                    href={`/brand/${brand.slug}`}
                    className="w-[calc((100%-0.75rem)/2)] sm:w-[calc((100%-2rem)/3)] md:w-[calc((100%-3rem)/4)] lg:w-[212px] max-w-full bg-[#f5f7f5] rounded-xl p-2.5 sm:p-3 border border-[#e2e8e2] hover:border-[#1b5e20] hover:bg-[#e8f5e9]/40 transition-all text-center flex flex-col items-center group shadow-xs min-w-0"
                  >
                    <div className="w-full h-24 sm:h-28 md:h-[120px] rounded-lg bg-white flex items-center justify-center p-2 text-[#1b5e20] border border-[#e2e8e2] mb-2 group-hover:border-[#388e3c] overflow-hidden shrink-0">
                      {brand.logoImage ? (
                        <StoreImage
                          src={brand.logoImage}
                          alt={brand.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        brandIcon(brand.slug)
                      )}
                    </div>
                    <h4 className="font-extrabold text-xs sm:text-sm text-[#171c18] group-hover:text-[#1b5e20] leading-snug break-words">
                      {brand.name}
                    </h4>
                    {brand.tagline && (
                      <span className="text-[11px] text-[#4a554a] mt-0.5 leading-snug line-clamp-2 break-words">
                        {brand.tagline}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'k-lifestyle': {
        const cards = section.config.lifestyleCards || [];
        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]"
            id="k-lifestyle"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                    {section.subtitle || 'K-Lifestyle & Daily Goods'}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="text-sm text-[#4a554a] mt-1">{section.description}</p>
                  )}
                </div>
                <Link
                  href={toSafeHref(section.config.ctaHref, '/category/k-lifestyle')}
                  className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
                >
                  <span>{section.config.ctaLabel || 'BROWSE LIFESTYLE & GOODS'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {cards.map((card, idx) => {
                  const safeCardHref = toSafeHref(card.href, '/shop');
                  const linkedSlug = safeCardHref.startsWith('/product/')
                    ? safeCardHref.replace('/product/', '').split('?')[0].split('#')[0]
                    : '';
                  const linkedProduct = linkedSlug ? getProductBySlug(linkedSlug) : undefined;
                  const resolvedPriceLabel = linkedProduct
                    ? formatLkr(linkedProduct.priceLkr)
                    : card.priceLabel;
                  return (
                    <motion.div
                      key={card.id}
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={SECTION_REVEAL_VIEWPORT}
                      transition={{ duration: 0.35, delay: Math.min(idx * 0.08, 0.24) }}
                      className="bg-white rounded-2xl p-6 border border-[#e2e8e2] shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="w-10 h-10 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4">
                          {card.iconKey === 'handheart' ? (
                            <HandHeart className="w-5 h-5" />
                          ) : card.iconKey === 'flame' ? (
                            <Flame className="w-5 h-5" />
                          ) : card.iconKey === 'sparkles' ? (
                            <Sparkles className="w-5 h-5" />
                          ) : (
                            <Leaf className="w-5 h-5" />
                          )}
                        </div>
                        <span className="text-[11px] font-extrabold text-[#388e3c] uppercase">
                          {card.eyebrow}
                        </span>
                        <h3 className="text-lg font-extrabold text-[#171c18] mt-1">{card.title}</h3>
                        <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">
                          {linkedProduct?.shortDescription || card.description}
                        </p>
                      </div>
                      <div className="mt-6 pt-4 border-t border-[#e2e8e2] flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1b5e20] tabular-nums">
                          {resolvedPriceLabel}
                        </span>
                        <Link
                          href={safeCardHref}
                          className="text-xs font-bold text-[#388e3c] hover:underline flex items-center gap-1"
                        >
                          <span>{card.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'special-offers': {
        const offerMatched = products.filter(
          (p) =>
            p.isSpecialOffer ||
            (p.originalPriceLkr !== undefined && p.originalPriceLkr > p.priceLkr)
        );
        const displayDeals = offerMatched.slice(0, 4);
        const homepageActiveOffers = activeOffers.filter((o) => o.showOnHomepage).slice(0, 2);
        const showCountdownBanner = Boolean(
          activeCountdownCampaign && countdownParts && !countdownParts.expired
        );

        if (
          !showCountdownBanner &&
          homepageActiveOffers.length === 0 &&
          displayDeals.length === 0
        ) {
          return null;
        }

        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-white"
            id="special-offers"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              {showCountdownBanner && activeCountdownCampaign && countdownParts && (
                <div className="bg-[#1b5e20] text-white rounded-2xl p-6 md:p-8 mb-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-md relative overflow-hidden">
                  <div className="relative z-10">
                    <div className="flex flex-wrap items-center gap-2 text-[#94f990] text-xs font-bold uppercase tracking-wider mb-1">
                      <Zap className="w-4 h-4" />
                      <span>{section.subtitle || 'Limited Inbound Batch Allocation'}</span>
                      <span className="inline-flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded text-[10px] text-white">
                        <Gift className="w-3 h-3 text-[#94f990]" />
                        <span>Limited Offer</span>
                      </span>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                      {activeCountdownCampaign.title}
                    </h2>
                    {activeCountdownCampaign.description && (
                      <p className="text-xs md:text-sm text-white/85 mt-1">
                        {activeCountdownCampaign.description}
                      </p>
                    )}
                    {activeCountdownCampaign.ctaLabel && (
                      <Link
                        href={toSafeHref(activeCountdownCampaign.ctaHref, '/shop?collection=offers')}
                        className="inline-flex items-center gap-1.5 mt-3 px-4 py-2 rounded-lg bg-[#94f990] hover:bg-white text-[#1b5e20] text-xs font-extrabold uppercase tracking-wider transition-colors"
                      >
                        <span>{activeCountdownCampaign.ctaLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                  <div className="relative z-10 flex flex-wrap items-center gap-2 bg-[#388e3c]/80 px-4 py-2.5 rounded-xl border border-white/20 text-xs font-bold tabular-nums shrink-0">
                    <span className="text-[#94f990] uppercase mr-1">
                      {section.config.countdownLabel || 'Ends In:'}
                    </span>
                    {countdownParts.days > 0 && (
                      <>
                        <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                          {String(countdownParts.days).padStart(2, '0')}d
                        </span>
                        :
                      </>
                    )}
                    <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                      {String(countdownParts.hours).padStart(2, '0')}h
                    </span>
                    :
                    <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                      {String(countdownParts.minutes).padStart(2, '0')}m
                    </span>
                    :
                    <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                      {String(countdownParts.seconds).padStart(2, '0')}s
                    </span>
                  </div>
                </div>
              )}

              {homepageActiveOffers.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  {homepageActiveOffers.map((offer) => (
                      <Link
                        key={offer.id}
                        href="/shop?collection=offers"
                        className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#f0f5ee] border border-[#e2e8e2] hover:border-[#1b5e20] transition-all"
                      >
                        <div>
                          <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#1b5e20] text-white mb-1">
                            {offer.badgeText ||
                              (offer.discountType === 'percentage'
                                ? `-${offer.discountValue}% OFF`
                                : `Save Rs. ${offer.discountValue}`)}
                          </span>
                          <h3 className="text-sm font-extrabold text-[#171c18]">{offer.title}</h3>
                          {offer.description && (
                            <p className="text-xs text-[#4a554a] mt-0.5">{offer.description}</p>
                          )}
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#1b5e20] shrink-0" />
                      </Link>
                    ))}
                </div>
              )}

              {displayDeals.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {displayDeals.map((deal) => (
                    <ProductCard key={deal.id} product={deal} variant="compact" />
                  ))}
                </div>
              )}
            </div>
          </motion.section>
        );
      }

      case 'trust-benefits': {
        const cards = section.config.trustCards || [];
        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-[#e8f5e9]/45 border-t border-[#e2e8e2]"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {cards.map((card, idx) => {
                  const isHeadquartersCard =
                    card.iconKey === 'headphones' ||
                    card.id === 'support' ||
                    card.title.trim().toLowerCase() === 'colombo support';
                  const displayTitle =
                    card.title.trim().toLowerCase() === 'colombo support'
                      ? 'Matara Headquarters'
                      : card.title;

                  return (
                    <motion.div
                      key={card.id}
                      initial={{ opacity: 0, y: 14 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={SECTION_REVEAL_VIEWPORT}
                      transition={{ duration: 0.35, delay: Math.min(idx * 0.06, 0.24) }}
                      className="bg-white rounded-xl p-6 border border-[#e2e8e2] shadow-xs flex items-start gap-4"
                    >
                      <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                        {card.iconKey === 'thermometer' ? (
                          <Thermometer className="w-6 h-6" />
                        ) : card.iconKey === 'truck' ? (
                          <Truck className="w-6 h-6" />
                        ) : card.iconKey === 'headphones' ? (
                          <Headphones className="w-6 h-6" />
                        ) : (
                          <ShieldCheck className="w-6 h-6" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-sm text-[#171c18]">{displayTitle}</h4>
                        <p className="text-xs text-[#4a554a] mt-1 leading-relaxed">
                          {isHeadquartersCard
                            ? `${contactSettings.officeAddress} (${contactSettings.city}, ${contactSettings.province}).`
                            : card.description}
                        </p>
                        {!isHeadquartersCard &&
                          card.highlights &&
                          card.highlights.length > 0 && (
                            <div className="mt-2.5 space-y-1 text-[11px]">
                              {card.highlights.map((highlight, hIdx) => (
                                <div
                                  key={`${card.id}-hl-${hIdx}`}
                                  className="flex items-center gap-1.5 font-semibold text-[#1b5e20]"
                                >
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>{highlight}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        {isHeadquartersCard && (
                          <div className="mt-2.5 space-y-1.5 text-[11px]">
                            {resolvedContactNumbers.map((entry) => {
                              const isWhatsAppOnly = entry.type === 'whatsapp';
                              return (
                                <div
                                  key={entry.id}
                                  className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1b5e20]"
                                >
                                  {isWhatsAppOnly ? (
                                    <a
                                      href={toWhatsAppHref(entry.number)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 hover:underline"
                                    >
                                      <MessageCircle className="w-3 h-3 shrink-0" />
                                      <span>
                                        {entry.label}: {entry.number}
                                      </span>
                                    </a>
                                  ) : (
                                    <>
                                      <a
                                        href={toTelHref(entry.number)}
                                        className="inline-flex items-center gap-1 hover:underline"
                                      >
                                        <Phone className="w-3 h-3 shrink-0" />
                                        <span>
                                          {entry.label}: {entry.number}
                                        </span>
                                      </a>
                                      {entry.type === 'both' && (
                                        <a
                                          href={toWhatsAppHref(entry.number)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-[#e8f5e9] px-1.5 py-0.5 rounded text-[#1b5e20] hover:bg-[#d7eed9]"
                                        >
                                          <MessageCircle className="w-2.5 h-2.5" />
                                          <span>WA</span>
                                        </a>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })}
                            <a
                              href={`mailto:${contactSettings.email}`}
                              className="block text-[11px] font-medium text-[#4a554a] hover:text-[#1b5e20] truncate"
                            >
                              {contactSettings.email}
                            </a>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </motion.section>
        );
      }

      case 'newsletter': {
        return (
          <motion.section
            key={section.id}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={SECTION_REVEAL_VIEWPORT}
            transition={SECTION_REVEAL_TRANSITION}
            className="py-16 bg-white"
          >
            <div className="max-w-[1440px] mx-auto px-4 md:px-8">
              <div className="bg-[#1b5e20] text-white rounded-3xl p-8 md:p-12 relative overflow-hidden shadow-lg">
                <div className="absolute -right-20 -top-20 w-80 h-80 bg-[#388e3c] rounded-full blur-3xl opacity-60 pointer-events-none" />
                <div className="max-w-2xl relative z-10">
                  <div className="inline-flex items-center gap-2 bg-[#388e3c]/80 px-3 py-1 rounded-full text-xs font-bold text-[#94f990] uppercase tracking-wider mb-3">
                    <Mail className="w-4 h-4" />
                    <span>{section.subtitle || 'Direct Inbound Bulletin'}</span>
                  </div>
                  <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight">
                    {websiteSettings.newsletterHeading || section.title || 'STAY IN THE LOOP'}
                  </h2>
                  <p className="text-sm md:text-base text-white/85 mt-2 mb-6 leading-relaxed">
                    {websiteSettings.newsletterDescription || section.description}
                  </p>
                  <form onSubmit={handleHeroNewsletter} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="email"
                      required
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder="Enter your email address..."
                      aria-label="Subscribe email address"
                      className="flex-1 h-12 px-4 rounded-lg bg-white text-[#171c18] placeholder:text-[#4a554a]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#4caf50]"
                    />
                    <button
                      type="submit"
                      disabled={newsletterBusy}
                      className="h-12 px-8 bg-[#4caf50] hover:bg-[#81c784] hover:text-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors shadow-xs shrink-0 disabled:opacity-60"
                    >
                      {newsletterBusy ? 'Subscribing...' : 'SUBSCRIBE'}
                    </button>
                  </form>
                  <div className="mt-4 pt-4 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-[11px] text-white/75">
                      Operated by {footerSettings.legalEntity}. Follow {websiteSettings.websiteName}:
                    </p>
                    <SocialLinks variant="dark" />
                  </div>
                </div>
              </div>
            </div>
          </motion.section>
        );
      }

      default:
        return null;
    }
  };

  return <div className="w-full">{visibleSections.map((sec) => renderSection(sec))}</div>;
}
