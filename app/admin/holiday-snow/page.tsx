'use client';

import React from 'react';
import { Snowflake } from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { HolidaySnowControls } from '@/components/admin/HolidaySnowControls';

function HolidaySnowPageContent() {
  return (
    <AdminShell
      title="Holiday Snow & Seasonal Controls"
      subtitle="Activate festive snowfall across the HI OPPA storefront and adjust snowfall amount and falling speed."
    >
      <div className="space-y-6">
        <HolidaySnowControls showPreview />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 font-extrabold text-[#171c18]">
              <Snowflake className="w-4 h-4 text-[#388e3c]" />
              <span>Storefront Only</span>
            </div>
            <p className="text-[#4a554a] leading-relaxed">
              Snowfall renders smoothly on customer-facing storefront pages while keeping admin,
              owner, and director dashboards distraction-free.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 font-extrabold text-[#171c18]">
              <Snowflake className="w-4 h-4 text-[#388e3c]" />
              <span>Instant Live Sync</span>
            </div>
            <p className="text-[#4a554a] leading-relaxed">
              Toggling Holiday Snow or adjusting intensity and speed updates live connected browser
              sessions immediately via Firestore.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 font-extrabold text-[#171c18]">
              <Snowflake className="w-4 h-4 text-[#388e3c]" />
              <span>Theme Preserved</span>
            </div>
            <p className="text-[#4a554a] leading-relaxed">
              Designed cleanly with HI OPPA&apos;s green palette and non-blocking pointer events so
              shopping, searching, and checkout stay effortless.
            </p>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

export default function AdminHolidaySnowPage() {
  return (
    <AdminGuard>
      <HolidaySnowPageContent />
    </AdminGuard>
  );
}
