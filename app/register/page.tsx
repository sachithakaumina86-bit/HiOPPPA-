'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Info, ShieldCheck, UserPlus } from 'lucide-react';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import { useStore } from '@/components/StoreContext';

export default function RegisterPage() {
  const { user, authReady, signInWithGoogle } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authReady && user) {
      router.replace('/account');
    }
  }, [authReady, router, user]);

  const handleRegisterWithGoogle = async () => {
    setBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        router.push('/account/profile');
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
          <h1 className="text-2xl font-extrabold text-[#171c18]">Create HI OPPA Account</h1>
          <p className="text-xs text-[#4a554a] leading-relaxed">
            Register in seconds with Google to unlock synced carts across devices, islandwide
            saved addresses, and order tracking.
          </p>
        </div>

        <ul className="space-y-2 text-xs text-[#171c18] bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4">
          <li className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1b5e20] shrink-0" />
            <span>Instant profile creation backed by Firebase Authentication</span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1b5e20] shrink-0" />
            <span>Auto-merges your current guest shopping bag &amp; wishlist</span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1b5e20] shrink-0" />
            <span>Save default Colombo or outstation Sri Lankan addresses</span>
          </li>
        </ul>

        <button
          type="button"
          disabled={busy}
          onClick={handleRegisterWithGoogle}
          className="w-full py-3.5 px-4 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-sm transition-colors flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60"
        >
          <UserPlus className="w-4 h-4" />
          <span>{busy ? 'Creating Account...' : 'Create Account with Google'}</span>
        </button>

        <div className="bg-[#f0f5ee] border border-[#e2e8e2] rounded-xl p-3.5 text-[11px] text-[#4a554a] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#388e3c] shrink-0 mt-0.5" />
          <span>
            Email &amp; password sign-up is disabled by default in this storefront’s Firebase
            configuration and can be turned on anytime in Firebase Console &rarr; Authentication.
          </span>
        </div>

        <div className="text-center text-xs pt-2 border-t border-[#e2e8e2]">
          <span className="text-[#4a554a]">Already registered? </span>
          <Link href="/login" className="font-bold text-[#1b5e20] hover:underline">
            Sign in here
          </Link>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-[#717a6d]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>{COMPANY_INFO.legalEntity}</span>
        </div>
      </div>
    </div>
  );
}
