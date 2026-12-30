'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';

type AccountTab = 'signin' | 'signup';

const OFFICIAL_HI_OPPA_LOGO = '/assets/aistudio/hi-oppa-logo_a658686b.png';
const KOREAN_FOOD_BG = '/assets/korean-food-account-bg.jpg';

const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function CustomerAccountPage() {
  const { websiteSettings } = useCms();
  const prefersReducedMotion = useReducedMotion();

  const logoSrc = websiteSettings.logoUrl || OFFICIAL_HI_OPPA_LOGO;
  const brandName = websiteSettings.websiteName || 'HI OPPA';

  const [activeTab, setActiveTab] = useState<AccountTab>('signin');
  const [modalOpen, setModalOpen] = useState(false);
  const [foodImageFailed, setFoodImageFailed] = useState(false);

  // Sign In fields — strictly empty by default, never persisted or submitted.
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);

  // Sign Up fields — strictly empty by default, never persisted or submitted.
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const closeModalButtonRef = useRef<HTMLButtonElement | null>(null);

  const clearPasswords = () => {
    setSignInPassword('');
    setSignUpPassword('');
    setConfirmPassword('');
    setShowSignInPassword(false);
    setShowConfirmPassword(false);
    setShowSignUpPassword(false);
  };

  const switchTab = (nextTab: AccountTab) => {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    clearPasswords();
  };

  const openComingSoonModal = () => {
    // UI-only preview: immediately clear password fields and never authenticate, transmit, or store data.
    clearPasswords();
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    openComingSoonModal();
  };

  useEffect(() => {
    if (!modalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModalOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      closeModalButtonRef.current?.focus();
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [modalOpen]);

  const inputBaseClass =
    'w-full h-11 pl-10 pr-3 rounded-xl bg-[#f5f7f5] border border-[#dce4dc] text-sm text-[#171c18] placeholder:text-[#717a6d] focus:outline-none focus:bg-white focus:border-[#1b5e20] focus:ring-2 focus:ring-[#1b5e20]/15 transition-colors';

  const inputWithToggleClass = `${inputBaseClass} pr-11`;

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45, ease: EASE_SETTLE }}
        className="min-h-[100dvh] lg:min-h-screen w-full overflow-x-clip flex flex-col bg-gradient-to-br from-[#0d3513] via-[#1b5e20] to-[#2e7d32] lg:bg-none lg:bg-white lg:grid lg:grid-cols-[45%_55%]"
      >
        {/* ------------------------------------------------------------------ */}
        {/* DESKTOP LEFT PANEL (~45%): Korean Food Photography & Centered Brand */}
        {/* ------------------------------------------------------------------ */}
        <aside
          aria-label={`${brandName} welcome panel`}
          className="hidden lg:flex relative min-h-screen overflow-hidden bg-[#0e2e14] items-center justify-center p-10 xl:p-14"
        >
          {/* Animated Korean Food Photography Backdrop */}
          <motion.div
            initial={prefersReducedMotion ? false : { scale: 1.0 }}
            animate={prefersReducedMotion ? undefined : { scale: 1.06 }}
            transition={{ duration: 18, ease: 'easeOut', repeat: Infinity, repeatType: 'reverse' }}
            className="absolute inset-0 will-change-transform"
          >
            {!foodImageFailed ? (
              <Image
                src={KOREAN_FOOD_BG}
                alt="Korean ramen, bibimbap, tteokbokki and gimbap table presentation"
                fill
                priority
                sizes="45vw"
                referrerPolicy="no-referrer"
                onError={() => setFoodImageFailed(true)}
                className="object-cover object-center blur-[1.25px]"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#1b5e20] via-[#13461a] to-[#081d0c]" />
            )}
          </motion.div>

          {/* Elegant Dark Green Overlay & Readability Gradient */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#0a2410]/78 via-[#1b5e20]/62 to-[#07190b]/84"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(10,36,16,0.42)_0%,rgba(7,25,11,0.72)_100%)]"
          />

          {/* Subtle Top Left Storefront Return Link (Unobtrusive) */}
          <div className="absolute top-7 left-8 z-20">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#94f990] rounded-lg px-2 py-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Store</span>
            </Link>
          </div>

          {/* Centered Brand Showcase Block */}
          <div className="relative z-10 flex flex-col items-center text-center max-w-md mx-auto">
            {/* Official HI OPPA Logo — Exact Center */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.65, ease: EASE_SETTLE }}
              className="bg-white/95 p-4 rounded-2xl shadow-2xl ring-1 ring-white/25 mb-6"
            >
              <StoreImage
                src={logoSrc}
                alt={brandName}
                priority
                className="h-16 xl:h-20 w-auto object-contain"
              />
            </motion.div>

            {/* Coming Soon Badge */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.22, ease: EASE_SETTLE }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#09240f]/55 border border-[#94f990]/45 backdrop-blur-sm text-[11px] font-semibold tracking-[0.14em] uppercase text-[#d9f9d7] mb-4 whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 text-[#94f990]" />
              <span>Coming Soon</span>
            </motion.div>

            {/* Welcome Headline (Never "Welcome Back") */}
            <motion.h1
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.14, ease: EASE_SETTLE }}
              className="text-4xl xl:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]"
            >
              Welcome
            </motion.h1>

            {/* Short Korean Shopping Experience Tagline */}
            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.28, ease: EASE_SETTLE }}
              className="mt-3 text-sm xl:text-[15px] text-white/90 leading-relaxed max-w-sm"
            >
              Authentic Korean flavours, curated pantry essentials, and K-lifestyle favourites
              delivered to your doorstep across Sri Lanka.
            </motion.p>
          </div>

          {/* Quiet Bottom Attribution Line */}
          <div className="absolute bottom-6 inset-x-0 z-10 text-center text-xs text-white/75">
            Authentic Korean Imports · Sri Lanka
          </div>
        </aside>

        {/* ------------------------------------------------------------------ */}
        {/* MOBILE EMERALD BRANDING HERO (< lg only — app-style login header)  */}
        {/* ------------------------------------------------------------------ */}
        <header className="lg:hidden relative overflow-hidden text-white px-5 pt-[max(env(safe-area-inset-top),0.875rem)] pb-14">
          {/* Subtle decorative translucent lighting shapes */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 w-48 h-48 rounded-full bg-[#4caf50]/25 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 -left-12 w-44 h-44 rounded-full bg-[#94f990]/15 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-10 left-1/4 w-24 h-24 rounded-full border border-white/10"
          />

          <div className="relative z-10 max-w-md mx-auto">
            {/* Compact top-left Back to Store link */}
            <div className="flex items-center justify-between mb-1">
              <Link
                href="/"
                aria-label="Back to Store"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white/95 transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#94f990]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Store</span>
              </Link>
            </div>

            {/* Centered Official Logo, Welcome, Subtitle & Coming Soon Badge */}
            <div className="flex flex-col items-center text-center">
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_SETTLE }}
                className="bg-white/95 rounded-2xl p-2 shadow-xl ring-1 ring-white/25"
              >
                <StoreImage
                  src={logoSrc}
                  alt={brandName}
                  priority
                  className="h-11 w-auto object-contain"
                />
              </motion.div>

              <motion.h1
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: EASE_SETTLE }}
                className="mt-2.5 text-[26px] font-bold tracking-tight text-white leading-tight"
              >
                Welcome
              </motion.h1>

              <motion.p
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.14, ease: EASE_SETTLE }}
                className="mt-1 text-xs text-white/85 leading-snug max-w-[260px]"
              >
                Authentic Korean shopping experience.
              </motion.p>

              <motion.span
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, delay: 0.2, ease: EASE_SETTLE }}
                className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#09240f]/45 border border-[#94f990]/40 backdrop-blur-xs text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d9f9d7] whitespace-nowrap shrink-0"
              >
                <Clock className="w-3 h-3 text-[#94f990]" />
                <span>Coming Soon</span>
              </motion.span>
            </div>
          </div>
        </header>

        {/* ------------------------------------------------------------------ */}
        {/* RIGHT PANEL (Desktop ~55%) / OVERLAPPING WHITE SHEET (Mobile)      */}
        {/* ------------------------------------------------------------------ */}
        <section
          aria-label="Customer account"
          className="relative z-10 -mt-8 flex-1 flex flex-col bg-white rounded-t-[28px] shadow-[0_-10px_28px_rgba(7,25,11,0.18)] max-lg:animate-in max-lg:fade-in max-lg:slide-in-from-bottom-4 max-lg:duration-300 px-5 pt-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] sm:px-8 sm:pt-7 lg:z-auto lg:mt-0 lg:flex-none lg:bg-transparent lg:rounded-none lg:shadow-none lg:min-h-screen lg:justify-center lg:px-10 lg:py-0 xl:px-16"
        >
          <div className="w-full max-w-[440px] mx-auto flex-1 flex flex-col justify-between bg-transparent rounded-none border-0 shadow-none p-0 min-w-0 lg:flex-none lg:block">
            <div className="min-w-0">
            {/* Desktop Top Heading Row */}
            <div className="hidden lg:block mb-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl xl:text-[28px] font-bold tracking-tight text-[#171c18]">
                  {activeTab === 'signin' ? 'Sign In' : 'Create Account'}
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-semibold uppercase tracking-wider text-[#1b5e20] whitespace-nowrap shrink-0">
                  <Clock className="w-3 h-3 text-[#388e3c]" />
                  <span>Coming Soon</span>
                </span>
              </div>
              <p className="text-sm text-[#4a554a] mt-1.5 leading-relaxed">
                {activeTab === 'signin'
                  ? 'Access your upcoming HI OPPA customer account preview.'
                  : 'Preview your future HI OPPA customer registration form.'}
              </p>
            </div>

            {/* Interactive Sign In / Sign Up Tabs with Smooth Sliding Indicator */}
            <div
              role="tablist"
              aria-label="Account mode"
              className="relative grid grid-cols-2 p-1 rounded-xl bg-[#eef2ee] border border-[#dce4dc] mb-3.5 sm:mb-5"
            >
              {(['signin', 'signup'] as const).map((tab) => {
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    id={`account-tab-${tab}`}
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="account-tabpanel"
                    onClick={() => switchTab(tab)}
                    className={`relative z-10 h-10 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-1 ${
                      isActive ? 'text-white' : 'text-[#4a554a] hover:text-[#1b5e20]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="account-active-tab"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        aria-hidden="true"
                        className="absolute inset-0 z-0 rounded-lg bg-[#1b5e20] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab === 'signin' ? 'Sign In' : 'Sign Up'}</span>
                  </button>
                );
              })}
            </div>

            {/* Animated Form Content */}
            <div
              id="account-tabpanel"
              role="tabpanel"
              aria-labelledby={activeTab === 'signin' ? 'account-tab-signin' : 'account-tab-signup'}
              className="min-w-0"
            >
              <AnimatePresence mode="wait" initial={false}>
                {activeTab === 'signin' ? (
                  <motion.form
                    key="signin-form"
                    onSubmit={handleSubmit}
                    noValidate
                    autoComplete="off"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_SETTLE }}
                    className="space-y-3 sm:space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="signin-email"
                        className="block text-xs font-semibold text-[#171c18] mb-1"
                      >
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          id="signin-email"
                          type="email"
                          autoComplete="off"
                          value={signInEmail}
                          onChange={(e) => setSignInEmail(e.target.value)}
                          placeholder="Enter your email address"
                          className={inputBaseClass}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor="signin-password"
                          className="text-xs font-semibold text-[#171c18]"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={openComingSoonModal}
                          className="text-xs font-semibold text-[#1b5e20] hover:text-[#388e3c] hover:underline whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] rounded"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          id="signin-password"
                          type={showSignInPassword ? 'text' : 'password'}
                          autoComplete="off"
                          value={signInPassword}
                          onChange={(e) => setSignInPassword(e.target.value)}
                          placeholder="Enter your password"
                          className={inputWithToggleClass}
                        />
                        <button
                          type="button"
                          aria-label={showSignInPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowSignInPassword((prev) => !prev)}
                          className="absolute right-1 top-1 w-9 h-9 flex items-center justify-center rounded-lg text-[#717a6d] hover:text-[#1b5e20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                        >
                          {showSignInPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      transition={{ duration: 0.14 }}
                      className="w-full min-h-[44px] px-5 rounded-xl bg-[#1b5e20] hover:bg-[#154b19] text-white text-sm font-semibold tracking-wide shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-2"
                    >
                      Sign In
                    </motion.button>

                    <p className="text-center text-xs text-[#4a554a] pt-0.5">
                      New to {brandName}?{' '}
                      <button
                        type="button"
                        onClick={() => switchTab('signup')}
                        className="font-semibold text-[#1b5e20] hover:text-[#388e3c] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] rounded"
                      >
                        Sign Up
                      </button>
                    </p>
                  </motion.form>
                ) : (
                  <motion.form
                    key="signup-form"
                    onSubmit={handleSubmit}
                    noValidate
                    autoComplete="off"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_SETTLE }}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="signup-fullname"
                          className="block text-xs font-semibold text-[#171c18] mb-1"
                        >
                          Full Name
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                          <input
                            id="signup-fullname"
                            type="text"
                            autoComplete="off"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Your full name"
                            className={inputBaseClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="signup-phone"
                          className="block text-xs font-semibold text-[#171c18] mb-1"
                        >
                          Phone Number
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                          <input
                            id="signup-phone"
                            type="tel"
                            autoComplete="off"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="07X XXX XXXX"
                            className={inputBaseClass}
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-email"
                        className="block text-xs font-semibold text-[#171c18] mb-1"
                      >
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          id="signup-email"
                          type="email"
                          autoComplete="off"
                          value={signUpEmail}
                          onChange={(e) => setSignUpEmail(e.target.value)}
                          placeholder="Enter your email address"
                          className={inputBaseClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-address"
                        className="block text-xs font-semibold text-[#171c18] mb-1"
                      >
                        Delivery Address
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3 pointer-events-none" />
                        <textarea
                          id="signup-address"
                          rows={2}
                          autoComplete="off"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Street address, city, postal code"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#f5f7f5] border border-[#dce4dc] text-sm text-[#171c18] placeholder:text-[#717a6d] focus:outline-none focus:bg-white focus:border-[#1b5e20] focus:ring-2 focus:ring-[#1b5e20]/15 transition-colors resize-none leading-snug"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="signup-password"
                          className="block text-xs font-semibold text-[#171c18] mb-1"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                          <input
                            id="signup-password"
                            type={showSignUpPassword ? 'text' : 'password'}
                            autoComplete="off"
                            value={signUpPassword}
                            onChange={(e) => setSignUpPassword(e.target.value)}
                            placeholder="Create password"
                            className={inputWithToggleClass}
                          />
                          <button
                            type="button"
                            aria-label={showSignUpPassword ? 'Hide password' : 'Show password'}
                            onClick={() => setShowSignUpPassword((prev) => !prev)}
                            className="absolute right-1 top-1 w-9 h-9 flex items-center justify-center rounded-lg text-[#717a6d] hover:text-[#1b5e20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                          >
                            {showSignUpPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="signup-confirm-password"
                          className="block text-xs font-semibold text-[#171c18] mb-1"
                        >
                          Confirm Password
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#717a6d] absolute left-3.5 top-3.5 pointer-events-none" />
                          <input
                            id="signup-confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            autoComplete="off"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Confirm password"
                            className={inputWithToggleClass}
                          />
                          <button
                            type="button"
                            aria-label={
                              showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                            }
                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                            className="absolute right-1 top-1 w-9 h-9 flex items-center justify-center rounded-lg text-[#717a6d] hover:text-[#1b5e20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      transition={{ duration: 0.14 }}
                      className="w-full min-h-[44px] px-5 rounded-xl bg-[#1b5e20] hover:bg-[#154b19] text-white text-sm font-semibold tracking-wide shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-2"
                    >
                      Create Account
                    </motion.button>

                    <p className="text-center text-xs text-[#4a554a] pt-0.5">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchTab('signin')}
                        className="font-semibold text-[#1b5e20] hover:text-[#388e3c] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] rounded"
                      >
                        Sign In
                      </button>
                    </p>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            </div>

            {/* Subtle Guest Checkout Footer Divider */}
            <div className="mt-6 lg:mt-5 pt-4 border-t border-[#e2e8e2] flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left">
              <p className="text-xs text-[#4a554a] leading-snug">
                <span className="lg:hidden">No account needed — guest checkout is available.</span>
                <span className="hidden lg:inline">No account needed — guest checkout is open.</span>
              </p>
              <Link
                href="/shop"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1b5e20] hover:text-[#388e3c] hover:underline whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] rounded"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Browse Shop</span>
              </Link>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* COMING SOON MODAL POPUP (UI Only, Backdrop Blur, Escape Support)   */}
        {/* ------------------------------------------------------------------ */}
        <AnimatePresence>
          {modalOpen && (
            <motion.div
              key="coming-soon-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setModalOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#081d0c]/55 backdrop-blur-sm"
            >
              <motion.div
                key="coming-soon-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="coming-soon-modal-title"
                aria-describedby="coming-soon-modal-desc"
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.95, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_SETTLE }}
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-sm bg-white rounded-2xl border border-[#dce4dc] shadow-2xl p-6 sm:p-7 text-center"
              >
                <button
                  ref={closeModalButtonRef}
                  type="button"
                  aria-label="Close popup"
                  onClick={() => setModalOpen(false)}
                  className="absolute top-3.5 right-3.5 w-9 h-9 rounded-lg flex items-center justify-center text-[#717a6d] hover:text-[#171c18] hover:bg-[#f5f7f5] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="w-12 h-12 rounded-2xl bg-[#e8f5e9] border border-[#c8e6c9] text-[#1b5e20] flex items-center justify-center mx-auto mb-4">
                  <Clock className="w-6 h-6" />
                </div>

                <h3
                  id="coming-soon-modal-title"
                  className="text-xl font-bold text-[#171c18] tracking-tight"
                >
                  Coming Soon!
                </h3>

                <p
                  id="coming-soon-modal-desc"
                  className="mt-2.5 text-sm text-[#4a554a] leading-relaxed"
                >
                  Customer account services are currently under development. Sign-in and
                  registration will be available in a future HI OPPA update.
                </p>

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#1b5e20] hover:bg-[#154b19] text-white text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-2"
                  >
                    Close
                  </button>
                  <Link
                    href="/shop"
                    onClick={() => setModalOpen(false)}
                    className="w-full min-h-[40px] px-4 rounded-xl border border-[#dce4dc] hover:border-[#1b5e20] text-[#1b5e20] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Continue Shopping as Guest</span>
                  </Link>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </MotionConfig>
  );
}
