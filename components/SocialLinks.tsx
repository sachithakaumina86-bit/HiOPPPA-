'use client';

import React from 'react';
import { Globe } from 'lucide-react';
import { FaFacebookF, FaInstagram, FaTiktok, FaYoutube } from 'react-icons/fa';
import { isSafeHref } from '@/lib/security';
import { useCms } from './CmsContext';

function renderSocialLogo(platform: string) {
  switch (platform) {
    case 'facebook':
      return <FaFacebookF className="w-4 h-4" aria-hidden="true" />;
    case 'instagram':
      return <FaInstagram className="w-4 h-4" aria-hidden="true" />;
    case 'tiktok':
      return <FaTiktok className="w-4 h-4" aria-hidden="true" />;
    case 'youtube':
      return <FaYoutube className="w-4 h-4" aria-hidden="true" />;
    default:
      return <Globe className="w-4 h-4" aria-hidden="true" />;
  }
}

export function SocialLinks({
  variant = 'dark',
  className = '',
}: {
  variant?: 'dark' | 'light';
  className?: string;
}) {
  const { socialLinks } = useCms();

  const safeLinks = socialLinks.filter(
    (item) => isSafeHref(item.url) && /^https?:\/\//i.test(item.url.trim())
  );

  if (safeLinks.length === 0) return null;

  return (
    <div
      className={`flex items-center gap-2.5 ${className}`}
      role="group"
      aria-label="Social media channels"
    >
      {safeLinks.map((item) => (
        <a
          key={item.id}
          href={item.url.trim()}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`HI OPPA on ${item.label}`}
          title={item.label}
          className={
            variant === 'dark'
              ? 'w-9 h-9 rounded-full bg-white/10 hover:bg-[#4caf50] border border-white/20 hover:border-[#94f990] text-white hover:text-[#002204] flex items-center justify-center transition-all shadow-xs'
              : 'w-9 h-9 rounded-full bg-[#f0f5ee] hover:bg-[#1b5e20] border border-[#e2e8e2] hover:border-[#1b5e20] text-[#1b5e20] hover:text-white flex items-center justify-center transition-all shadow-xs'
          }
        >
          {renderSocialLogo(item.platform)}
        </a>
      ))}
    </div>
  );
}
