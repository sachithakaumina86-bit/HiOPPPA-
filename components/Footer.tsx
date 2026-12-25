'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Mail, MessageCircle, Phone } from 'lucide-react';
import { toTelHref, toWhatsAppHref } from '@/lib/cms-service';
import { toSafeHref, toSafeUserMessage } from '@/lib/security';
import { saveNewsletterSubscription } from '@/lib/store-service';
import { useCms } from './CmsContext';
import { SocialLinks } from './SocialLinks';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

export function Footer() {
  const { contactSettings, resolvedContactNumbers, footerSettings, navigation, websiteSettings } = useCms();
  const { showToast } = useStore();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), source: 'footer' }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; email?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Please enter a valid email address.', 'error');
        return;
      }
      await saveNewsletterSubscription(data.email || email.trim(), 'footer');
      setSubscribed(true);
      setEmail('');
      showToast('Gamsahamnida! You are subscribed to HI OPPA direct import updates.');
    } catch (err) {
      showToast(toSafeUserMessage(err, 'Could not complete subscription right now.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = `https://wa.me/${(contactSettings.whatsappNumber || '94770847071').replace(
    /[^\d]/g,
    ''
  )}`;

  const visibleGroups = [...navigation.footerGroups]
    .filter((g) => g.visible !== false)
    .sort((a, b) => a.order - b.order);

  return (
    <footer className="bg-[#1b5e20] text-white pt-14 pb-8 border-t border-[#388e3c]">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">
          {/* Brand Info & Legal Entity */}
          <div className="lg:col-span-2">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-white rounded-lg p-1.5 shadow-xs">
                <StoreImage
                  src={footerSettings.footerLogoUrl || websiteSettings.logoUrl}
                  alt={websiteSettings.websiteName}
                  className="h-9 w-auto object-contain"
                />
              </div>
              <div className="border-l border-white/20 pl-3">
                <span className="text-xs uppercase font-extrabold tracking-widest text-[#94f990] block">
                  Hanguk Eco Trade
                </span>
                <span className="text-[11px] text-white/80 block">Authentic Korean Imports</span>
              </div>
            </div>
            <p className="text-xs text-white/80 max-w-sm leading-relaxed mb-5">
              {footerSettings.companyDescription}
            </p>
            {footerSettings.showCompanySection !== false && (
              <div className="bg-[#388e3c]/45 border border-white/15 p-4 rounded-xl text-xs space-y-1 max-w-sm">
                <div className="font-bold text-[#94f990] uppercase tracking-wider text-[11px]">
                  Corporate Entity
                </div>
                <div className="font-bold text-white">{footerSettings.legalEntity}</div>
                <div className="text-white/80">
                  Registration No: {footerSettings.registrationNo}
                </div>
                <div className="text-white/80">
                  {contactSettings.officeAddress} ({contactSettings.city}, {contactSettings.province},{' '}
                  {contactSettings.country})
                </div>
                <div className="pt-2 space-y-1.5">
                  {resolvedContactNumbers.map((entry) => {
                    const isWhatsAppOnly = entry.type === 'whatsapp';
                    return (
                      <div key={entry.id} className="flex flex-wrap items-center gap-2">
                        {isWhatsAppOnly ? (
                          <a
                            href={toWhatsAppHref(entry.number)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#94f990] hover:underline inline-flex items-center gap-1.5 font-semibold"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {entry.label}: {entry.number}
                            </span>
                          </a>
                        ) : (
                          <>
                            <a
                              href={toTelHref(entry.number)}
                              className="text-white hover:text-[#94f990] hover:underline inline-flex items-center gap-1.5 font-semibold"
                            >
                              <Phone className="w-3.5 h-3.5 shrink-0 text-[#94f990]" />
                              <span>
                                {entry.label}: {entry.number}
                              </span>
                            </a>
                            {entry.type === 'both' && (
                              <a
                                href={toWhatsAppHref(entry.number)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-bold text-[#94f990] hover:underline inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3 shrink-0" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                  {resolvedContactNumbers.length === 0 && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#94f990] hover:underline flex items-center gap-1.5 font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>WhatsApp: {contactSettings.whatsappDisplay}</span>
                    </a>
                  )}
                  <a
                    href={`mailto:${contactSettings.email}`}
                    className="text-white/90 hover:text-[#94f990] hover:underline flex items-center gap-1.5 font-medium"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[#94f990]" />
                    <span>{contactSettings.email}</span>
                  </a>
                </div>
                {footerSettings.showSocialSection !== false && (
                  <div className="pt-3 border-t border-white/15">
                    <SocialLinks variant="dark" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dynamic Footer Navigation Groups */}
          {visibleGroups.slice(0, 2).map((group) => (
            <div key={group.id}>
              <h4 className="text-xs uppercase font-extrabold tracking-wider text-[#94f990] mb-4">
                {group.title}
              </h4>
              <ul className="space-y-2.5 text-xs text-white/85">
                {group.items.map((linkItem) => (
                  <li key={linkItem.id}>
                    <Link
                      href={toSafeHref(linkItem.href, '/shop')}
                      className="hover:text-[#94f990] transition-colors"
                    >
                      {linkItem.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Legal & Newsletter */}
          <div>
            <h4 className="text-xs uppercase font-extrabold tracking-wider text-[#94f990] mb-4">
              About &amp; Bulletin
            </h4>
            <ul className="space-y-2 text-xs text-white/85 mb-4">
              <li>
                <Link href="/about" className="hover:text-[#94f990] transition-colors">
                  About Us &amp; Company Profile
                </Link>
              </li>
              <li>
                <Link href="/about#policies" className="hover:text-[#94f990] transition-colors">
                  Policies &amp; Consumer Terms
                </Link>
              </li>
            </ul>

            {footerSettings.showNewsletterPrompt !== false && (
              <form onSubmit={handleSubscribe} className="space-y-2">
                <div className="flex items-center">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Your email address"
                    aria-label="Newsletter email"
                    className="bg-white text-[#171c18] px-3 py-2 rounded-l-lg text-xs w-full focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    aria-label="Subscribe"
                    className="bg-[#4caf50] hover:bg-[#81c784] text-[#002204] px-3 py-2 rounded-r-lg font-bold transition-colors"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                {subscribed && (
                  <p className="text-[11px] text-[#94f990] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Subscribed for Korean restocks</span>
                  </p>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Bottom Copyright & Payment Availability Bar */}
        <div className="pt-8 border-t border-white/15 flex flex-col md:flex-row items-center justify-between gap-4 text-[11px] text-white/75">
          <div>{footerSettings.copyrightText}</div>
          <div className="flex flex-wrap items-center gap-2">
            {footerSettings.paymentBadges.map((badge) => (
              <span
                key={badge}
                className="bg-white/10 px-2.5 py-1 rounded font-mono text-[10px] text-white"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>

        {/* Subtle Developer Credit Badge */}
        <div className="mt-4 mb-2 flex justify-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] leading-none opacity-80 transition-all duration-200 hover:border-white/30 hover:bg-white/10 hover:opacity-100">
            <span className="text-white/70 whitespace-nowrap">Designed &amp; Developed by</span>
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-white/20">
              <Image
                src="/assets/aistudio/laknexus_logo_9751174c.jpg"
                alt="LakNexus logo"
                width={20}
                height={20}
                referrerPolicy="no-referrer"
                className="h-full w-full scale-[1.28] object-cover object-center"
              />
            </span>
            <span className="font-semibold tracking-wide text-white whitespace-nowrap">LakNexus</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
