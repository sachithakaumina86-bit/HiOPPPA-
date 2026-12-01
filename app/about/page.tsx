'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  Info,
  Leaf,
  Lock,
  Mail,
  MessageCircle,
  PlaneTakeoff,
  Recycle,
  RotateCcw,
  Scale,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import { SocialLinks } from '@/components/SocialLinks';

type PolicyTab = 'privacy' | 'terms' | 'shipping' | 'returns';

export default function AboutPage() {
  const [activePolicy, setActivePolicy] = useState<PolicyTab>('privacy');

  const policyTabs: { id: PolicyTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'privacy', label: 'Privacy Policy', icon: Lock },
    { id: 'terms', label: 'Terms & Conditions', icon: Scale },
    { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
    { id: 'returns', label: 'Return & Refund Policy', icon: RotateCcw },
  ];

  return (
    <div className="bg-[#f6fbf4] text-[#181d19]">
      {/* Top Visual Hero & Dual Identity Presentation */}
      <section className="bg-[#f0f5ee] py-12 lg:py-16 px-4 lg:px-8 border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto space-y-10">
          {/* Breadcrumb & Tag */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="uppercase tracking-widest text-[#00450d] font-bold bg-[#acf4a4]/40 px-3 py-1 rounded">
              Corporate Profile &amp; Governance
            </span>
            <span className="text-[#c0c9bb]">&bull;</span>
            <span className="text-[#41493e] uppercase font-semibold">
              {COMPANY_INFO.legalEntity}
            </span>
          </div>

          {/* Main Titles + Accreditation Capsule */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8">
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#00450d] tracking-tight leading-tight mb-4">
                ABOUT HI OPPA &amp; <br className="hidden sm:inline" />
                HANGUK ECO TRADE LANKA
              </h1>
              <p className="text-base sm:text-lg text-[#41493e] max-w-3xl leading-relaxed">
                Bringing World-Class Beauty, Lifestyle, and Authentic Korean Favourites to Sri Lanka
                through authorized direct trade routes and ethical curation.
              </p>
            </div>

            <div className="lg:col-span-4 flex lg:justify-end">
              <div className="bg-white p-5 rounded-xl shadow-xs border border-[#e2e8e2] flex items-center gap-4 w-full max-w-sm">
                <div className="w-12 h-12 rounded-full bg-[#91f78e] text-[#00731e] flex items-center justify-center shrink-0">
                  <BadgeCheck className="w-6 h-6" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-[#41493e] uppercase tracking-wider font-bold">
                    Accreditation
                  </span>
                  <span className="text-base text-[#181d19] font-extrabold">
                    100% Direct Seoul Import
                  </span>
                  <span className="text-xs text-[#006e1c] font-semibold">
                    Verified {COMPANY_INFO.registrationNo}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Dual Brand Archival Badge Section */}
          <div className="bg-white rounded-xl p-6 lg:p-10 shadow-xs border border-[#e2e8e2]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Logo 1: Retail Face HI OPPA (Exact Unmodified Official Mark) */}
              <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 bg-[#f0f5ee] rounded-lg h-44 border border-[#e2e8e2]">
                <img
                  src={ASSETS.hiOppaLogo}
                  alt="HI OPPA Official Logo"
                  className="max-h-24 w-auto object-contain"
                />
                <span className="text-[10px] text-[#41493e] uppercase mt-3 tracking-widest font-bold text-center">
                  Retail &amp; Experience Brand
                </span>
              </div>

              {/* Connection Link Motif */}
              <div className="lg:col-span-1 flex flex-col items-center justify-center text-[#006e1c]">
                <div className="w-10 h-10 rounded-full bg-[#ebefe8] flex items-center justify-center">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <span className="text-[10px] text-[#717a6d] uppercase mt-1 font-bold text-center">
                  Operated By
                </span>
              </div>

              {/* Logo 2: Corporate Entity HETL (Exact Unmodified Official Mark) */}
              <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 bg-[#f0f5ee] rounded-lg h-44 border border-[#e2e8e2]">
                <img
                  src={ASSETS.hetlLogo}
                  alt="Hanguk Eco Trade Lanka Official Logo"
                  className="max-h-24 w-auto object-contain"
                />
                <span className="text-[10px] text-[#41493e] uppercase mt-3 tracking-widest font-bold text-center">
                  Incorporated Trade Entity
                </span>
              </div>

              {/* Detailed Clarification Narrative */}
              <div className="lg:col-span-5 lg:pl-4 flex flex-col justify-center space-y-4">
                <div>
                  <div className="flex items-center gap-1.5 text-[#00450d] mb-1">
                    <Store className="w-4 h-4" />
                    <span className="text-xs uppercase font-bold tracking-wider">
                      Front-End Retail Operation
                    </span>
                  </div>
                  <p className="text-sm text-[#181d19] leading-relaxed">
                    <strong className="font-bold text-[#00450d]">HI OPPA</strong> is our vibrant
                    customer-facing retail brand delivering curated international beauty, gourmet
                    snacks, and lifestyle essentials directly to customers islandwide.
                  </p>
                </div>

                <div className="h-px bg-[#dfe4dd] w-full" />

                <div>
                  <div className="flex items-center gap-1.5 text-[#00450d] mb-1">
                    <Building2 className="w-4 h-4" />
                    <span className="text-xs uppercase font-bold tracking-wider">
                      Legal &amp; Supply Chain Infrastructure
                    </span>
                  </div>
                  <p className="text-xs text-[#41493e] leading-relaxed">
                    Operated by{' '}
                    <strong className="text-[#181d19] font-bold">
                      {COMPANY_INFO.legalEntity}
                    </strong>{' '}
                    &mdash; a registered Sri Lankan private limited company committed to quality
                    international commerce, transparent trade ethics, and verified direct imports
                    from South Korea and global hubs.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Narrative: Korea to Colombo */}
      <section className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f6fbf4]">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Visual Curation Grid */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-4">
              <div className="overflow-hidden rounded-xl h-64 bg-white border border-[#e2e8e2] p-5 flex flex-col justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                  Seoul Clinical Standard
                </span>
                <div className="flex-1 flex items-center justify-center overflow-hidden my-2">
                  <img
                    src={ASSETS.medicubeZeroPoreCream}
                    alt="Authentic Korean clinical skincare curation"
                    className="max-h-36 object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-[#171c18]">
                  Direct Dermatological Formulation Integrity
                </span>
              </div>

              <div className="bg-[#00450d] p-6 rounded-xl text-white flex flex-col justify-between h-44">
                <span className="text-[10px] text-[#94f990] uppercase tracking-wider font-bold">
                  Seoul &bull; Busan &bull; Colombo
                </span>
                <p className="text-lg font-bold leading-tight">
                  Direct procurement without unverified middle-tier brokers.
                </p>
                <PlaneTakeoff className="w-7 h-7 text-[#94f990] self-end" />
              </div>
            </div>

            <div className="flex flex-col gap-4 sm:pt-6">
              <div className="bg-[#e5e9e3] p-6 rounded-xl flex flex-col justify-between h-44">
                <span className="text-[10px] text-[#41493e] uppercase tracking-wider font-bold">
                  Quality Assurance
                </span>
                <p className="text-lg text-[#00450d] font-extrabold leading-tight">
                  100% Cold-Chain &amp; Certified Fresh Formulations.
                </p>
                <Leaf className="w-7 h-7 text-[#00450d]" />
              </div>

              <div className="overflow-hidden rounded-xl h-64 bg-white border border-[#e2e8e2] p-5 flex flex-col justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                  Seoul Pantry Import
                </span>
                <div className="flex-1 flex items-center justify-center overflow-hidden my-2">
                  <img
                    src={ASSETS.neoguriSeafood}
                    alt="Authentic Korean Nongshim pantry curation"
                    className="max-h-36 object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-[#171c18]">
                  Colombo Temperature-Controlled Fulfillment
                </span>
              </div>
            </div>
          </div>

          {/* Corporate Text Column */}
          <div className="lg:col-span-6 lg:pl-8">
            <span className="text-xs uppercase tracking-widest text-[#006e1c] font-bold mb-2 block">
              Our Founding Heritage
            </span>
            <h2 className="text-2xl sm:text-3xl text-[#181d19] font-extrabold tracking-tight mb-4">
              Elevating Sri Lanka&apos;s Connection to Authentic Global Curation
            </h2>
            <div className="space-y-4 text-[#41493e] text-sm sm:text-base leading-relaxed">
              <p>
                Founded on the belief that everyday beauty and pantry rituals deserve pure
                formulation integrity, Hanguk Eco Trade Lanka was instituted to eliminate the risks
                of counterfeit cosmetics, degraded parallel imports, and unreliable transit storage.
              </p>
              <p>
                Through HI OPPA, we introduce Sri Lankan consumers to the pinnacle of Seoul beauty
                culture, iconic K-food staples, and refined wellness formulations. Every container
                crossing the Indian Ocean is inspected under rigorous cross-border trade
                compliances, ensuring what touches your skin and kitchen meets high standards.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="bg-[#f0f5ee] p-4 rounded-lg border border-[#e2e8e2]">
                <span className="text-3xl sm:text-4xl text-[#00450d] font-extrabold block mb-1 tabular-nums">
                  25
                </span>
                <span className="text-xs text-[#181d19] font-bold block">Districts Covered</span>
                <span className="text-xs text-[#41493e]">
                  Seamless domestic dispatch within 24–48 hours.
                </span>
              </div>
              <div className="bg-[#f0f5ee] p-4 rounded-lg border border-[#e2e8e2]">
                <span className="text-3xl sm:text-4xl text-[#00450d] font-extrabold block mb-1 tabular-nums">
                  100%
                </span>
                <span className="text-xs text-[#181d19] font-bold block">Batch Verified</span>
                <span className="text-xs text-[#41493e]">
                  Traceable origin invoices straight from Korean brand owners.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Core Institutional Pillars */}
      <section className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f0f5ee] border-t border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs uppercase tracking-widest text-[#006e1c] font-bold">
              Standard of Excellence
            </span>
            <h2 className="text-2xl sm:text-3xl text-[#181d19] font-extrabold mt-1">
              Our Four Institutional Pillars
            </h2>
            <p className="text-sm text-[#41493e] mt-2">
              Guiding principles that steer both our corporate trading operations and retail
              customer relationships.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Globe,
                title: 'Direct Sourcing',
                eyebrow: 'Seoul & Global Hubs',
                body: 'We deal directly with manufacturers and verified export authorities in South Korea and international wellness hubs, bypassing dubious secondary markets.',
                foot: 'Traceable Export Declarations',
              },
              {
                icon: FileText,
                title: '100% Authenticity',
                eyebrow: 'Zero Compromise',
                body: 'Guaranteed genuine products. Every packaging unit features original factory sealings, verified expiration stamps, and official import certification.',
                foot: 'Anti-Counterfeit Verification',
              },
              {
                icon: Truck,
                title: 'Islandwide Care',
                eyebrow: 'All 25 Districts',
                body: 'Partnering with Tier-1 domestic logistics for secure delivery to your doorstep in Colombo, Kandy, Galle, Jaffna, and across the island.',
                foot: 'Live SMS & Order Tracking',
              },
              {
                icon: Recycle,
                title: 'Sustainable Trade',
                eyebrow: 'Eco-Conscious Packaging',
                body: 'True to our name, Hanguk Eco Trade prioritizes biodegradable padding, recycled paper cartons, and botanical-first brands respecting skin and nature.',
                foot: 'FSC Certified Shipping Cartons',
              },
            ].map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="bg-white p-6 rounded-xl border border-[#e2e8e2] shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow"
                >
                  <div>
                    <div className="w-12 h-12 rounded-lg bg-[#ebefe8] flex items-center justify-center text-[#00450d] mb-4">
                      <Icon className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg text-[#181d19] font-bold mb-1">{pillar.title}</h3>
                    <span className="text-[10px] text-[#006e1c] uppercase font-bold tracking-wider block mb-2">
                      {pillar.eyebrow}
                    </span>
                    <p className="text-xs text-[#41493e] leading-relaxed">{pillar.body}</p>
                  </div>
                  <div className="mt-5 pt-3 border-t border-[#e5e9e3] text-[11px] font-semibold text-[#717a6d] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#388e3c]" />
                    <span>{pillar.foot}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Corporate Governance & Sri Lanka Headquarters Card */}
      <section className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f6fbf4]">
        <div className="max-w-[1440px] mx-auto">
          <div className="bg-[#00450d] text-white rounded-2xl p-6 sm:p-10 lg:p-14 relative overflow-hidden shadow-lg">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 relative z-10">
              <div className="lg:col-span-7 flex flex-col justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 bg-white/15 px-3 py-1 rounded text-[11px] font-bold uppercase tracking-wider mb-4">
                    <Building2 className="w-3.5 h-3.5 text-[#94f990]" />
                    <span>Official Registry Data</span>
                  </div>
                  <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-4 leading-tight">
                    Corporate Governance &amp; Sri Lanka Headquarters
                  </h2>
                  <p className="text-sm text-[#e5e9e3] max-w-xl mb-6 leading-relaxed">
                    Operated strictly within the regulatory frameworks of the Registrar of Companies
                    of Sri Lanka and Sri Lanka Customs import guidelines.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Registered Entity
                    </span>
                    <span className="text-base font-extrabold block text-white">
                      {COMPANY_INFO.legalEntity}
                    </span>
                  </div>
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Company Registration No.
                    </span>
                    <span className="text-base font-extrabold block text-[#94f990] font-mono">
                      {COMPANY_INFO.registrationNo}
                    </span>
                    <span className="text-[10px] text-[#c0c9bb]">
                      Stitch Footer Ref: {COMPANY_INFO.secondaryRegRef}
                    </span>
                  </div>
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Registered Head Office
                    </span>
                    <span className="text-sm font-semibold block text-white">
                      {COMPANY_INFO.headquarters}
                    </span>
                  </div>
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Principal Business Activity
                    </span>
                    <span className="text-sm font-semibold block text-white">
                      Direct Import, Wholesale &amp; Retail E-Commerce
                    </span>
                  </div>
                </div>
              </div>

              {/* Liaison & Customer Support Box */}
              <div className="lg:col-span-5 bg-white text-[#181d19] p-6 sm:p-8 rounded-xl shadow-md flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] text-[#00450d] uppercase font-bold tracking-widest">
                      Liaison &amp; Customer Support
                    </span>
                    <span className="text-[10px] font-semibold bg-[#f0f5ee] text-[#388e3c] px-2 py-0.5 rounded">
                      Official Channels
                    </span>
                  </div>
                  <h3 className="text-xl font-extrabold mb-2">Get in Touch with Our Team</h3>
                  <p className="text-xs text-[#41493e] mb-5 leading-relaxed">
                    Whether you need advice on skincare ingredients, order tracking, corporate
                    wholesale inquiries, or import partnerships.
                  </p>

                  <div className="space-y-3">
                    <a
                      href={COMPANY_INFO.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 p-3 rounded-lg bg-[#f0f5ee] hover:bg-[#e5e9e3] transition-colors group"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#006e1c] text-white flex items-center justify-center shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-[#41493e] block">
                          Official WhatsApp Order &amp; Care Desk
                        </span>
                        <span className="text-xs font-bold text-[#181d19] group-hover:text-[#00450d]">
                          {COMPANY_INFO.whatsappDisplay}
                        </span>
                      </div>
                    </a>

                    <a
                      href={`mailto:${COMPANY_INFO.email}`}
                      className="flex items-center gap-3 p-3 rounded-lg bg-[#f0f5ee] hover:bg-[#e5e9e3] transition-colors group"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#00450d] text-white flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-[#41493e] block">
                          Official Email Inquiries
                        </span>
                        <span className="text-xs font-bold text-[#181d19] group-hover:text-[#00450d]">
                          {COMPANY_INFO.email}
                        </span>
                      </div>
                    </a>

                    <div className="flex items-center gap-3 p-3 rounded-lg bg-[#f0f5ee]">
                      <div className="w-10 h-10 rounded-full bg-[#dfe4dd] text-[#181d19] flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-[#41493e] block">
                          Customer Service Desk
                        </span>
                        <span className="text-xs font-bold text-[#181d19]">
                          {COMPANY_INFO.hours}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#ebefe8] flex flex-wrap items-center justify-between gap-3">
                  <SocialLinks variant="light" />
                  <Link
                    href="/contact"
                    className="text-xs font-bold text-[#00450d] hover:underline shrink-0"
                  >
                    Message Us &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Official Consumer Policies (Interactive 4-Tab Section) */}
      <section id="policies" className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f0f5ee] border-t border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <span className="text-xs uppercase tracking-widest text-[#00450d] font-bold">
                Compliance &amp; Governance
              </span>
              <h2 className="text-2xl sm:text-3xl text-[#181d19] font-extrabold mt-1">
                Official Consumer Policies
              </h2>
              <p className="text-xs sm:text-sm text-[#41493e] mt-1">
                Standardized Stitch policy templates marked as configurable placeholders prior to
                legal sign-off.
              </p>
            </div>
            <div className="text-xs text-[#717a6d] font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#006e1c]" />
              <span>Configurable Policy Placeholders &bull; Revised Jan 2026</span>
            </div>
          </div>

          {/* Policy Tab Pill Bar */}
          <div className="bg-white p-1.5 rounded-xl border border-[#e2e8e2] shadow-xs mb-6 flex flex-wrap gap-1.5">
            {policyTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activePolicy === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePolicy(tab.id)}
                  className={`flex-1 min-w-[180px] flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#00450d] text-white shadow-xs'
                      : 'text-[#181d19] hover:bg-[#e5e9e3]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Policy Display Panels */}
          <div className="bg-white rounded-xl p-6 sm:p-10 border border-[#e2e8e2] shadow-xs">
            {activePolicy === 'privacy' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 pb-4 border-b border-[#ebefe8]">
                  <div className="w-10 h-10 rounded-full bg-[#f0f5ee] text-[#00450d] flex items-center justify-center">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-[#181d19]">
                      Data Privacy &amp; Customer Account Protection
                    </h3>
                    <p className="text-xs text-[#41493e]">
                      Administered by {COMPANY_INFO.legalEntity} (Configurable Policy Template).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs sm:text-sm">
                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-[#00450d] mb-2 text-xs">
                      1. Information Collection
                    </h4>
                    <p className="text-[#41493e] leading-relaxed">
                      When transacting through HI OPPA, we collect essential operational records
                      including recipient legal names, Sri Lankan delivery addresses, contact phone
                      numbers, and order audit trails. We never store credit or debit card details.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-[#00450d] mb-2 text-xs">
                      2. Use of Collected Data
                    </h4>
                    <p className="text-[#41493e] leading-relaxed">
                      Data collected is utilized to fulfill orders, facilitate parcel dispatch via
                      Sri Lankan courier partners, and provide customer care support.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-[#00450d] mb-2 text-xs">
                      3. Security &amp; Confidentiality
                    </h4>
                    <p className="text-[#41493e] leading-relaxed">
                      Customer records stored in Firebase Firestore are strictly isolated per
                      authenticated customer account and are never sold or distributed to external
                      marketing entities.
                    </p>
                  </div>
                </div>

                <div className="bg-[#f0f5ee] p-4 rounded-lg flex items-start gap-2.5 text-xs text-[#41493e]">
                  <Info className="w-4 h-4 text-[#006e1c] shrink-0 mt-0.5" />
                  <span>
                    Privacy desk contact: <strong>{COMPANY_INFO.privacyEmail}</strong>
                  </span>
                </div>
              </div>
            )}

            {activePolicy === 'terms' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 pb-4 border-b border-[#ebefe8]">
                  <div className="w-10 h-10 rounded-full bg-[#f0f5ee] text-[#00450d] flex items-center justify-center">
                    <Scale className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-[#181d19]">
                      Store Terms, Conditions &amp; User Obligations
                    </h3>
                    <p className="text-xs text-[#41493e]">
                      Configurable legal framework template governing catalog browsing and orders.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm">
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        1. Catalog Integrity &amp; Sample LKR Pricing
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Prices are expressed in Sri Lankan Rupees (LKR). Current catalog figures
                        retain sample Stitch reference pricing and should be confirmed against live
                        inventory sheets prior to commercial production launch.
                      </p>
                    </div>
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        2. Order Verification
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Cash on Delivery (COD) and Bank Transfer orders are subject to dispatch
                        verification by our Colombo fulfillment desk.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        3. Cosmetic &amp; Culinary Guidance
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Ingredient notes and AI beauty insights are informational only; patch
                        testing is always recommended for active Korean skincare formulations.
                      </p>
                    </div>
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        4. Governing Jurisdiction
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Governed under the commercial statutes of the Democratic Socialist Republic
                        of Sri Lanka.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activePolicy === 'shipping' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 pb-4 border-b border-[#ebefe8]">
                  <div className="w-10 h-10 rounded-full bg-[#f0f5ee] text-[#00450d] flex items-center justify-center">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-[#181d19]">
                      Islandwide Shipping &amp; Delivery Timelines
                    </h3>
                    <p className="text-xs text-[#41493e]">
                      Configurable courier SLA placeholders covering all 25 administrative districts.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm">
                  <div className="bg-[#f0f5ee] p-4 rounded-lg">
                    <span className="text-[10px] text-[#00450d] uppercase font-bold block mb-1">
                      Western Province
                    </span>
                    <span className="text-lg font-extrabold text-[#181d19] block mb-1">
                      1 – 2 Business Days
                    </span>
                    <p className="text-[#41493e] text-xs">
                      Colombo, Gampaha, and Kalutara districts. Configurable placeholder flat fee Rs.
                      450 below threshold.
                    </p>
                  </div>
                  <div className="bg-[#f0f5ee] p-4 rounded-lg">
                    <span className="text-[10px] text-[#006e1c] uppercase font-bold block mb-1">
                      Outstation Islandwide
                    </span>
                    <span className="text-lg font-extrabold text-[#181d19] block mb-1">
                      2 – 4 Business Days
                    </span>
                    <p className="text-[#41493e] text-xs">
                      All remaining 22 Sri Lankan districts via domestic courier partners (Rs. 600
                      placeholder fee).
                    </p>
                  </div>
                  <div className="bg-[#f0f5ee] p-4 rounded-lg">
                    <span className="text-[10px] text-[#41493e] uppercase font-bold block mb-1">
                      Complimentary Threshold
                    </span>
                    <span className="text-lg font-extrabold text-[#00450d] block mb-1">
                      Orders &gt; Rs. 15,000
                    </span>
                    <p className="text-[#41493e] text-xs">
                      Free tracked islandwide courier delivery automatically calculated at checkout.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activePolicy === 'returns' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 pb-4 border-b border-[#ebefe8]">
                  <div className="w-10 h-10 rounded-full bg-[#f0f5ee] text-[#00450d] flex items-center justify-center">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-[#181d19]">
                      Inspection, Damaged Parcels &amp; Return Framework
                    </h3>
                    <p className="text-xs text-[#41493e]">
                      Configurable customer-centric return policy placeholder.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm">
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        1. Inspection Upon Delivery
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Inspect parcels upon receipt. If an item arrives damaged or incorrect,
                        photograph the outer seal and contact our Colombo care team within 48 hours.
                      </p>
                    </div>
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        2. Hygiene &amp; Seal Protection
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Unopened cosmetics and edible Korean pantry items with intact seals qualify
                        for hassle-free 7-day return review.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        3. Resolution &amp; Replacement
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Verified transit issues receive complimentary replacement dispatch or LKR
                        refund within 3–5 business banking days.
                      </p>
                    </div>
                    <div>
                      <h4 className="font-bold uppercase text-[#00450d] mb-1 text-xs">
                        4. Lodging a Claim
                      </h4>
                      <p className="text-[#41493e] leading-relaxed">
                        Official care channels: <strong>{COMPANY_INFO.whatsappDisplay}</strong> or{' '}
                        <strong>{COMPANY_INFO.supportEmail}</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
