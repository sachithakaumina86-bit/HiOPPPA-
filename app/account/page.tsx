'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Info,
  Lock,
  Mail,
  ShieldCheck,
  ShoppingBag,
  User,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';

type AccountTab = 'signin' | 'signup';

export default function CustomerAccountPage() {
  const { websiteSettings } = useCms();

  const [activeTab, setActiveTab] = useState<AccountTab>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const switchTab = (nextTab: AccountTab) => {
    setActiveTab(nextTab);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setNotice(null);
  };

  const triggerComingSoon = (actionLabel: string) => {
    // UI-only preview: clear password fields and never authenticate, transmit, or store credentials.
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setNotice(
      `${actionLabel} is coming soon. Customer accounts are not active yet — no information was sent or saved. You can continue shopping and complete orders as a guest.`
    );
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    triggerComingSoon(activeTab === 'signin' ? 'Customer Sign In' : 'Customer Sign Up');
  };

  return (
    <div className="bg-[#f5f7f5] min-h-[calc(100vh-140px)] py-8 sm:py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto space-y-5 min-w-0">
        {/* Heading Block */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e8f5e9] text-[#1b5e20] border border-[#a5d6a7] text-[11px] font-extrabold uppercase tracking-wider max-w-full">
            <Clock className="w-3.5 h-3.5 text-[#388e3c] shrink-0" />
            <span className="truncate">Customer Account – Coming Soon</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#171c18] tracking-tight">
            Welcome to {websiteSettings.websiteName || 'HI OPPA'}
          </h1>
          <p className="text-sm text-[#4a554a] leading-relaxed">
            Your personal shopping account is coming soon.
          </p>
        </div>

        {/* Account Preview Card */}
        <section
          aria-label="Customer account preview"
          className="bg-white rounded-2xl border border-[#e2e8e2] shadow-sm p-5 sm:p-8 space-y-5"
        >
          {/* Coming Soon Notice */}
          <div
            role="note"
            className="p-3.5 rounded-xl bg-[#f0f5ee] border border-[#c8e6c9] text-xs text-[#1b5e20] flex items-start gap-2.5 leading-relaxed"
          >
            <Info className="w-4 h-4 text-[#388e3c] shrink-0 mt-0.5" />
            <span>
              Customer accounts are not active yet. This is a preview of the upcoming login
              experience — no account will be created and no details are stored or submitted.
            </span>
          </div>

          {/* Interactive Feedback Banner */}
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#81c784] text-xs font-semibold text-[#1b5e20] flex items-start gap-2.5 leading-relaxed"
            >
              <ShieldCheck className="w-4 h-4 text-[#388e3c] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* Sign In / Sign Up Tabs */}
          <div
            role="tablist"
            aria-label="Account mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#f5f7f5] border border-[#e2e8e2]"
          >
            <button
              type="button"
              id="account-tab-signin"
              role="tab"
              aria-selected={activeTab === 'signin'}
              aria-controls="account-panel"
              onClick={() => switchTab('signin')}
              className={`h-10 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] ${
                activeTab === 'signin'
                  ? 'bg-[#1b5e20] text-white shadow-xs'
                  : 'text-[#4a554a] hover:text-[#1b5e20]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              id="account-tab-signup"
              role="tab"
              aria-selected={activeTab === 'signup'}
              aria-controls="account-panel"
              onClick={() => switchTab('signup')}
              className={`h-10 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] ${
                activeTab === 'signup'
                  ? 'bg-[#1b5e20] text-white shadow-xs'
                  : 'text-[#4a554a] hover:text-[#1b5e20]'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Preview Form (Strictly Non-Authenticating) */}
          <div
            id="account-panel"
            role="tabpanel"
            aria-labelledby={activeTab === 'signin' ? 'account-tab-signin' : 'account-tab-signup'}
            className="space-y-4"
          >
            <form onSubmit={handleSubmit} noValidate autoComplete="off" className="space-y-4">
              <div>
                <label
                  htmlFor="customer-account-email"
                  className="text-xs font-bold text-[#171c18] block mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#717a6d] absolute left-3 top-3 pointer-events-none" />
                  <input
                    id="customer-account-email"
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] text-xs sm:text-sm text-[#171c18] placeholder:text-[#717a6d]/80 focus:outline-none focus:border-[#1b5e20] focus:bg-white focus:ring-2 focus:ring-[#e8f5e9] transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="customer-account-password"
                    className="text-xs font-bold text-[#171c18]"
                  >
                    Password
                  </label>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                    Coming Soon
                  </span>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#717a6d] absolute left-3 top-3 pointer-events-none" />
                  <input
                    id="customer-account-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={activeTab === 'signin' ? 'Enter password' : 'Create a password'}
                    className="w-full h-10 pl-9 pr-10 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] text-xs sm:text-sm text-[#171c18] placeholder:text-[#717a6d]/80 focus:outline-none focus:border-[#1b5e20] focus:bg-white focus:ring-2 focus:ring-[#e8f5e9] transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1.5 p-1.5 rounded-md text-[#717a6d] hover:text-[#1b5e20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {activeTab === 'signup' && (
                <div>
                  <label
                    htmlFor="customer-account-confirm-password"
                    className="text-xs font-bold text-[#171c18] block mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#717a6d] absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="customer-account-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="off"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm your password"
                      className="w-full h-10 pl-9 pr-10 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] text-xs sm:text-sm text-[#171c18] placeholder:text-[#717a6d]/80 focus:outline-none focus:border-[#1b5e20] focus:bg-white focus:ring-2 focus:ring-[#e8f5e9] transition-all"
                    />
                    <button
                      type="button"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2 top-1.5 p-1.5 rounded-md text-[#717a6d] hover:text-[#1b5e20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20]"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-2"
              >
                <User className="w-4 h-4 shrink-0" />
                <span>{activeTab === 'signin' ? 'Sign In' : 'Sign Up'}</span>
                <span className="text-[10px] font-semibold normal-case bg-white/15 px-2 py-0.5 rounded-full">
                  Coming Soon
                </span>
              </button>
            </form>

            {/* Divider */}
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-[#e2e8e2]" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-[#717a6d]">
                  Or
                </span>
              </div>
            </div>

            {/* Google Preview Button (Strictly Non-Authenticating) */}
            <button
              type="button"
              onClick={() => triggerComingSoon('Continue with Google')}
              className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#f5f7f5] border border-[#e2e8e2] hover:border-[#81c784] text-[#171c18] text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b5e20] focus-visible:ring-offset-2"
            >
              <Globe className="w-4 h-4 text-[#1b5e20] shrink-0" />
              <span>Continue with Google</span>
              <span className="text-[10px] font-bold text-[#388e3c] bg-[#e8f5e9] px-2 py-0.5 rounded-full">
                Soon
              </span>
            </button>
          </div>

          {/* Guest Checkout Reassurance */}
          <div className="pt-4 border-t border-[#e2e8e2] text-center space-y-3">
            <p className="text-xs text-[#4a554a] leading-relaxed">
              No account needed to shop! Guest checkout and direct WhatsApp ordering continue to
              work normally.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/shop"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e8f5e9] hover:bg-[#c8e6c9] text-[#1b5e20] text-xs font-bold transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Browse Products</span>
              </Link>
              <Link
                href="/cart"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#e2e8e2] hover:border-[#1b5e20] text-[#171c18] hover:text-[#1b5e20] text-xs font-bold transition-colors"
              >
                <span>View Cart</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
