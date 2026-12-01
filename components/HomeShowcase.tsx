'use client';

import React, { useEffect, useState } from 'react';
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
  HandHeart,
  Headphones,
  Leaf,
  Mail,
  Microscope,
  PackageCheck,
  PlaneLanding,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sprout,
  Star,
  Thermometer,
  Truck,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import {
  ASSETS,
  BRANDS,
  CATEGORIES,
  COMPANY_INFO,
  formatLkr,
  getProductById,
  PRODUCTS,
} from '@/lib/catalog';
import { saveNewsletterSubscription } from '@/lib/store-service';
import { ProductCard } from './ProductCard';
import { SocialLinks } from './SocialLinks';
import { useStore } from './StoreContext';

const HERO_SLIDES = [
  {
    id: 'k-beauty',
    tabLabel: '01. K-Beauty & Derma',
    badge: '100% Guaranteed Korean Imports',
    badgeSub: 'Seoul Direct',
    headlineLine1: 'DISCOVER THE',
    headlineHighlight: 'BEST OF KOREA',
    copy: 'Your favourite Korean beauty, authentic spicy ramyun, wholesome food, and curated Seoul lifestyle essentials — direct from licensed South Korean trade houses to Sri Lanka.',
    ctaLabel: 'SHOP KOREAN PRODUCTS',
    ctaHref: '/shop',
    secondaryHref: '#collections',
  },
  {
    id: 'k-food',
    tabLabel: '02. K-Food & Ramyun',
    badge: 'Seoul Gourmet Pantry & Ramyun',
    badgeSub: 'Incheon Air Freight',
    headlineLine1: 'CRAVE BOLD',
    headlineHighlight: 'SEOUL FLAVOURS',
    copy: 'From creamy Carbo Hotdak stir-fry noodles to classic Nongshim kelp udon and fermented bean broths — fresh direct imports delivered islandwide.',
    ctaLabel: 'EXPLORE K-FOOD RAMYUN',
    ctaHref: '/category/k-food',
    secondaryHref: '/shop?collection=bestsellers',
  },
  {
    id: 'k-lifestyle',
    tabLabel: '03. K-Lifestyle & Goods',
    badge: 'Modern Korean Daily Living',
    badgeSub: 'Hanguk Eco Trade',
    headlineLine1: 'ELEVATE YOUR',
    headlineHighlight: 'DAILY RITUALS',
    copy: 'Curated Korean wellness teas, iconic golden single-serve ramyun cookware, and botanical hand care crafted for modern daily living in Sri Lanka.',
    ctaLabel: 'SHOP LIFESTYLE & GOODS',
    ctaHref: '/category/k-lifestyle',
    secondaryHref: '#collections',
  },
] as const;

export function HomeShowcase() {
  const { addToCart, showToast } = useStore();
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [countdown, setCountdown] = useState({ hours: 18, mins: 45, secs: 22 });

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev.secs > 0) return { ...prev, secs: prev.secs - 1 };
        if (prev.mins > 0) return { ...prev, mins: prev.mins - 1, secs: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, mins: 59, secs: 59 };
        return { hours: 18, mins: 45, secs: 22 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentSlide = HERO_SLIDES[activeSlideIndex];

  const heroProducts = [
    getProductById('medicube-zero-pore-one-day-cream'),
    getProductById('hotdak-carbo-creamy-stir-fry'),
    getProductById('shin-ramyun-stir-fry-cheese'),
    getProductById('medicube-pdrn-pink-peptide-eye-cream'),
  ].filter(Boolean);

  const kBeautyProducts = [
    getProductById('medicube-zero-pore-one-day-cream'),
    getProductById('medicube-pdrn-pink-peptide-eye-cream'),
    getProductById('medicube-zero-pore-pad-2'),
    getProductById('medicube-red-succinic-acid-serum'),
  ].filter(Boolean);

  const kFoodProducts = [
    getProductById('hotdak-carbo-creamy-stir-fry'),
    getProductById('hotdak-original-spicy-chicken'),
    getProductById('hotdak-cheese-stir-fry-150g'),
    getProductById('ansung-noodle-soup-125g'),
    getProductById('neoguri-spicy-seafood-120g'),
    getProductById('shin-ramyun-stir-fry-cheese'),
  ].filter(Boolean);

  const bestSellerPicks = [
    getProductById('medicube-zero-pore-one-day-cream'),
    getProductById('medicube-pdrn-pink-peptide-eye-cream'),
    getProductById('hotdak-carbo-creamy-stir-fry'),
  ].filter(Boolean);

  const flashDealProducts = PRODUCTS.filter((p) => p.isSpecialOffer).slice(0, 4);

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
    } catch {
      showToast('Unable to save subscription right now.', 'error');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const brandIcon = (slug: string) => {
    switch (slug) {
      case 'medicube':
        return <Beaker className="w-6 h-6" />;
      case 'nongshim':
        return <UtensilsCrossed className="w-6 h-6" />;
      case 'anua':
        return <Leaf className="w-6 h-6" />;
      case 'cosrx':
        return <Microscope className="w-6 h-6" />;
      case 'beauty-of-joseon':
        return <Flower2 className="w-6 h-6" />;
      case 'skin1004':
        return <Sprout className="w-6 h-6" />;
      case 'torriden':
        return <Droplets className="w-6 h-6" />;
      default:
        return <Sparkles className="w-6 h-6" />;
    }
  };

  return (
    <div className="w-full">
      {/* ========================================================
          HERO CAMPAIGN: EDITORIAL 3-SLIDE INTERACTIVE SHOWCASE
         ======================================================== */}
      <section className="bg-gradient-to-b from-white via-[#e8f5e9]/35 to-[#f5f7f5] border-b border-[#e2e8e2]">
        {/* Compact Pillar Category Selector Bar directly below main navigation */}
        <div className="border-b border-[#e2e8e2]/80 bg-white/80">
          <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-2 flex items-center justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 w-full sm:w-auto sm:min-w-[540px] bg-[#f5f7f5] p-1 rounded-lg border border-[#e2e8e2] text-xs font-bold gap-1">
              {HERO_SLIDES.map((slide, idx) => {
                const active = idx === activeSlideIndex;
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
              Direct Incheon Air Freight • Authentic Korean Imports
            </span>
          </div>
        </div>

        {/* Hero Content Grid */}
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-4 pb-7 lg:pt-5 lg:pb-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
            <motion.div
              key={currentSlide.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-6 flex flex-col justify-start"
            >
              <div className="inline-flex flex-wrap items-center gap-2 bg-white px-3 py-1 rounded-full border border-[#e2e8e2] w-fit mb-3 shadow-xs">
                <BadgeCheck className="w-4 h-4 text-[#388e3c]" />
                <span className="text-xs uppercase font-extrabold tracking-wider text-[#1b5e20]">
                  {currentSlide.badge}
                </span>
                <span className="text-[#c0c9bb]">•</span>
                <span className="text-xs font-semibold text-[#388e3c]">
                  {currentSlide.badgeSub}
                </span>
              </div>

              <h1 className="text-4xl md:text-5xl lg:text-[54px] font-extrabold tracking-tight text-[#171c18] leading-[1.06] mb-3">
                {currentSlide.headlineLine1}
                <br />
                <span className="text-[#1b5e20] underline decoration-[#4caf50] decoration-4 underline-offset-8">
                  {currentSlide.headlineHighlight}
                </span>
              </h1>

              <p className="text-sm md:text-base text-[#4a554a] max-w-xl mb-5 leading-relaxed">
                {currentSlide.copy}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 mb-5">
                <Link
                  href={currentSlide.ctaHref}
                  className="inline-flex items-center justify-center h-11 md:h-12 px-6 bg-[#4caf50] hover:bg-[#388e3c] text-white font-bold text-xs md:text-sm rounded-lg shadow-md hover:shadow-lg transition-all gap-2 tracking-wide uppercase"
                >
                  <span>{currentSlide.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href={currentSlide.secondaryHref}
                  className="inline-flex items-center justify-center h-11 md:h-12 px-5 bg-white hover:bg-[#e8f5e9]/60 text-[#1b5e20] border-2 border-[#1b5e20] font-bold text-xs md:text-sm rounded-lg transition-all tracking-wide uppercase"
                >
                  EXPLORE COLLECTIONS
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#e2e8e2]">
                <div>
                  <div className="text-lg md:text-2xl font-extrabold text-[#1b5e20]">100%</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4a554a]">
                    Korean Authenticity
                  </div>
                </div>
                <div>
                  <div className="text-lg md:text-2xl font-extrabold text-[#1b5e20]">Direct</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4a554a]">
                    Incheon Air Freight
                  </div>
                </div>
                <div>
                  <div className="text-lg md:text-2xl font-extrabold text-[#1b5e20] tabular-nums">
                    Rs. 15,000+
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4a554a]">
                    Free Islandwide Delivery
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Right Showcase: 2x2 Real Korean Product Collage */}
            <div className="lg:col-span-6 relative">
              <div className="relative bg-white rounded-2xl p-4 md:p-5 border border-[#e2e8e2] shadow-md overflow-hidden">
                <div className="absolute -top-12 -right-12 w-64 h-64 bg-[#e8f5e9] rounded-full blur-3xl opacity-80 pointer-events-none" />
                <div className="grid grid-cols-2 gap-3 relative z-10">
                  {heroProducts.map((item, index) => {
                    if (!item) return null;
                    return (
                      <Link
                        key={item.id}
                        href={`/product/${item.slug}`}
                        className="bg-[#f5f7f5] rounded-xl p-3 border border-[#e2e8e2] flex flex-col justify-between group hover:border-[#388e3c] transition-all shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded ${
                              index === 0
                                ? 'bg-[#1b5e20] text-white'
                                : index === 1
                                ? 'bg-[#4caf50] text-[#002204]'
                                : 'bg-white border border-[#e2e8e2] text-[#1b5e20]'
                            }`}
                          >
                            {item.originTag}
                          </span>
                          <span className="text-[10px] font-bold text-[#388e3c] uppercase truncate">
                            {item.brand}
                          </span>
                        </div>
                        <div className="h-28 sm:h-32 w-full flex items-center justify-center my-1.5 p-1.5">
                          <img
                            src={item.image}
                            alt={item.name}
                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                          />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs text-[#171c18] line-clamp-1">
                            {item.name}
                          </h4>
                          <div className="text-sm font-extrabold text-[#1b5e20] mt-0.5 tabular-nums">
                            {formatLkr(item.priceLkr)}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
                <div className="mt-3 pt-2.5 border-t border-[#e2e8e2] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4a554a]">
                  <span className="font-hangul font-bold text-[#1b5e20]">
                    한국 정품 수입원 직송 • Direct from Korea
                  </span>
                  <span className="font-semibold text-[#388e3c]">
                    Sample Catalog Showcase • Customs Cleared Colombo
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          EXPLORE KOREAN COLLECTIONS (THE 4 PILLARS)
         ======================================================== */}
      <section className="py-16 bg-white" id="collections">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <div className="flex items-center gap-2 text-[#388e3c] text-xs font-bold uppercase tracking-widest mb-1">
                <span className="w-2 h-2 rounded-full bg-[#388e3c]" />
                <span>The 4 Pillars of Korean Living</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
                EXPLORE KOREAN COLLECTIONS
              </h2>
            </div>
            <p className="text-sm text-[#4a554a] max-w-md">
              Specialized direct trade curations focusing strictly on authenticated South Korean
              beauty labs, culinary heritage, and modern Seoul home daily care.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {CATEGORIES.map((cat, idx) => (
              <Link
                key={cat.slug}
                href={`/category/${cat.slug}`}
                className="group relative bg-[#f5f7f5] rounded-2xl p-6 border border-[#e2e8e2] hover:border-[#1b5e20] transition-all shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4">
                    {idx === 0 ? (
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
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================
          K-BEAUTY – YOUR K-BEAUTY FAVOURITES
         ======================================================== */}
      <section className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]" id="k-beauty">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                Clinical Dermatological Regimes
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                YOUR K-BEAUTY FAVOURITES
              </h2>
              <p className="text-sm text-[#4a554a] mt-1">
                Discover Korean skincare and beauty essentials from popular Korean brands.
              </p>
            </div>
            <Link
              href="/category/k-beauty"
              className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
            >
              <span>SHOP ALL K-BEAUTY</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Editorial Medicube Clinical Spotlight */}
            <div className="lg:col-span-4 bg-[#1b5e20] text-white rounded-2xl p-8 flex flex-col justify-between shadow-md relative overflow-hidden">
              <div className="absolute -right-8 -bottom-8 w-48 h-48 bg-[#388e3c] rounded-full blur-2xl opacity-60 pointer-events-none" />
              <div className="relative z-10">
                <span className="bg-[#388e3c]/80 text-white text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                  Seoul Clinical Partner
                </span>
                <h3 className="text-2xl md:text-3xl font-extrabold mt-4 leading-snug">
                  MEDICUBE CLINICAL LABS
                </h3>
                <p className="text-xs text-white/85 mt-3 leading-relaxed">
                  Direct authorized allocation of Korea&apos;s most viral pore-tightening panthenol
                  and salmon PDRN DNA eye contour treatments.
                </p>
                <div className="mt-6 space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#94f990] shrink-0" />
                    <span>Direct Temperature-Shielded Air Freight</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#94f990] shrink-0" />
                    <span>100% Genuine Seal Certification</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#94f990] shrink-0" />
                    <span>Dermatologist-Tested Daily Formulations</span>
                  </div>
                </div>
              </div>
              <div className="relative z-10 mt-8 pt-6 border-t border-white/20">
                <Link
                  href="/brand/medicube"
                  className="inline-flex items-center justify-center w-full py-3 bg-[#4caf50] hover:bg-[#81c784] hover:text-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors shadow-xs"
                >
                  Explore Medicube Regimes
                </Link>
              </div>
            </div>

            {/* 4-Card K-Beauty Grid */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              {kBeautyProducts.map((prod) =>
                prod ? <ProductCard key={prod.id} product={prod} /> : null
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          EDITORIAL CAMPAIGN BANNER 1
         ======================================================== */}
      <section className="bg-[#1b5e20] text-white py-12 relative overflow-hidden">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 border border-white/20 bg-[#388e3c]/40 p-8 rounded-2xl">
            <div className="max-w-2xl">
              <span className="text-xs uppercase font-extrabold tracking-widest text-[#94f990] flex items-center gap-1.5 mb-2">
                <PlaneLanding className="w-4 h-4" />
                <span>Direct Seoul-Colombo Supply Chain</span>
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                BEAUTY INSPIRED BY KOREA
              </h2>
              <p className="text-sm text-white/85 mt-2 leading-relaxed">
                Every formula is directly air-freighted from verified manufacturers in Incheon and
                Seoul. Tested under strict customs standards to preserve formulation efficacy without
                heat exposure.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div className="flex flex-col items-center justify-center bg-white/10 px-5 py-3 rounded-xl border border-white/15 text-center">
                <BadgeCheck className="w-7 h-7 text-[#94f990]" />
                <span className="text-xs font-bold uppercase mt-1">100% Genuine Seal</span>
              </div>
              <Link
                href="/category/k-beauty"
                className="px-6 py-3.5 bg-[#4caf50] hover:bg-[#81c784] hover:text-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors"
              >
                Explore Authentic Skincare
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          K-FOOD – CRAVE SOMETHING KOREAN?
         ======================================================== */}
      <section className="py-16 bg-white" id="k-food">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <div className="flex items-center gap-2 text-[#388e3c] text-xs font-bold uppercase tracking-widest mb-1">
                <span className="w-2 h-2 rounded-full bg-[#388e3c]" />
                <span>Seoul Gourmet Pantry & Ramyun</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight">
                CRAVE SOMETHING KOREAN?
              </h2>
              <p className="text-sm text-[#4a554a] mt-1">
                Explore authentic Korean flavours and popular favourites directly imported from
                South Korea.
              </p>
            </div>
            <Link
              href="/category/k-food"
              className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
            >
              <span>EXPLORE KOREAN FOOD</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {kFoodProducts.map((prod) =>
              prod ? <ProductCard key={prod.id} product={prod} variant="compact" /> : null
            )}
          </div>
        </div>
      </section>

      {/* ========================================================
          BEST-SELLING KOREAN PICKS
         ======================================================== */}
      <section className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                Sample Ratings Showcase
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                BEST-SELLING KOREAN PICKS
              </h2>
              <p className="text-sm text-[#4a554a] mt-1">
                Most popular authentic items across K-Beauty and K-Food (sample catalog specs).
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#171c18]">
              <BadgeCheck className="w-4 h-4 text-[#388e3c]" />
              <span>Sample Catalog Metrics • Authentic Brand Curations</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {bestSellerPicks.map((prod, idx) => {
              if (!prod) return null;
              const isBundleCard = idx === 2;
              const displayPrice = isBundleCard ? 4800 : prod.priceLkr;
              const displayOriginal = isBundleCard ? 6250 : prod.originalPriceLkr;
              const targetVariantId = isBundleCard
                ? prod.variants[1]?.id || prod.variants[0]?.id
                : prod.variants[0]?.id;

              return (
                <div
                  key={prod.id}
                  className="bg-white rounded-2xl p-6 border border-[#e2e8e2] shadow-xs hover:shadow-md hover:border-[#1b5e20] transition-all flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="bg-[#e8f5e9] text-[#1b5e20] font-bold text-xs px-2.5 py-1 rounded uppercase">
                        {idx === 0
                          ? '#1 K-Beauty Pore Care'
                          : idx === 1
                          ? '#1 Clinical Eye Contour'
                          : '#1 Korean Pantry Bundle'}
                      </span>
                      <span className="text-xs font-bold text-[#388e3c] flex items-center gap-1">
                        <Star className="w-4 h-4 fill-[#388e3c]" />
                        <span>
                          {prod.rating.toFixed(1)} ({prod.reviewCount})
                        </span>
                      </span>
                    </div>
                    <Link
                      href={`/product/${prod.slug}`}
                      className="w-full aspect-[4/3] bg-[#f5f7f5] rounded-xl p-4 flex items-center justify-center mb-4"
                    >
                      <img
                        src={prod.image}
                        alt={prod.name}
                        className="max-h-52 w-auto object-contain group-hover:scale-105 transition-transform"
                      />
                    </Link>
                    <span className="text-xs font-bold text-[#388e3c] uppercase">{prod.brand}</span>
                    <Link href={`/product/${prod.slug}`}>
                      <h3 className="text-base font-extrabold text-[#171c18] hover:text-[#1b5e20] mt-1">
                        {isBundleCard ? 'Carbo Hotdak Stir-Fry (Pack of 5)' : prod.name}
                      </h3>
                    </Link>
                    <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">
                      {prod.shortDescription}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#e2e8e2] flex items-center justify-between gap-2">
                    <div className="tabular-nums">
                      <span className="text-lg font-extrabold text-[#1b5e20]">
                        {formatLkr(displayPrice)}
                      </span>
                      {displayOriginal && (
                        <span className="text-xs text-[#717a6d] line-through ml-2">
                          {formatLkr(displayOriginal)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(prod.id, targetVariantId, 1, true)}
                      className="py-2.5 px-4 bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Add To Cart</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================
          YOUR FAVOURITE KOREAN BRANDS
         ======================================================== */}
      <section className="py-16 bg-white" id="brands">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
              Authorized Korean Trade Houses
            </span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
              YOUR FAVOURITE KOREAN BRANDS
            </h2>
            <p className="text-sm text-[#4a554a] mt-2">
              Curated direct from accredited Seoul laboratories and heritage Korean food creators to
              ensure guaranteed freshness.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4">
            {BRANDS.map((brand) => (
              <Link
                key={brand.slug}
                href={`/brand/${brand.slug}`}
                className="bg-[#f5f7f5] rounded-xl p-4 border border-[#e2e8e2] hover:border-[#1b5e20] hover:bg-[#e8f5e9]/40 transition-all text-center flex flex-col items-center justify-center group shadow-xs"
              >
                <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center text-[#1b5e20] border border-[#e2e8e2] mb-3 group-hover:border-[#388e3c]">
                  {brandIcon(brand.slug)}
                </div>
                <h4 className="font-extrabold text-xs text-[#171c18] group-hover:text-[#1b5e20]">
                  {brand.name}
                </h4>
                <span className="text-[10px] text-[#4a554a] mt-0.5">{brand.tagline}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================
          K-LIFESTYLE & DAILY GOODS
         ======================================================== */}
      <section className="py-16 bg-[#f5f7f5] border-y border-[#e2e8e2]" id="k-lifestyle">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#388e3c]">
                K-Lifestyle & Daily Goods
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold text-[#171c18] tracking-tight mt-1">
                BRING KOREAN STYLE INTO YOUR EVERYDAY
              </h2>
              <p className="text-sm text-[#4a554a] mt-1">
                Curated Seoul home living, thermal drinkware, personal wellness, and daily
                fast-moving goods.
              </p>
            </div>
            <Link
              href="/category/k-lifestyle"
              className="text-xs font-bold text-[#1b5e20] hover:text-[#388e3c] flex items-center gap-1 uppercase tracking-wider"
            >
              <span>BROWSE LIFESTYLE & GOODS</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl p-6 border border-[#e2e8e2] shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4">
                  <Leaf className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold text-[#388e3c] uppercase">
                  Daily Wellness
                </span>
                <h3 className="text-lg font-extrabold text-[#171c18] mt-1">
                  Seoul Aroma & Calming Tea
                </h3>
                <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">
                  Organic roasted Korean barley teas (Boricha), botanical sleep mists, and calming
                  home rituals.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#e2e8e2] flex items-center justify-between">
                <span className="text-xs font-bold text-[#1b5e20] tabular-nums">From Rs. 2,400</span>
                <Link
                  href="/product/seoul-aroma-roasted-barley-tea-wellness-set"
                  className="text-xs font-bold text-[#388e3c] hover:underline flex items-center gap-1"
                >
                  <span>Explore Rituals</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-[#e2e8e2] shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4">
                  <HandHeart className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold text-[#388e3c] uppercase">
                  Korean FMCG Goods
                </span>
                <h3 className="text-lg font-extrabold text-[#171c18] mt-1">
                  Personal Hygiene & Daily Care
                </h3>
                <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">
                  Korean sanitizing gels, ultra-fine bamboo toothbrushes, and hydrating botanical
                  hand elixirs.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#e2e8e2] flex items-center justify-between">
                <span className="text-xs font-bold text-[#1b5e20] tabular-nums">From Rs. 850</span>
                <Link
                  href="/product/korean-botanical-hand-hygiene-daily-care-kit"
                  className="text-xs font-bold text-[#388e3c] hover:underline flex items-center gap-1"
                >
                  <span>Explore Goods</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-[#e2e8e2] shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mb-4">
                  <Flame className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold text-[#388e3c] uppercase">
                  Seoul Kitchen & Dining
                </span>
                <h3 className="text-lg font-extrabold text-[#171c18] mt-1">
                  Traditional Golden Ramyun Pots
                </h3>
                <p className="text-xs text-[#4a554a] mt-2 leading-relaxed">
                  Direct imported authentic Korean lightweight single-serving pots with double
                  handles.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#e2e8e2] flex items-center justify-between">
                <span className="text-xs font-bold text-[#1b5e20] tabular-nums">From Rs. 3,200</span>
                <Link
                  href="/product/traditional-korean-golden-ramyun-pot-18cm"
                  className="text-xs font-bold text-[#388e3c] hover:underline flex items-center gap-1"
                >
                  <span>View Cookware</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          SPECIAL OFFERS & FLASH DEALS
         ======================================================== */}
      <section className="py-16 bg-white" id="special-offers">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="bg-[#1b5e20] text-white rounded-2xl p-6 md:p-8 mb-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-md">
            <div>
              <div className="flex items-center gap-2 text-[#94f990] text-xs font-bold uppercase tracking-wider mb-1">
                <Zap className="w-4 h-4" />
                <span>Limited Inbound Batch Allocation</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                SPECIAL OFFERS & FLASH DEALS
              </h2>
              <p className="text-xs md:text-sm text-white/80 mt-1">
                Promotional allowances on authenticated direct Korean shipments (sample catalog
                offers).
              </p>
            </div>
            <div className="flex items-center gap-2 bg-[#388e3c]/80 px-4 py-2 rounded-xl border border-white/20 text-xs font-bold tabular-nums">
              <span className="text-[#94f990] uppercase mr-1">Deals Expire In:</span>
              <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                {String(countdown.hours).padStart(2, '0')}
              </span>
              :
              <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                {String(countdown.mins).padStart(2, '0')}
              </span>
              :
              <span className="bg-[#1b5e20] px-2 py-1 rounded text-white font-mono text-sm">
                {String(countdown.secs).padStart(2, '0')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {flashDealProducts.map((deal) => (
              <ProductCard key={deal.id} product={deal} variant="compact" />
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================
          BRAND TRUST & TRADE BENEFITS
         ======================================================== */}
      <section className="py-16 bg-[#e8f5e9]/45 border-t border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white rounded-xl p-6 border border-[#e2e8e2] shadow-xs flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-[#171c18]">100% Genuine Origin</h4>
                <p className="text-xs text-[#4a554a] mt-1 leading-relaxed">
                  Direct Incheon trade routes and verified customs documentation.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl p-6 border border-[#e2e8e2] shadow-xs flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                <Thermometer className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-[#171c18]">Temperature-Shielded</h4>
                <p className="text-xs text-[#4a554a] mt-1 leading-relaxed">
                  Protected air shipping preserving delicate skincare actives and ramyun noodles.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl p-6 border border-[#e2e8e2] shadow-xs flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                <Truck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-[#171c18]">Islandwide Delivery</h4>
                <p className="text-xs text-[#4a554a] mt-1 leading-relaxed">
                  Fast 2–4 day tracked dispatch to Colombo, Kandy, Galle, and all 25 districts.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl p-6 border border-[#e2e8e2] shadow-xs flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
                <Headphones className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-[#171c18]">Colombo Support</h4>
                <p className="text-xs text-[#4a554a] mt-1 leading-relaxed">
                  Local care team on WhatsApp ({COMPANY_INFO.whatsappDisplay}) &amp;{' '}
                  {COMPANY_INFO.email}.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          NEWSLETTER - STAY IN THE LOOP
         ======================================================== */}
      <section className="py-16 bg-white">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="bg-[#1b5e20] text-white rounded-3xl p-8 md:p-12 relative overflow-hidden shadow-lg">
            <div className="absolute -right-20 -top-20 w-80 h-80 bg-[#388e3c] rounded-full blur-3xl opacity-60 pointer-events-none" />
            <div className="max-w-2xl relative z-10">
              <div className="inline-flex items-center gap-2 bg-[#388e3c]/80 px-3 py-1 rounded-full text-xs font-bold text-[#94f990] uppercase tracking-wider mb-3">
                <Mail className="w-4 h-4" />
                <span>Direct Inbound Bulletin</span>
              </div>
              <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight">STAY IN THE LOOP</h2>
              <p className="text-sm md:text-base text-white/85 mt-2 mb-6 leading-relaxed">
                Discover new Korean arrivals, spicy ramyun drops, seasonal restocks, and exclusive
                flash deals before anyone else in Sri Lanka.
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
                  Operated by {COMPANY_INFO.legalEntity}. Follow HI OPPA:
                </p>
                <SocialLinks variant="dark" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
