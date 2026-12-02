'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { authReady, user, isAuthorizedOwner, logout, authError } = useAdminAuth();

  useEffect(() => {
    if (authReady && !user) {
      router.replace('/admin/login');
    }
  }, [authReady, router, user]);

  if (!authReady || !user) {
    return (
      <div className="min-h-screen bg-[#f5f7f5] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-11 h-11 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mb-4" />
        <p className="text-sm font-bold text-[#1b5e20]">Verifying Owner Admin session...</p>
      </div>
    );
  }

  if (!isAuthorizedOwner) {
    return (
      <div className="min-h-screen bg-[#f5f7f5] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#e2e8e2] shadow-sm p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#ffdad6]/50 text-[#ba1a1a] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#171c18]">
              Owner Authorization Required
            </h1>
            <p className="text-sm text-[#4a554a] mt-2 leading-relaxed">
              {authError ||
                `Signed in as "${user.email || 'unknown account'}", which does not have Owner access to the HI OPPA Website CMS.`}
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace('/admin/login');
              }}
              className="w-full py-2.5 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out &amp; Switch Account</span>
            </button>
            <Link
              href="/dashboard-selection"
              className="w-full py-2.5 px-4 rounded-lg border border-[#e2e8e2] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Workspace Selection</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
