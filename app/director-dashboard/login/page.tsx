'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LegacyDirectorLoginRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/director/login');
  }, [router]);

  return (
    <div className="min-h-screen bg-[#f5f7f5] flex items-center justify-center">
      <div className="w-9 h-9 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin" />
    </div>
  );
}
