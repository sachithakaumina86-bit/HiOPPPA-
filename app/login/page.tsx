'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Info, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import { useStore } from '@/components/StoreContext';

function LoginContent() {
  const { user, authReady, signInWithGoogle } = useStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/account';
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authReady && user) {
      router.replace(redirectTarget);
    }
  }, [authReady, redirectTarget, router, user]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        router.push(redirectTarget);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[#f0f5ee] min-h-[78vh] py-14 px-4 flex items-center justify-center">
      <div className="max-w-md w-full bg-white border border-[#e2e8e2] rounded-2xl p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <img
              src={ASSETS.hiOppaLogo}
              alt="HI OPPA Official Logo"
              className="h-12 w-auto object-contain"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest bg-[#e8f5e9] text-[#1b5e20] px-2.5 py-1 rounded">
            <Sparkles className="w-3 h-3" />
            <span>HI OPPA Customer Portal</span>
          </span>
          <h1 className="text-2xl font-extrabold text-[#171c18]">Sign In to Your Account</h1>
          <p className="text-xs text-[#4a554a] leading-relaxed">
            Access your saved Sri Lankan delivery addresses, real-time Firestore order history, and
            synced cart &amp; wishlist.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="w-full py-3.5 px-4 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-sm transition-colors flex items-center justify-center gap-3 shadow-sm disabled:opacity-60"
        >
          <UserCheck className="w-4 h-4" />
          <span>{busy ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
        </button>

        <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 text-xs text-[#4a554a] flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#388e3c] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-[#171c18]">Primary Authentication Method</p>
            <p className="leading-relaxed">
              Google Sign-In is enabled via Firebase Authentication so your cart, wishlist, and
              orders sync securely with verified email identity. Email/password authentication can
              also be enabled in the Firebase Console if desired.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs pt-2 border-t border-[#e2e8e2]">
          <Link href="/register" className="font-semibold text-[#1b5e20] hover:underline">
            New customer? Create account
          </Link>
          <Link href="/forgot-password" className="text-[#4a554a] hover:text-[#1b5e20]">
            Account help
          </Link>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-[#717a6d]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>Operated by {COMPANY_INFO.legalEntity}</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center text-xs text-[#4a554a]">
          Loading HI OPPA sign-in...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
