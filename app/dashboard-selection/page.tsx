'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { useCms } from '@/components/CmsContext';

export default function DashboardSelectionPage() {
  const router = useRouter();
  const { authReady, isAuthorizedOwner, isAuthorizedDirector } = useAdminAuth();
  const { websiteSettings, footerSettings } = useCms();

  const handleOpenWebsiteDashboard = () => {
    if (authReady && isAuthorizedOwner) {
      router.push('/admin');
    } else {
      router.push('/admin/login');
    }
  };

  const handleOpenOwnerDashboard = () => {
    if (authReady && isAuthorizedOwner) {
      router.push('/owner');
    } else {
      router.push('/owner/login');
    }
  };

  const handleOpenDirectorDashboard = () => {
    if (authReady && isAuthorizedDirector) {
      router.push('/director');
    } else {
      router.push('/director/login');
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7f5] flex flex-col">
      {/* Subtle Top Bar */}
      <header className="bg-white border-b border-[#e2e8e2] px-4 md:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3.5 group">
            <div className="h-11 sm:h-12 flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
                alt={`${websiteSettings.websiteName} Logo`}
                className="h-full w-auto max-w-[140px] object-contain transition-transform group-hover:scale-105"
              />
            </div>
            <div className="border-l border-[#e2e8e2] pl-3.5">
              <span className="text-base font-extrabold text-[#1b5e20] tracking-tight block leading-none">
                {websiteSettings.websiteName}
              </span>
              <span className="text-[11px] font-semibold text-[#4a554a] block mt-0.5">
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
          {/* Card 01: Website Dashboard (Owner) */}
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
                  <span>Owner Access</span>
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

          {/* Card 02: Owner Dashboard (Owner) */}
          <div
            onClick={handleOpenOwnerDashboard}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenOwnerDashboard();
              }
            }}
            className="group cursor-pointer bg-white rounded-2xl border-2 border-[#a5d6a7] hover:border-[#1b5e20] p-7 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-13 h-13 rounded-2xl bg-[#1b5e20] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Building2 className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Owner Access</span>
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                Workspace 02
              </span>
              <h2 className="text-xl font-extrabold text-[#171c18] mt-1 group-hover:text-[#1b5e20] transition-colors">
                Owner Dashboard
              </h2>
              <p className="text-xs md:text-sm text-[#4a554a] mt-3 leading-relaxed">
                Full business control across orders, warehouse inventory, finance &amp; expenses,
                Director access management, business settings, and complete audit logs.
              </p>
            </div>

            <div className="mt-8 pt-5 border-t border-[#e2e8e2]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenOwnerDashboard();
                }}
                className="w-full h-11 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <span>Enter Owner Dashboard</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>

          {/* Card 03: Director Dashboard (Director) */}
          <div
            onClick={handleOpenDirectorDashboard}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenDirectorDashboard();
              }
            }}
            className="group cursor-pointer bg-white rounded-2xl border-2 border-[#a5d6a7] hover:border-[#1b5e20] p-7 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between md:col-span-2 lg:col-span-1"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-13 h-13 rounded-2xl bg-[#388e3c] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Briefcase className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#e8f5e9] text-[#1b5e20] border border-[#81c784] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#388e3c]" />
                  <span>Director Access</span>
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                Workspace 03
              </span>
              <h2 className="text-xl font-extrabold text-[#171c18] mt-1 group-hover:text-[#1b5e20] transition-colors">
                Director Dashboard
              </h2>
              <p className="text-xs md:text-sm text-[#4a554a] mt-3 leading-relaxed">
                Dedicated business operations workspace for orders, inventory, suppliers, inbound
                purchase orders, returns, and role-permitted store management.
              </p>
            </div>

            <div className="mt-8 pt-5 border-t border-[#e2e8e2]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenDirectorDashboard();
                }}
                className="w-full h-11 rounded-xl bg-[#388e3c] hover:bg-[#1b5e20] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <span>Enter Director Dashboard</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
