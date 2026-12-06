'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  Package,
  Phone,
  Search,
  Truck,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { formatLkr } from '@/lib/catalog';
import { toTelHref } from '@/lib/cms-service';
import { getGuestOrdersLocal } from '@/lib/store-service';
import { OrderRecord } from '@/lib/types';

export default function TrackOrderPage() {
  const { contactSettings, resolvedContactNumbers, buildWhatsAppUrl } = useCms();
  const [guestOrders, setGuestOrders] = useState<OrderRecord[]>([]);
  const [orderRefInput, setOrderRefInput] = useState('');
  const [matchedOrder, setMatchedOrder] = useState<OrderRecord | null>(null);
  const [searchedRef, setSearchedRef] = useState('');

  useEffect(() => {
    const orders = getGuestOrdersLocal();
    queueMicrotask(() => {
      setGuestOrders(orders);
      if (orders.length > 0) {
        setMatchedOrder(orders[0]);
      }
    });
  }, []);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const q = orderRefInput.trim().toUpperCase();
    setSearchedRef(q);
    if (!q) {
      setMatchedOrder(guestOrders[0] || null);
      return;
    }
    const found = guestOrders.find((o) => o.orderId.toUpperCase() === q) || null;
    setMatchedOrder(found);
  };

  const whatsAppTrackHref = buildWhatsAppUrl(
    `Hello HI OPPA Team, I would like to check the delivery status of my order${
      searchedRef || matchedOrder?.orderId
        ? ` (Order Ref: ${searchedRef || matchedOrder?.orderId})`
        : ''
    }.`
  );

  return (
    <div className="bg-[#f5f7f5] min-h-screen">
      <div className="bg-white border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-4 flex items-center gap-2 text-xs text-[#4a554a]">
          <Link href="/" className="hover:text-[#1b5e20]">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-[#171c18]">Track Your Order</span>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 lg:px-8 py-12 space-y-8">
        <div className="bg-white rounded-3xl border border-[#e2e8e2] p-6 md:p-10 shadow-xs space-y-6">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
              Matara Headquarters &bull; Fulfillment &amp; Courier Desk
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#171c18] mt-1">
              Track Your HI OPPA Order
            </h1>
            <p className="text-sm text-[#4a554a] mt-2 leading-relaxed">
              Enter your Order Reference (e.g. HI-OPPA-20261202-XXXX) to inspect your recent browser
              receipt or contact our Matara Headquarters dispatch team directly.
            </p>
          </div>

          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#717a6d] absolute left-4 top-3.5" />
              <input
                type="text"
                value={orderRefInput}
                onChange={(e) => setOrderRefInput(e.target.value)}
                placeholder="Enter Order Reference (e.g. HI-OPPA-...)"
                className="w-full h-11 pl-11 pr-4 rounded-xl border border-[#e2e8e2] bg-[#f5f7f5] text-sm text-[#171c18] focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
            <button
              type="submit"
              className="h-11 px-6 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors shrink-0"
            >
              Find Receipt
            </button>
          </form>

          {searchedRef && !matchedOrder && (
            <div className="p-5 rounded-2xl bg-[#f0f5ee] border border-[#e2e8e2] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[#171c18]">
                  Receipt &ldquo;{searchedRef}&rdquo; was not found in this browser session.
                </p>
                <p className="text-xs text-[#4a554a] mt-1">
                  If you placed your order on another device or via WhatsApp, message our desk for
                  instant courier updates.
                </p>
              </div>
              <a
                href={whatsAppTrackHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Check via WhatsApp</span>
              </a>
            </div>
          )}

          {matchedOrder && (
            <div className="rounded-2xl border border-[#e2e8e2] bg-[#fafcfb] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e2e8e2]">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#388e3c]">
                    Order Reference
                  </span>
                  <h2 className="text-lg font-extrabold text-[#171c18] font-mono">
                    {matchedOrder.orderId}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 bg-[#e8f5e9] text-[#1b5e20] text-xs font-bold uppercase px-3 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{matchedOrder.orderStatus}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold text-[#171c18] block mb-1">Delivery Address</span>
                  <p className="text-[#4a554a]">
                    {matchedOrder.customerName} • {matchedOrder.customerPhone}
                  </p>
                  <p className="text-[#4a554a]">
                    {matchedOrder.addressLine}, {matchedOrder.city}, {matchedOrder.district} District
                  </p>
                </div>
                <div>
                  <span className="font-bold text-[#171c18] block mb-1">Order Total</span>
                  <p className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                    {formatLkr(matchedOrder.total)}
                  </p>
                  <p className="text-[#4a554a]">
                    Payment:{' '}
                    {matchedOrder.paymentMethod === 'cod'
                      ? 'Cash on Delivery (COD)'
                      : 'Bank Transfer'}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#e2e8e2] flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2 text-xs text-[#4a554a]">
                  <Truck className="w-4 h-4 text-[#388e3c]" />
                  <span>Colombo &amp; Suburbs: 1–2 days • Islandwide: 2–4 days</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={toTelHref(
                      resolvedContactNumbers.find((n) => n.isPrimary)?.number ||
                        contactSettings.primaryPhone ||
                        contactSettings.whatsappDisplay
                    )}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                    <span>
                      Call{' '}
                      {resolvedContactNumbers.find((n) => n.isPrimary)?.number ||
                        contactSettings.primaryPhone ||
                        contactSettings.whatsappDisplay}
                    </span>
                  </a>
                  <a
                    href={whatsAppTrackHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Message Dispatch ({contactSettings.whatsappDisplay})</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          {guestOrders.length > 1 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#4a554a]">
                Recent Orders in This Browser ({guestOrders.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {guestOrders.map((ord) => (
                  <button
                    key={ord.orderId}
                    type="button"
                    onClick={() => setMatchedOrder(ord)}
                    className={`p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between ${
                      matchedOrder?.orderId === ord.orderId
                        ? 'border-[#1b5e20] bg-[#e8f5e9]/60'
                        : 'border-[#e2e8e2] bg-white hover:border-[#388e3c]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-[#171c18] font-mono">
                        {ord.orderId}
                      </div>
                      <div className="text-[11px] text-[#4a554a]">
                        {ord.itemCount} items • {formatLkr(ord.total)}
                      </div>
                    </div>
                    <Package className="w-4 h-4 text-[#388e3c]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="text-center">
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 text-xs font-bold text-[#1b5e20] hover:underline uppercase tracking-wider"
          >
            <span>Continue Shopping Korean Imports</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
