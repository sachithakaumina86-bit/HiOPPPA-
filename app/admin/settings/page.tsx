'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AdminGuard } from '@/components/admin/AdminGuard';

function AdminSettingsRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/website-settings');
  }, [router]);

  return (
    <div className="min-h-screen bg-[#f5f7f5] flex flex-col items-center justify-center px-4 text-center">
      <div className="w-10 h-10 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mb-3" />
      <p className="text-xs font-bold text-[#1b5e20]">Opening Website Settings...</p>
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <AdminGuard>
      <AdminSettingsRedirect />
    </AdminGuard>
  );
}
