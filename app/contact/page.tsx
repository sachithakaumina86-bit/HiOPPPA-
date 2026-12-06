'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { toTelHref, toWhatsAppHref } from '@/lib/cms-service';
import { submitContactMessage } from '@/lib/store-service';
import { useCms } from '@/components/CmsContext';
import { SocialLinks } from '@/components/SocialLinks';
import { useStore } from '@/components/StoreContext';

export default function ContactPage() {
  const { contactSettings, resolvedContactNumbers, footerSettings } = useCms();
  const { showToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Order Inquiry / Skincare Advice');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const whatsappHref = `https://wa.me/${(contactSettings.whatsappNumber || '94770847071').replace(
    /[^\d]/g,
    ''
  )}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, subject, message }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        setError(payload.error || 'Please review your inquiry fields and try again.');
        setSubmitting(false);
        return;
      }

      await submitContactMessage(payload.sanitized);
      setSubmitted(true);
      setMessage('');
      showToast('Your message has been sent to our Matara Headquarters care team.');
    } catch {
      setError('Unable to send your inquiry right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#f6fbf4] min-h-screen py-12 px-4 lg:px-8">
      <div className="max-w-[1440px] mx-auto space-y-10">
        {/* Header */}
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest bg-[#e8f5e9] text-[#1b5e20] px-3 py-1 rounded mb-3">
            Matara Headquarters &amp; Support Desk
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#171c18]">
            Contact HI OPPA &amp; Hanguk Eco Trade Lanka
          </h1>
          <p className="text-sm text-[#4a554a] mt-2 leading-relaxed">
            Reach our Matara Headquarters support desk for islandwide courier updates, Korean skincare
            ingredient guidance, or wholesale import inquiries.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Support Channels */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#00450d] text-white rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#94f990]">
                  Matara Headquarters
                </span>
                <span className="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded">
                  Official Contact Channels
                </span>
              </div>

              <div className="space-y-4 text-xs">
                <div className="flex items-start gap-3 bg-white/10 p-4 rounded-xl">
                  <Building2 className="w-5 h-5 text-[#94f990] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                      Operating Entity
                    </span>
                    <p className="font-bold text-sm">{footerSettings.legalEntity}</p>
                    <p className="text-[#c0c9bb] mt-0.5">
                      Company Reg: {footerSettings.registrationNo}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 p-4 rounded-xl">
                  <MapPin className="w-5 h-5 text-[#94f990] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                      Office &amp; Fulfillment
                    </span>
                    <p className="font-semibold text-sm">{contactSettings.officeAddress}</p>
                    <p className="text-[#c0c9bb]">
                      {contactSettings.city}, {contactSettings.province}, {contactSettings.country}
                    </p>
                  </div>
                </div>

                <div className="bg-white/10 p-4 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] font-bold">
                      Direct Phone &amp; WhatsApp Lines
                    </span>
                    <span className="text-[10px] text-white/75">
                      {resolvedContactNumbers.length} active
                    </span>
                  </div>
                  <div className="space-y-2">
                    {resolvedContactNumbers.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-black/20 rounded-lg px-3 py-2.5"
                      >
                        <div>
                          <div className="text-[10px] text-[#94f990] font-semibold">
                            {entry.label}
                          </div>
                          <a
                            href={toTelHref(entry.number)}
                            className="font-bold text-sm text-white hover:underline inline-flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5 text-[#94f990]" />
                            <span>{entry.number}</span>
                          </a>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(entry.type === 'phone' || entry.type === 'both') && (
                            <a
                              href={toTelHref(entry.number)}
                              className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-[10px] font-bold uppercase tracking-wider"
                            >
                              Call
                            </a>
                          )}
                          {(entry.type === 'whatsapp' || entry.type === 'both') && (
                            <a
                              href={toWhatsAppHref(entry.number)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4caf50] hover:bg-[#81c784] text-[#002204] text-[10px] font-bold uppercase tracking-wider"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3 bg-white/10 hover:bg-white/15 p-4 rounded-xl transition-colors"
                >
                  <MessageCircle className="w-5 h-5 text-[#94f990] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                      Primary WhatsApp Order &amp; Care Desk
                    </span>
                    <p className="font-bold text-sm">{contactSettings.whatsappDisplay}</p>
                  </div>
                </a>

                <a
                  href={`mailto:${contactSettings.email}`}
                  className="flex items-start gap-3 bg-white/10 hover:bg-white/15 p-4 rounded-xl transition-colors"
                >
                  <Mail className="w-5 h-5 text-[#94f990] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                      Official Email
                    </span>
                    <p className="font-bold text-sm">{contactSettings.email}</p>
                  </div>
                </a>

                <div className="flex items-start gap-3 bg-white/10 p-4 rounded-xl">
                  <Clock className="w-5 h-5 text-[#94f990] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                      Service Hours
                    </span>
                    <p className="font-semibold text-sm">{contactSettings.businessHours}</p>
                  </div>
                </div>

                <div className="bg-white/10 p-4 rounded-xl space-y-2.5">
                  <span className="text-[10px] uppercase tracking-wider text-[#94f990] block">
                    Follow HI OPPA
                  </span>
                  <SocialLinks variant="dark" />
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#e2e8e2] rounded-2xl p-5 text-xs text-[#4a554a] space-y-2">
              <div className="flex items-center gap-2 font-bold text-[#1b5e20]">
                <ShieldCheck className="w-4 h-4" />
                <span>Looking for Policy Documents?</span>
              </div>
              <p>
                Review our Privacy Policy, Terms &amp; Conditions, Shipping SLA, and Return
                Framework on the About Us page.
              </p>
              <Link href="/about#policies" className="inline-block font-bold text-[#1b5e20] hover:underline">
                View Official Policies &rarr;
              </Link>
            </div>
          </div>

          {/* Right Form */}
          <div className="lg:col-span-7 bg-white border border-[#e2e8e2] rounded-2xl p-6 sm:p-8 shadow-xs">
            <h2 className="text-lg font-extrabold text-[#171c18] pb-4 border-b border-[#e2e8e2] mb-6">
              Send a Message to Our Matara Headquarters Team
            </h2>

            {submitted && (
              <div className="mb-6 bg-[#e8f5e9] border border-[#a5d6a7] rounded-xl p-4 flex items-start gap-3 text-xs text-[#1b5e20]">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Inquiry Received</p>
                  <p className="mt-0.5 text-[#171c18]">
                    Thank you! Your message has been stored securely in our customer care queue.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-6 bg-[#fff5f5] border border-[#f5c2c7] rounded-xl p-4 flex items-start gap-2.5 text-xs text-[#93000a]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="cnt-name"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Full Name *
                  </label>
                  <input
                    id="cnt-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cnt-email"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Email Address *
                  </label>
                  <input
                    id="cnt-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="cnt-phone"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Phone / WhatsApp (Optional)
                  </label>
                  <input
                    id="cnt-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+94 7X XXX XXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cnt-subject"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Subject *
                  </label>
                  <input
                    id="cnt-subject"
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cnt-message"
                  className="block text-xs font-bold text-[#171c18] mb-1"
                >
                  Message *
                </label>
                <textarea
                  id="cnt-message"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your Order ID, skincare question, or wholesale inquiry..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider transition-colors inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Sending Message...'
                    : contactSettings.contactButtonLabel || 'Send Inquiry'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
