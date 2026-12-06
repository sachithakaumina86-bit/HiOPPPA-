'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  Leaf,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  PlaneTakeoff,
  Recycle,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import { ASSETS } from '@/lib/catalog';
import { toTelHref, toWhatsAppHref } from '@/lib/cms-service';
import { useCms } from '@/components/CmsContext';
import { SocialLinks } from '@/components/SocialLinks';
import { StoreImage } from '@/components/StoreImage';
import { SafeFormattedPreview } from '@/components/admin/RichTextEditor';

function renderPolicyBody(content: string) {
  return <SafeFormattedPreview content={content} />;
}

export default function AboutPage() {
  const { policies, contactSettings, resolvedContactNumbers, footerSettings, websiteSettings } = useCms();

  const sortedPolicies = useMemo(
    () => [...policies].sort((a, b) => a.displayOrder - b.displayOrder),
    [policies]
  );

  const [selectedPolicyId, setSelectedPolicyId] = useState<string>('');
  const activePolicy =
    sortedPolicies.find((p) => p.id === selectedPolicyId) ||
    sortedPolicies.find((p) => p.slug === 'privacy-policy') ||
    sortedPolicies[0];

  const aboutStory = sortedPolicies.find((p) => p.slug === 'about-us');

  const whatsappHref = `https://wa.me/${(contactSettings.whatsappNumber || '94770847071').replace(
    /[^\d]/g,
    ''
  )}`;

  return (
    <div className="bg-[#f6fbf4] text-[#181d19]">
      {/* Top Visual Hero & Dual Identity Presentation */}
      <section className="bg-[#f0f5ee] py-12 lg:py-16 px-4 lg:px-8 border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto space-y-10">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="uppercase tracking-widest text-[#00450d] font-bold bg-[#acf4a4]/40 px-3 py-1 rounded">
              Corporate Profile &amp; Governance
            </span>
            <span className="text-[#c0c9bb]">&bull;</span>
            <span className="text-[#41493e] uppercase font-semibold">
              {footerSettings.legalEntity}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8">
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#00450d] tracking-tight leading-tight mb-4">
                ABOUT {websiteSettings.websiteName} &amp; <br className="hidden sm:inline" />
                HANGUK ECO TRADE LANKA
              </h1>
              <p className="text-base sm:text-lg text-[#41493e] max-w-3xl leading-relaxed">
                {aboutStory?.summary ||
                  'Bringing World-Class Beauty, Lifestyle, and Authentic Korean Favourites to Sri Lanka through authorized direct trade routes and ethical curation.'}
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
                    Verified {footerSettings.registrationNo}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Dual Brand Archival Badge Section */}
          <div className="bg-white rounded-xl p-6 lg:p-10 shadow-xs border border-[#e2e8e2]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 bg-[#f0f5ee] rounded-lg h-44 border border-[#e2e8e2]">
                <StoreImage
                  src={websiteSettings.logoUrl || ASSETS.hiOppaLogo}
                  alt="HI OPPA Official Logo"
                  priority
                  className="max-h-24 w-auto object-contain"
                />
                <span className="text-[10px] text-[#41493e] uppercase mt-3 tracking-widest font-bold text-center">
                  Retail &amp; Experience Brand
                </span>
              </div>

              <div className="lg:col-span-1 flex flex-col items-center justify-center text-[#006e1c]">
                <div className="w-10 h-10 rounded-full bg-[#ebefe8] flex items-center justify-center">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <span className="text-[10px] text-[#717a6d] uppercase mt-1 font-bold text-center">
                  Operated By
                </span>
              </div>

              <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 bg-[#f0f5ee] rounded-lg h-44 border border-[#e2e8e2]">
                <StoreImage
                  src={footerSettings.hetlLogoUrl || websiteSettings.hetlLogoUrl || ASSETS.hetlLogo}
                  alt="Hanguk Eco Trade Lanka Official Logo"
                  className="max-h-24 w-auto object-contain"
                />
                <span className="text-[10px] text-[#41493e] uppercase mt-3 tracking-widest font-bold text-center">
                  Incorporated Trade Entity
                </span>
              </div>

              <div className="lg:col-span-5 lg:pl-4 flex flex-col justify-center space-y-4">
                <div>
                  <div className="flex items-center gap-1.5 text-[#00450d] mb-1">
                    <Store className="w-4 h-4" />
                    <span className="text-xs uppercase font-bold tracking-wider">
                      Front-End Retail Operation
                    </span>
                  </div>
                  <p className="text-sm text-[#181d19] leading-relaxed">
                    {aboutStory?.content ||
                      'HI OPPA is our vibrant customer-facing retail brand delivering curated international beauty, gourmet snacks, and lifestyle essentials directly to customers islandwide.'}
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
                      {footerSettings.legalEntity}
                    </strong>{' '}
                    &mdash; a registered Sri Lankan private limited company committed to quality
                    international commerce, transparent trade ethics, and verified direct imports
                    from South Korea.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Narrative */}
      <section className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f6fbf4]">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-4">
              <div className="overflow-hidden rounded-xl h-64 bg-white border border-[#e2e8e2] p-5 flex flex-col justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c]">
                  Seoul Clinical Standard
                </span>
                <div className="flex-1 flex items-center justify-center overflow-hidden my-2">
                  <StoreImage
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
                  <StoreImage
                    src={ASSETS.neoguriSeafood}
                    alt="Authentic Korean Nongshim pantry curation"
                    className="max-h-36 object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-[#171c18]">
                  Matara Headquarters Temperature-Controlled Fulfillment
                </span>
              </div>
            </div>
          </div>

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
                culture, iconic K-food staples, and refined wellness formulations.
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
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Globe,
                title: 'Direct Sourcing',
                eyebrow: 'Seoul & Global Hubs',
                body: 'We deal directly with manufacturers and verified export authorities in South Korea.',
                foot: 'Traceable Export Declarations',
              },
              {
                icon: FileText,
                title: '100% Authenticity',
                eyebrow: 'Zero Compromise',
                body: 'Guaranteed genuine products featuring original factory seals and expiration stamps.',
                foot: 'Anti-Counterfeit Verification',
              },
              {
                icon: Truck,
                title: 'Islandwide Care',
                eyebrow: 'All 25 Districts',
                body: 'Reliable domestic logistics across Colombo, Kandy, Galle, Jaffna, and all provinces.',
                foot: 'Tracked Islandwide Dispatch',
              },
              {
                icon: Recycle,
                title: 'Sustainable Trade',
                eyebrow: 'Eco-Conscious Packaging',
                body: 'Prioritizing protective recyclable paper cartons and clean botanical brands.',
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

      {/* Corporate Governance & Liaison Box */}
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Registered Entity
                    </span>
                    <span className="text-base font-extrabold block text-white">
                      {footerSettings.legalEntity}
                    </span>
                  </div>
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Company Registration No.
                    </span>
                    <span className="text-base font-extrabold block text-[#94f990] font-mono">
                      {footerSettings.registrationNo}
                    </span>
                  </div>
                  <div className="bg-white/10 p-4 rounded-xl">
                    <span className="text-[10px] text-[#94f990] uppercase tracking-wider block mb-1 font-bold">
                      Registered Head Office
                    </span>
                    <span className="text-sm font-semibold block text-white">
                      {contactSettings.city}, {contactSettings.province}, {contactSettings.country}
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

              <div className="lg:col-span-5 bg-white text-[#181d19] p-6 sm:p-8 rounded-xl shadow-md flex flex-col justify-between">
                <div>
                  <span className="text-[10px] text-[#00450d] uppercase font-bold tracking-widest block mb-1">
                    Matara Headquarters &amp; Customer Support
                  </span>
                  <h3 className="text-xl font-extrabold mb-4">Get in Touch with Our Team</h3>
                  <div className="space-y-3">
                    {resolvedContactNumbers.map((entry) => {
                      const isWhatsAppOnly = entry.type === 'whatsapp';
                      const primaryHref = isWhatsAppOnly
                        ? toWhatsAppHref(entry.number)
                        : toTelHref(entry.number);
                      return (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#f0f5ee]"
                        >
                          <a
                            href={primaryHref}
                            target={isWhatsAppOnly ? '_blank' : undefined}
                            rel={isWhatsAppOnly ? 'noopener noreferrer' : undefined}
                            className="flex items-center gap-3 min-w-0 hover:text-[#00450d]"
                          >
                            <div className="w-10 h-10 rounded-full bg-[#006e1c] text-white flex items-center justify-center shrink-0">
                              {isWhatsAppOnly ? (
                                <MessageCircle className="w-4 h-4" />
                              ) : (
                                <Phone className="w-4 h-4" />
                              )}
                            </div>
                            <div>
                              <span className="text-[10px] text-[#41493e] block">
                                {entry.label}
                              </span>
                              <span className="text-xs font-bold text-[#181d19]">
                                {entry.number}
                              </span>
                            </div>
                          </a>
                          {(entry.type === 'whatsapp' || entry.type === 'both') && (
                            <a
                              href={toWhatsAppHref(entry.number)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#00450d] text-white text-[10px] font-bold uppercase tracking-wider"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      );
                    })}
                    {resolvedContactNumbers.length === 0 && (
                      <a
                        href={whatsappHref}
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
                          <span className="text-xs font-bold text-[#181d19]">
                            {contactSettings.whatsappDisplay}
                          </span>
                        </div>
                      </a>
                    )}

                    <a
                      href={`mailto:${contactSettings.email}`}
                      className="flex items-center gap-3 p-3 rounded-lg bg-[#f0f5ee] hover:bg-[#e5e9e3] transition-colors group"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#00450d] text-white flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-[#41493e] block">
                          Official Email Inquiries
                        </span>
                        <span className="text-xs font-bold text-[#181d19]">
                          {contactSettings.email}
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
                          {contactSettings.businessHours}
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

      {/* Dynamic CMS Policies */}
      <section
        id="policies"
        className="py-14 lg:py-20 px-4 lg:px-8 bg-[#f0f5ee] border-t border-[#e2e8e2]"
      >
        <div className="max-w-[1440px] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <span className="text-xs uppercase tracking-widest text-[#00450d] font-bold">
                Compliance &amp; Governance
              </span>
              <h2 className="text-2xl sm:text-3xl text-[#181d19] font-extrabold mt-1">
                Official Consumer Policies
              </h2>
            </div>
            <div className="text-xs text-[#717a6d] font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#006e1c]" />
              <span>Administered by {footerSettings.legalEntity}</span>
            </div>
          </div>

          <div className="bg-white p-1.5 rounded-xl border border-[#e2e8e2] shadow-xs mb-6 flex flex-wrap gap-1.5">
            {sortedPolicies.map((pol) => {
              const isActive = activePolicy?.id === pol.id;
              return (
                <button
                  key={pol.id}
                  type="button"
                  onClick={() => setSelectedPolicyId(pol.id)}
                  className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#00450d] text-white shadow-xs'
                      : 'text-[#181d19] hover:bg-[#e5e9e3]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{pol.title}</span>
                </button>
              );
            })}
          </div>

          {activePolicy && (
            <div className="bg-white rounded-xl p-6 sm:p-10 border border-[#e2e8e2] shadow-xs space-y-5">
              <div className="flex items-center gap-3 pb-4 border-b border-[#ebefe8]">
                <div className="w-10 h-10 rounded-full bg-[#f0f5ee] text-[#00450d] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold text-[#181d19]">{activePolicy.title}</h3>
                  {activePolicy.summary && (
                    <p className="text-xs text-[#41493e]">{activePolicy.summary}</p>
                  )}
                </div>
              </div>
              {renderPolicyBody(activePolicy.content)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
