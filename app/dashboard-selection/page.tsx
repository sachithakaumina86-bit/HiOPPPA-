'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { useCms } from '@/components/CmsContext';

interface ComingSoonModalState {
  open: boolean;
  title: string;
  message: string;
}

export default function DashboardSelectionPage() {
  const router = useRouter();
  const { authReady, isAuthorizedOwner } = useAdminAuth();
  const { websiteSettings, footerSettings } = useCms();
  const [modal, setModal] = useState<ComingSoonModalState>({
    open: false,
    title: '',
    message: '',
  });

  const handleOpenWebsiteDashboard = () => {
    if (authReady && isAuthorizedOwner) {
      router.push('/admin');
    } else {
      router.push('/admin/login');
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7f5] flex flex-col">
      {/* Subtle Top Bar */}
      <header className="bg-white border-b border-[#e2e8e2] px-4 md:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-full bg-[#e8f5e9] border border-[#388e3c]/40 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={websiteSettings.logoUrl}
                alt={`${websiteSettings.websiteName} Logo`}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="text-base font-extrabold text-[#1b5e20] tracking-tight block leading-none">
                {websiteSettings.websiteName}
              </span>
              <span className="text-[11px] font-semibold text-[#4a554a]">
                {footerSettings.legalEntity}
              </span>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#e2e8e2] bg-[#f5f7f5] hover:border-[#1b5e20] hover:text-[#1b5e20] text-xs font-bold text-[#171c18] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </Link>
        </div>
      </header>

      {/* Main Gateway Workspace Cards */}
      <div className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-12 md:py-16 flex flex-col justify-center">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 bg-[#e8f5e9] text-[#1b5e20] px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider border border-[#a5d6a7] mb-4">
            <ShieldCheck className="w-4 h-4 text-[#388e3c]" />
            <span>HI OPPA Internal Workspaces</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-[#171c18] tracking-tight">
            Welcome to HI OPPA Management
          </h1>
          <p className="text-sm md:text-base text-[#4a554a] mt-3">
            Select a workspace to continue.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {/* Card 01: Website Dashboard (Available) */}
          <div
            onClick={handleOpenWebsiteDashboard}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenWebsiteDashboard();
              }
            }}
            className="group cursor-pointer bg-white rounded-2xl border-2 border-[#388e3c] hover:border-[#1b5e20] p-7 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-13 h-13 rounded-2xl bg-[#1b5e20] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Globe className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Available</span>
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                Workspace 01
              </span>
              <h2 className="text-xl font-extrabold text-[#171c18] mt-1 group-hover:text-[#1b5e20] transition-colors">
                Website Dashboard
              </h2>
              <p className="text-xs md:text-sm text-[#4a554a] mt-3 leading-relaxed">
                Manage the HI OPPA online store, products, categories, brands, collections, offers,
                homepage content, contact information, social media links, and website settings.
              </p>
            </div>

            <div className="mt-8 pt-5 border-t border-[#e2e8e2]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenWebsiteDashboard();
                }}
                className="w-full h-11 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <span>Manage Website</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>

          {/* Card 02: Owner Dashboard (Coming Soon) */}
          <div
            onClick={() =>
              setModal({
                open: true,
                title: 'Owner Dashboard',
                message:
                  'Owner Dashboard is currently under development and will be available in a future update.',
              })
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setModal({
                  open: true,
                  title: 'Owner Dashboard',
                  message:
                    'Owner Dashboard is currently under development and will be available in a future update.',
                });
              }
            }}
            className="group cursor-pointer bg-white rounded-2xl border border-[#e2e8e2] hover:border-[#81c784] p-7 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-13 h-13 rounded-2xl bg-[#f0f5ee] text-[#388e3c] border border-[#e2e8e2] flex items-center justify-center">
                  <Building2 className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#f5f7f5] text-[#4a554a] border border-[#e2e8e2] text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full">
                  <Clock className="w-3.5 h-3.5 text-[#717a6d]" />
                  <span>Coming Soon</span>
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-[#717a6d]">
                Workspace 02
              </span>
              <h2 className="text-xl font-extrabold text-[#171c18] mt-1">Owner Dashboard</h2>
              <p className="text-xs md:text-sm text-[#4a554a] mt-3 leading-relaxed">
                Manage overall business operations, sales performance, financial information,
                inventory, reports, business activities, and company-wide management functions.
              </p>
            </div>

            <div className="mt-8 pt-5 border-t border-[#e2e8e2]">
              <button
                type="button"
                className="w-full h-11 rounded-xl bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#4a554a] hover:text-[#1b5e20] border border-[#e2e8e2] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <span>Open Owner Dashboard</span>
              </button>
            </div>
          </div>

          {/* Card 03: Director Dashboard (Coming Soon) */}
          <div
            onClick={() =>
              setModal({
                open: true,
                title: 'Director Dashboard',
                message:
                  'Director Dashboard is currently under development and will be available in a future update.',
              })
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setModal({
                  open: true,
                  title: 'Director Dashboard',
                  message:
                    'Director Dashboard is currently under development and will be available in a future update.',
                });
              }
            }}
            className="group cursor-pointer bg-white rounded-2xl border border-[#e2e8e2] hover:border-[#81c784] p-7 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col justify-between md:col-span-2 lg:col-span-1"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-13 h-13 rounded-2xl bg-[#f0f5ee] text-[#388e3c] border border-[#e2e8e2] flex items-center justify-center">
                  <Briefcase className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#f5f7f5] text-[#4a554a] border border-[#e2e8e2] text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full">
                  <Clock className="w-3.5 h-3.5 text-[#717a6d]" />
                  <span>Coming Soon</span>
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-[#717a6d]">
                Workspace 03
              </span>
              <h2 className="text-xl font-extrabold text-[#171c18] mt-1">Director Dashboard</h2>
              <p className="text-xs md:text-sm text-[#4a554a] mt-3 leading-relaxed">
                Manage daily business operations, products, orders, inventory activities, suppliers,
                purchasing, customer operations, and operational performance.
              </p>
            </div>

            <div className="mt-8 pt-5 border-t border-[#e2e8e2]">
              <button
                type="button"
                className="w-full h-11 rounded-xl bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#4a554a] hover:text-[#1b5e20] border border-[#e2e8e2] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <span>Open Director Dashboard</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Coming Soon Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setModal((prev) => ({ ...prev, open: false }))}
          />
          <div className="relative z-10 max-w-md w-full bg-white rounded-2xl border border-[#e2e8e2] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                    Coming Soon
                  </span>
                  <h3 className="text-lg font-extrabold text-[#171c18]">{modal.title}</h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModal((prev) => ({ ...prev, open: false }))}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#4a554a] leading-relaxed">{modal.message}</p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModal((prev) => ({ ...prev, open: false }))}
                className="px-4 py-2 rounded-lg border border-[#e2e8e2] text-xs font-bold text-[#171c18] hover:bg-[#f5f7f5]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setModal((prev) => ({ ...prev, open: false }));
                  handleOpenWebsiteDashboard();
                }}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
              >
                Open Website Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
