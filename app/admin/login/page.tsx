'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { useCms } from '@/components/CmsContext';

export default function AdminLoginPage() {
  const router = useRouter();
  const {
    authReady,
    user,
    isAuthorizedOwner,
    authError,
    clearAuthError,
    signInWithEmail,
    signInWithGoogle,
    sendResetEmail,
  } = useAdminAuth();
  const { websiteSettings } = useCms();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (authReady && user && isAuthorizedOwner) {
      router.replace('/admin');
    }
  }, [authReady, isAuthorizedOwner, router, user]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    clearAuthError();
    try {
      if (resetMode) {
        const ok = await sendResetEmail(email.trim());
        if (ok) {
          setResetSent(true);
        }
      } else {
        const ok = await signInWithEmail(email.trim(), password);
        if (ok) {
          router.replace('/admin');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    clearAuthError();
    try {
      const ok = await signInWithGoogle();
      if (ok) {
        router.replace('/admin');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7f5] flex flex-col justify-between py-10 px-4">
      <div className="max-w-md w-full mx-auto">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/dashboard-selection"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1b5e20] hover:text-[#388e3c]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Workspace Selection</span>
          </Link>
          <Link
            href="/"
            className="text-xs font-semibold text-[#4a554a] hover:text-[#1b5e20]"
          >
            View Storefront
          </Link>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-sm p-8 space-y-6">
          <div className="text-center space-y-3">
            <img
              src={websiteSettings.logoUrl || '/assets/aistudio/logo.png'}
              alt={websiteSettings.websiteName || 'HI OPPA'}
              className="h-11 w-auto mx-auto object-contain"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Owner-Only CMS Access</span>
            </div>
            <h1 className="text-2xl font-extrabold text-[#171c18] tracking-tight">
              {resetMode ? 'Reset Owner Password' : 'Website Dashboard Sign In'}
            </h1>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              {resetMode
                ? 'Enter your authorized Owner email address to receive a Firebase password reset link.'
                : 'Sign in with your authorized HI OPPA Owner credentials to manage storefront content and products.'}
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#f5c2c7] text-xs font-semibold text-[#93000a] leading-relaxed">
              {authError}
            </div>
          )}

          {resetSent && resetMode && (
            <div className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Password reset email sent. Check your inbox and return to sign in.</span>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-[#171c18] block mb-1.5">
                Owner Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#717a6d] absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter authorized owner email"
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                />
              </div>
            </div>

            {!resetMode && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#171c18]">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthError();
                      setResetSent(false);
                      setResetMode(true);
                    }}
                    className="text-[11px] font-bold text-[#388e3c] hover:text-[#1b5e20]"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#717a6d] absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {busy
                  ? 'Authenticating...'
                  : resetMode
                  ? 'Send Password Reset Link'
                  : 'Sign In to Website Dashboard'}
              </span>
            </button>

            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setResetSent(false);
                  setResetMode(false);
                }}
                className="w-full text-center text-xs font-bold text-[#388e3c] hover:underline"
              >
                Return to Email &amp; Password Sign In
              </button>
            )}
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#e6ebe6]" />
            <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-widest text-[#717a6d]">
              Or Single Sign-On
            </span>
            <div className="flex-grow border-t border-[#e6ebe6]" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full h-11 rounded-lg border-2 border-[#e6ebe6] hover:border-[#1b5e20] bg-white hover:bg-[#f5f7f5] text-[#171c18] text-xs font-bold tracking-wide transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 text-[#1b5e20]" />
            <span>Continue with Authorized Google Account</span>
          </button>

          <p className="text-[11px] text-[#4a554a] text-center leading-relaxed pt-2 border-t border-[#e6ebe6]">
            Restricted internal management portal for HANGUK ECO TRADE LANKA (PVT) LIMITED.
            Public account registration is disabled.
          </p>
        </div>
      </div>

      <div className="text-center text-[11px] text-[#717a6d] mt-8">
        &copy; {new Date().getFullYear()} HI OPPA &bull; HANGUK ECO TRADE LANKA (PVT) LIMITED
      </div>
    </div>
  );
}
