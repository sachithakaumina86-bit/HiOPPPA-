'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function DirectorWorkspaceLoginPage() {
  const router = useRouter();
  const {
    authReady,
    user,
    isAuthorizedDirector,
    authError,
    authNotice,
    clearAuthError,
    clearAuthNotice,
    signInWithEmail,
    sendResetEmail,
  } = useAdminAuth();
  const { websiteSettings } = useCms();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (authReady && user && isAuthorizedDirector) {
      router.replace('/director');
    }
  }, [authReady, isAuthorizedDirector, router, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const cleanEmail = email.trim();
    clearAuthError();
    clearAuthNotice();
    setValidationError(null);

    if (!cleanEmail) {
      setValidationError('Please enter your Director email address.');
      return;
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setValidationError('Please enter a valid email address format.');
      return;
    }
    if (!resetMode && !password) {
      setValidationError('Please enter your password.');
      return;
    }

    setBusy(true);
    try {
      if (resetMode) {
        const ok = await sendResetEmail(cleanEmail);
        if (ok) {
          setResetSent(true);
        }
      } else {
        const ok = await signInWithEmail(cleanEmail, password, 'director');
        if (ok) {
          setPassword('');
          setShowPassword(false);
          router.replace('/director');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const displayError = validationError || authError;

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
          <Link href="/" className="text-xs font-semibold text-[#4a554a] hover:text-[#1b5e20]">
            View Storefront
          </Link>
        </div>

        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-sm p-8 space-y-6">
          <div className="text-center space-y-3">
            <img
              src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
              alt={websiteSettings.websiteName || 'HI OPPA'}
              className="h-11 w-auto mx-auto object-contain"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold uppercase tracking-wider">
              <Briefcase className="w-3.5 h-3.5" />
              <span>Director Operations Portal</span>
            </div>
            <h1 className="text-2xl font-extrabold text-[#171c18] tracking-tight">
              {resetMode ? 'Reset Director Password' : 'Director Workspace Sign In'}
            </h1>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              {resetMode
                ? 'Enter your authorized Director email address to receive a Firebase password reset link.'
                : 'Sign in with your Owner-provisioned HI OPPA Director email and password.'}
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#f5c2c7] text-xs font-semibold text-[#93000a] leading-relaxed flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          {(resetSent || authNotice) && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-start gap-2.5 leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {authNotice ||
                  'Password reset email sent. Check your inbox and return to sign in.'}
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="director-ws-email"
                className="text-xs font-bold text-[#171c18] block mb-1.5"
              >
                Director Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#717a6d] absolute left-3 top-3" />
                <input
                  id="director-ws-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="Enter director email"
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                />
              </div>
            </div>

            {!resetMode && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="director-ws-password"
                    className="text-xs font-bold text-[#171c18]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthError();
                      clearAuthNotice();
                      setValidationError(null);
                      setPassword('');
                      setShowPassword(false);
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
                    id="director-ws-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="Enter password"
                    className="w-full h-10 pl-9 pr-10 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#171c18] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 p-1 rounded text-[#717a6d] hover:text-[#1b5e20] focus:outline-none"
                  >
                    {showPassword ? (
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
              disabled={busy}
              className="w-full h-11 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>
                {busy
                  ? resetMode
                    ? 'Sending Reset Link...'
                    : 'Signing In...'
                  : resetMode
                  ? 'Send Password Reset Link'
                  : 'Enter Director Dashboard'}
              </span>
            </button>

            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  clearAuthNotice();
                  setValidationError(null);
                  setResetSent(false);
                  setResetMode(false);
                }}
                className="w-full text-center text-xs font-bold text-[#388e3c] hover:underline"
              >
                Return to Director Sign In
              </button>
            )}
          </form>

          <div className="pt-2 border-t border-[#e6ebe6] space-y-2 text-center">
            <p className="text-[11px] text-[#4a554a] leading-relaxed">
              Restricted internal Director portal. Accounts are provisioned exclusively by the HI OPPA Owner.
            </p>
            <Link
              href="/owner/login"
              className="inline-block text-[11px] font-bold text-[#1b5e20] hover:underline"
            >
              Signing in as Owner? Open Owner Login &rarr;
            </Link>
          </div>
        </div>
      </div>

      <div className="text-center text-[11px] text-[#717a6d] mt-8">
        &copy; {new Date().getFullYear()} HI OPPA &bull; HANGUK ECO TRADE LANKA (PVT) LIMITED
      </div>
    </div>
  );
}
