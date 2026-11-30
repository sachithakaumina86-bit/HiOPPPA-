'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { COMPANY_INFO } from '@/lib/catalog';

export default function ForgotPasswordPage() {
  return (
    <div className="bg-[#f0f5ee] min-h-[75vh] py-14 px-4 flex items-center justify-center">
      <div className="max-w-md w-full bg-white border border-[#e2e8e2] rounded-2xl p-8 shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
          <KeyRound className="w-6 h-6" />
        </div>

        <div>
          <h1 className="text-2xl font-extrabold text-[#171c18]">Account &amp; Password Help</h1>
          <p className="text-xs text-[#4a554a] mt-1.5 leading-relaxed">
            HI OPPA uses verified <strong>Google Sign-In</strong> via Firebase Authentication, so
            there is no separate store password to forget.
          </p>
        </div>

        <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 space-y-2 text-xs text-[#4a554a]">
          <p className="font-bold text-[#171c18]">How to recover access:</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>If you cannot access your Google account, use Google Account Recovery.</li>
            <li>
              If store administrators enable Email/Password authentication in Firebase Console,
              password reset emails are automatically handled by Firebase Auth.
            </li>
            <li>
              Need help locating a guest order? Reach out to our Colombo support desk with your Order
              ID.
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/login"
            className="flex-1 py-2.5 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider text-center transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </Link>
          <Link
            href="/contact"
            className="flex-1 py-2.5 px-4 rounded-lg border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20] text-xs font-bold uppercase tracking-wider text-center transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Support</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#717a6d] pt-2 border-t border-[#e2e8e2]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>{COMPANY_INFO.legalEntity}</span>
        </div>
      </div>
    </div>
  );
}
