'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Eye, MessageCircle, Phone, Wrench } from 'lucide-react';
import { AdminAuthProvider, useAdminAuth } from '@/lib/admin-auth';
import { toTelHref } from '@/lib/cms-service';
import { isSafeAssetUrl, toSafeHref } from '@/lib/security';
import { CartDrawer } from './CartDrawer';
import { CmsProvider, useCms } from './CmsContext';
import { FestiveSeasonOverlay } from './FestiveSeasonOverlay';
import { Footer } from './Footer';
import { Header } from './Header';
import { QuickViewModal } from './QuickViewModal';
import { StoreProvider } from './StoreContext';

function DynamicHeadSync() {
  const { websiteSettings, seoSettings, previewMode } = useCms();
  const pathname = usePathname();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (
      pathname.startsWith('/admin') ||
      pathname.startsWith('/owner') ||
      pathname.startsWith('/director') ||
      pathname.startsWith('/web') ||
      pathname.startsWith('/Management') ||
      pathname.startsWith('/management') ||
      pathname.startsWith('/dashboard-selection')
    ) {
      return;
    }

    let title = seoSettings.defaultMetaTitle;
    let description = seoSettings.defaultMetaDescription;

    if (pathname === '/' && seoSettings.pageOverrides?.home) {
      title = seoSettings.pageOverrides.home.title || title;
      description = seoSettings.pageOverrides.home.description || description;
    } else if (pathname === '/shop' && seoSettings.pageOverrides?.shop) {
      title = seoSettings.pageOverrides.shop.title || title;
      description = seoSettings.pageOverrides.shop.description || description;
    } else if (pathname === '/about' && seoSettings.pageOverrides?.about) {
      title = seoSettings.pageOverrides.about.title || title;
      description = seoSettings.pageOverrides.about.description || description;
    } else if (pathname === '/contact' && seoSettings.pageOverrides?.contact) {
      title = seoSettings.pageOverrides.contact.title || title;
      description = seoSettings.pageOverrides.contact.description || description;
    }

    if (previewMode) {
      title = `[Preview] ${title}`;
    }

    if (title && pathname === '/') {
      document.title = title;
    }

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && description && pathname === '/') {
      metaDesc.setAttribute('content', description);
    }

    if (websiteSettings.faviconUrl && isSafeAssetUrl(websiteSettings.faviconUrl)) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = websiteSettings.faviconUrl;
    }
  }, [pathname, previewMode, seoSettings, websiteSettings.faviconUrl]);

  // Inject Google Analytics 4 only when a valid G- measurement ID is configured in Website Settings
  useEffect(() => {
    const gaId = websiteSettings.gaMeasurementId?.trim();
    if (!gaId || !/^G-[A-Z0-9]{6,16}$/i.test(gaId) || typeof document === 'undefined') {
      return;
    }
    const existingScript = document.getElementById('hi-oppa-ga4-script');
    if (existingScript) return;
    const s = document.createElement('script');
    s.id = 'hi-oppa-ga4-script';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(s);

    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag(...args: unknown[]) {
      w.dataLayer?.push(args);
    };
    w.gtag('js', new Date());
    w.gtag('config', gaId);
  }, [websiteSettings.gaMeasurementId]);

  return null;
}

function ShellBody({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { websiteSettings, contactSettings, resolvedContactNumbers, previewMode } = useCms();
  const { isAuthorizedOwner } = useAdminAuth();

  const isInternalWorkspace =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/owner') ||
    pathname.startsWith('/director') ||
    pathname.startsWith('/web') ||
    pathname.startsWith('/Management') ||
    pathname.startsWith('/management') ||
    pathname.startsWith('/dashboard-selection');

  const isStandaloneAccountPage = pathname === '/account' || pathname.startsWith('/account/');

  if (isInternalWorkspace || isStandaloneAccountPage) {
    return <main className="min-h-screen">{children}</main>;
  }

  const isMaintenanceBlocked =
    websiteSettings.sitePublished === false && !isAuthorizedOwner && !previewMode;

  if (isMaintenanceBlocked) {
    const waHref = `https://wa.me/${(contactSettings.whatsappNumber || '94770847071').replace(/[^\d]/g, '')}`;
    const phoneLines = resolvedContactNumbers.filter(
      (entry) => entry.type === 'phone' || entry.type === 'both'
    );
    return (
      <div className="min-h-screen bg-[#f5f7f5] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white rounded-3xl border border-[#e2e8e2] p-8 text-center shadow-sm space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto">
            <Wrench className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#171c18]">
            {websiteSettings.websiteName} Storefront Update
          </h1>
          <p className="text-sm text-[#4a554a] leading-relaxed">
            {websiteSettings.maintenanceMessage ||
              'Our storefront is currently undergoing scheduled catalog updates. Please check back shortly.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {phoneLines.map((entry) => (
              <a
                key={entry.id}
                href={toSafeHref(toTelHref(entry.number), '/contact')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white border border-[#e2e8e2] hover:border-[#1b5e20] text-[#171c18] text-xs font-bold uppercase tracking-wider transition-colors"
              >
                <Phone className="w-4 h-4 text-[#1b5e20]" />
                <span>
                  {entry.label}: {entry.number}
                </span>
              </a>
            ))}
            <a
              href={toSafeHref(waHref, '/contact')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp: {contactSettings.whatsappDisplay}</span>
            </a>
            <Link
              href="/dashboard-selection"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#e2e8e2] hover:border-[#1b5e20] text-[#171c18] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Management Access
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {previewMode && (
        <div className="bg-[#171c18] text-white text-xs py-2 px-4 flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-semibold text-[#94f990]">
            <Eye className="w-4 h-4" />
            CMS Preview Mode Active — Showing draft &amp; unpublished updates visible only to Owner
          </span>
          <div className="flex items-center gap-3">
            <Link href="/admin" className="underline font-bold hover:text-[#94f990]">
              Return to Website Dashboard
            </Link>
            <Link href={pathname || '/'} className="text-white/80 hover:text-white">
              Exit Preview
            </Link>
          </div>
        </div>
      )}
      <FestiveSeasonOverlay />
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
      <CartDrawer />
      <QuickViewModal />
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AdminAuthProvider>
      <CmsProvider>
        <StoreProvider>
          <DynamicHeadSync />
          <ShellBody>{children}</ShellBody>
        </StoreProvider>
      </CmsProvider>
    </AdminAuthProvider>
  );
}
