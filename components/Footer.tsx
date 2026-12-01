'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Mail, MessageCircle } from 'lucide-react';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import { saveNewsletterSubscription } from '@/lib/store-service';
import { SocialLinks } from './SocialLinks';
import { useStore } from './StoreContext';

export function Footer() {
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
    } catch {
      showToast('Could not complete subscription right now.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-[#1b5e20] text-white pt-14 pb-8 border-t border-[#388e3c]">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">
          {/* Brand Info & Legal Entity */}
          <div className="lg:col-span-2">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-white rounded-lg p-1.5 shadow-xs">
                <img
                  src={ASSETS.hiOppaLogo}
                  alt="HI OPPA"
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
              HI OPPA is Sri Lanka&apos;s curated storefront for genuine South Korean cosmetics,
              clinical skincare, spicy ramyun, and everyday Seoul goods.
            </p>
            <div className="bg-[#388e3c]/45 border border-white/15 p-4 rounded-xl text-xs space-y-1 max-w-sm">
              <div className="font-bold text-[#94f990] uppercase tracking-wider text-[11px]">
                Corporate Entity
              </div>
              <div className="font-bold text-white">{COMPANY_INFO.legalEntity}</div>
              <div className="text-white/80">
                Registration No: {COMPANY_INFO.registrationNo} (Ref: {COMPANY_INFO.secondaryRegRef})
              </div>
              <div className="text-white/80">{COMPANY_INFO.headquarters}</div>
              <div className="pt-2 space-y-1.5">
                <a
                  href={COMPANY_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#94f990] hover:underline flex items-center gap-1.5 font-semibold"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>WhatsApp: {COMPANY_INFO.whatsappDisplay}</span>
                </a>
                <a
                  href={`mailto:${COMPANY_INFO.email}`}
                  className="text-white/90 hover:text-[#94f990] hover:underline flex items-center gap-1.5 font-medium"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0 text-[#94f990]" />
                  <span>{COMPANY_INFO.email}</span>
                </a>
              </div>
              <div className="pt-3 border-t border-white/15">
                <SocialLinks variant="dark" />
              </div>
            </div>
          </div>

          {/* Korean Pillars */}
          <div>
            <h4 className="text-xs uppercase font-extrabold tracking-wider text-[#94f990] mb-4">
              Korean Pillars
            </h4>
            <ul className="space-y-2.5 text-xs text-white/85">
              <li>
                <Link href="/category/k-beauty" className="hover:text-[#94f990] transition-colors">
                  K-Beauty & Derma
                </Link>
              </li>
              <li>
                <Link href="/category/k-food" className="hover:text-[#94f990] transition-colors">
                  K-Food & Spicy Ramyun
                </Link>
              </li>
              <li>
                <Link
                  href="/category/k-lifestyle"
                  className="hover:text-[#94f990] transition-colors"
                >
                  K-Lifestyle & Wellness
                </Link>
              </li>
              <li>
                <Link href="/category/k-goods" className="hover:text-[#94f990] transition-colors">
                  K-Goods & Daily Care
                </Link>
              </li>
              <li>
                <Link href="/brand/medicube" className="hover:text-[#94f990] transition-colors">
                  Korean Brands
                </Link>
              </li>
              <li>
                <Link
                  href="/shop?collection=offers"
                  className="hover:text-[#94f990] transition-colors"
                >
                  Special Offers
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Care */}
          <div>
            <h4 className="text-xs uppercase font-extrabold tracking-wider text-[#94f990] mb-4">
              Customer Care
            </h4>
            <ul className="space-y-2.5 text-xs text-white/85">
              <li>
                <Link href="/contact" className="hover:text-[#94f990] transition-colors">
                  Contact Colombo Office
                </Link>
              </li>
              <li>
                <Link href="/account/orders" className="hover:text-[#94f990] transition-colors">
                  Track Your Order
                </Link>
              </li>
              <li>
                <Link href="/about#policies" className="hover:text-[#94f990] transition-colors">
                  Islandwide Shipping Info
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-[#94f990] transition-colors">
                  Authenticity Verification
                </Link>
              </li>
              <li>
                <Link href="/about#policies" className="hover:text-[#94f990] transition-colors">
                  Return & Exchange Policies
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Newsletter */}
          <div>
            <h4 className="text-xs uppercase font-extrabold tracking-wider text-[#94f990] mb-4">
              About & Bulletin
            </h4>
            <ul className="space-y-2 text-xs text-white/85 mb-4">
              <li>
                <Link href="/about" className="hover:text-[#94f990] transition-colors">
                  About Us & Company Profile
                </Link>
              </li>
              <li>
                <Link href="/about#policies" className="hover:text-[#94f990] transition-colors">
                  Terms & Privacy (Configurable)
                </Link>
              </li>
            </ul>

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
          </div>
        </div>

        {/* Bottom Copyright & Payment Availability Bar */}
        <div className="pt-8 border-t border-white/15 flex flex-col md:flex-row items-center justify-between gap-4 text-[11px] text-white/75">
          <div>
            © 2026 HI OPPA. All Rights Reserved. Operated by{' '}
            <strong className="text-white">{COMPANY_INFO.legalEntity}</strong>.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-white/10 px-2.5 py-1 rounded font-mono text-[10px] text-white">
              Cash on Delivery
            </span>
            <span className="bg-white/10 px-2.5 py-1 rounded font-mono text-[10px] text-white">
              Bank Transfer (HNB / BOC)
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
