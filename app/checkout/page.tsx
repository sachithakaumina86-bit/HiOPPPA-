'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Copy,
  Leaf,
  Lock,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  BANK_TRANSFER_PLACEHOLDER,
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderUrl,
  calculateShippingLkr,
  COMPANY_INFO,
  formatLkr,
  SRI_LANKA_DISTRICTS,
} from '@/lib/catalog';
import { createFirestoreOrder, saveGuestOrderLocal } from '@/lib/store-service';
import { OrderRecord, PaymentMethod } from '@/lib/types';
import { useStore } from '@/components/StoreContext';

export default function CheckoutPage() {
  const {
    user,
    profile,
    addresses,
    hydratedCart,
    cartCount,
    cartSubtotal,
    emptyCart,
    showToast,
  } = useStore();

  const defaultAddress = useMemo(
    () => addresses.find((a) => a.isDefault) || addresses[0],
    [addresses]
  );

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [copiedWhatsappMsg, setCopiedWhatsappMsg] = useState(false);
  const [prefilledOnce, setPrefilledOnce] = useState(false);
  const [idempotencyKey] = useState(
    () => `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  useEffect(() => {
    if (prefilledOnce) return;
    if (defaultAddress || profile || user) {
      queueMicrotask(() => {
        setCustomerName((prev) => prev || defaultAddress?.fullName || profile?.displayName || user?.displayName || '');
        setCustomerEmail((prev) => prev || profile?.email || user?.email || '');
        setCustomerPhone((prev) => prev || defaultAddress?.phone || profile?.phone || '');
        setDistrict((prev) =>
          defaultAddress?.district ||
          (profile?.preferredDistrict && SRI_LANKA_DISTRICTS.includes(profile.preferredDistrict)
            ? profile.preferredDistrict
            : prev)
        );
        setCity((prev) => prev || defaultAddress?.city || '');
        setAddressLine((prev) => prev || defaultAddress?.addressLine || '');
        setPostalCode((prev) => prev || defaultAddress?.postalCode || '');
        setPrefilledOnce(true);
      });
    }
  }, [defaultAddress, prefilledOnce, profile, user]);

  const applySavedAddress = (addressId: string) => {
    const selected = addresses.find((a) => a.id === addressId);
    if (!selected) return;
    setCustomerName(selected.fullName);
    setCustomerPhone(selected.phone);
    setDistrict(selected.district);
    setCity(selected.city);
    setAddressLine(selected.addressLine);
    setPostalCode(selected.postalCode || '');
    showToast(`Applied saved address "${selected.label}".`, 'info');
  };

  const shippingFee = calculateShippingLkr(cartSubtotal, district);
  const orderTotal = cartSubtotal + shippingFee;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || hydratedCart.length === 0) return;
    setFormError(null);
    setSubmitting(true);

    try {
      const validateRes = await fetch('/api/orders/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          customerName,
          customerEmail,
          customerPhone,
          district,
          city,
          addressLine,
          postalCode,
          deliveryNotes,
          paymentMethod,
          items: hydratedCart.map((line) => ({
            productId: line.product.id,
            variantId: line.item.variantId,
            quantity: line.item.quantity,
          })),
        }),
      });

      const payload = await validateRes.json();
      if (!validateRes.ok || !payload.validated) {
        setFormError(payload.error || 'Please review your delivery information and try again.');
        setSubmitting(false);
        return;
      }

      let created: OrderRecord;

      if (user) {
        created = await createFirestoreOrder(user.uid, {
          orderId: payload.orderId,
          customerName: payload.customerName,
          customerEmail: payload.customerEmail,
          customerPhone: payload.customerPhone,
          district: payload.district,
          city: payload.city,
          addressLine: payload.addressLine,
          postalCode: payload.postalCode,
          deliveryNotes: payload.deliveryNotes,
          subtotal: payload.subtotal,
          shippingFee: payload.shippingFee,
          discount: payload.discount,
          total: payload.total,
          paymentMethod: payload.paymentMethod,
          paymentStatus: payload.paymentStatus,
          itemCount: payload.itemCount,
          items: payload.items,
        });
      } else {
        const nowIso = new Date().toISOString();
        created = {
          orderId: payload.orderId,
          customerId: 'guest_session',
          customerName: payload.customerName,
          customerEmail: payload.customerEmail,
          customerPhone: payload.customerPhone,
          district: payload.district,
          city: payload.city,
          addressLine: payload.addressLine,
          postalCode: payload.postalCode,
          deliveryNotes: payload.deliveryNotes,
          subtotal: payload.subtotal,
          shippingFee: payload.shippingFee,
          discount: payload.discount,
          total: payload.total,
          paymentMethod: payload.paymentMethod,
          paymentStatus: payload.paymentStatus,
          orderStatus: 'pending',
          itemCount: payload.itemCount,
          createdAt: nowIso,
          updatedAt: nowIso,
          items: payload.items.map((item: {
            id: string;
            productId: string;
            productName: string;
            variantLabel: string;
            unitPrice: number;
            quantity: number;
            lineTotal: number;
          }) => ({
            ...item,
            orderId: payload.orderId,
            customerId: 'guest_session',
          })),
        };
        saveGuestOrderLocal(created);
      }

      await emptyCart();
      setConfirmedOrder(created);

      // Automatically direct formatted order details to official HI OPPA WhatsApp (+94770847071)
      const whatsappUrl = buildWhatsAppOrderUrl(created);
      const waAnchor = document.createElement('a');
      waAnchor.href = whatsappUrl;
      waAnchor.target = '_blank';
      waAnchor.rel = 'noopener noreferrer';
      document.body.appendChild(waAnchor);
      waAnchor.click();
      waAnchor.remove();

      showToast(`Order ${created.orderId} confirmed! Opening WhatsApp to send order details.`);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to complete checkout. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const whatsappOrderUrl = buildWhatsAppOrderUrl(confirmedOrder);
    const whatsappOrderText = buildWhatsAppOrderMessage(confirmedOrder);

    const handleCopyWhatsappMessage = async () => {
      try {
        await navigator.clipboard.writeText(whatsappOrderText);
        setCopiedWhatsappMsg(true);
        showToast('Formatted WhatsApp order message copied.');
        setTimeout(() => setCopiedWhatsappMsg(false), 2500);
      } catch {
        showToast('Could not copy automatically. Please use the Send via WhatsApp button.', 'error');
      }
    };

    return (
      <div className="bg-[#f0f5ee] min-h-screen py-12 px-4 lg:px-8">
        <div className="max-w-3xl mx-auto bg-white border border-[#e2e8e2] rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
          <div className="flex items-start gap-4 pb-6 border-b border-[#e2e8e2]">
            <div className="w-12 h-12 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                Order Received • Hanguk Eco Trade Lanka
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#171c18] mt-1">
                Thank you, {confirmedOrder.customerName}!
              </h1>
              <p className="text-xs sm:text-sm text-[#4a554a] mt-1">
                Order Reference:{' '}
                <strong className="font-mono text-[#1b5e20]">{confirmedOrder.orderId}</strong>
                {!user && (
                  <span className="ml-2 text-[11px] text-[#717a6d]">
                    (Saved to this browser session — sign in with Google anytime to sync orders to
                    your account)
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Direct WhatsApp Order Dispatch Box */}
          <div className="bg-[#e8f5e9]/70 border border-[#81c784] rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#1b5e20] flex items-center gap-2">
                  <MessageCircle className="w-4 h-4" />
                  <span>Direct WhatsApp Order Dispatch ({COMPANY_INFO.whatsappDisplay})</span>
                </h2>
                <p className="text-xs text-[#4a554a] mt-0.5">
                  Your order details have been formatted for WhatsApp. If WhatsApp did not open
                  automatically, click below to send your order now.
                </p>
              </div>
              <a
                href={whatsappOrderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Send via WhatsApp</span>
              </a>
            </div>

            <pre className="bg-white border border-[#e2e8e2] rounded-lg p-3 text-[11px] font-sans text-[#171c18] whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {whatsappOrderText}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4a554a]">
              <span>
                Official Support Email: <strong>{COMPANY_INFO.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyWhatsappMessage()}
                className="inline-flex items-center gap-1.5 font-bold text-[#1b5e20] hover:underline"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedWhatsappMsg ? 'Copied Message!' : 'Copy WhatsApp Message'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d] block">
                Islandwide Delivery Address
              </span>
              <p className="font-bold text-[#171c18]">{confirmedOrder.customerName}</p>
              <p className="text-[#4a554a]">{confirmedOrder.addressLine}</p>
              <p className="text-[#4a554a]">
                {confirmedOrder.city}, {confirmedOrder.district} District{' '}
                {confirmedOrder.postalCode ? `• ${confirmedOrder.postalCode}` : ''}
              </p>
              <p className="font-semibold text-[#171c18] pt-1">{confirmedOrder.customerPhone}</p>
            </div>

            <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#717a6d] block">
                Payment &amp; Status
              </span>
              <p className="font-bold text-[#171c18]">
                {confirmedOrder.paymentMethod === 'cod'
                  ? 'Cash on Delivery (COD)'
                  : 'Bank Transfer (HNB / BOC)'}
              </p>
              <p className="text-[#4a554a]">
                Order Status:{' '}
                <span className="font-bold uppercase text-[#1b5e20]">
                  {confirmedOrder.orderStatus}
                </span>
              </p>
              <p className="text-[#4a554a] tabular-nums">
                Total Payable:{' '}
                <strong className="text-base text-[#1b5e20]">
                  {formatLkr(confirmedOrder.total)}
                </strong>
              </p>
            </div>
          </div>

          {confirmedOrder.paymentMethod === 'bank_transfer' && (
            <div className="bg-[#f0f5ee] border border-[#a5d6a7] rounded-xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#1b5e20]">
                  <Building2 className="w-4 h-4" />
                  <span>Bank Transfer Instructions</span>
                </div>
                <span className="text-[11px] font-semibold text-[#1b5e20]">
                  Reference: <strong className="font-mono">{confirmedOrder.orderId}</strong>
                </span>
              </div>
              <p className="text-[#4a554a]">{BANK_TRANSFER_PLACEHOLDER.instructions}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="bg-white rounded-lg p-3.5 border border-[#e2e8e2] space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                    Primary Corporate Account
                  </div>
                  <p>
                    <span className="text-[#717a6d]">Bank:</span>{' '}
                    <strong className="text-[#171c18]">{BANK_TRANSFER_PLACEHOLDER.bankName}</strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Type:</span>{' '}
                    <strong className="text-[#171c18]">
                      {BANK_TRANSFER_PLACEHOLDER.accountType}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Name:</span>{' '}
                    <strong className="text-[#171c18]">
                      {BANK_TRANSFER_PLACEHOLDER.accountName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Number:</span>{' '}
                    <strong className="text-[#1b5e20] font-mono">
                      {BANK_TRANSFER_PLACEHOLDER.accountNumber}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Branch:</span>{' '}
                    <strong className="text-[#171c18]">{BANK_TRANSFER_PLACEHOLDER.branch}</strong>
                  </p>
                </div>

                <div className="bg-white rounded-lg p-3.5 border border-[#e2e8e2] space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                    Alternative Bank Account
                  </div>
                  <p>
                    <span className="text-[#717a6d]">Bank:</span>{' '}
                    <strong className="text-[#171c18]">
                      {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.bankName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Branch:</span>{' '}
                    <strong className="text-[#171c18]">
                      {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.branch}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Holder:</span>{' '}
                    <strong className="text-[#171c18]">
                      {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountHolder}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Number:</span>{' '}
                    <strong className="text-[#1b5e20] font-mono">
                      {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountNumber}
                    </strong>
                  </p>
                </div>
              </div>
            </div>
          )}

          {confirmedOrder.items && confirmedOrder.items.length > 0 && (
            <div className="border border-[#e2e8e2] rounded-xl overflow-hidden">
              <div className="bg-[#fafcfb] px-4 py-2.5 border-b border-[#e2e8e2] text-[11px] font-bold uppercase tracking-wider text-[#4a554a]">
                Order Line Items ({confirmedOrder.itemCount})
              </div>
              <div className="divide-y divide-[#e2e8e2]">
                {confirmedOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#171c18]">{item.productName}</p>
                      <p className="text-[#717a6d]">
                        {item.variantLabel} &times; {item.quantity}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums text-[#171c18]">
                      {formatLkr(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              href={user ? `/account/orders/${confirmedOrder.orderId}` : '/account/orders'}
              className="px-5 py-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              View Order Details
            </Link>
            <Link
              href="/shop"
              className="px-5 py-3 rounded-lg border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#fafcfb] min-h-screen">
      {/* Breadcrumb Bar */}
      <div className="bg-white border-b border-[#e2e8e2]">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-4 flex items-center gap-2 text-xs text-[#4a554a]">
          <Link href="/" className="hover:text-[#1b5e20]">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href="/cart" className="hover:text-[#1b5e20]">
            Cart
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-[#171c18]">Islandwide Checkout</span>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10">
        <div className="mb-8">
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c] block mb-1">
            Secure LKR Checkout • {COMPANY_INFO.legalEntity}
          </span>
          <h1 className="text-2xl lg:text-3xl font-extrabold text-[#171c18]">
            Delivery &amp; Payment Details
          </h1>
        </div>

        {hydratedCart.length === 0 ? (
          <div className="bg-white border border-[#e2e8e2] rounded-2xl p-10 text-center max-w-xl mx-auto">
            <ShoppingBag className="w-10 h-10 text-[#1b5e20] mx-auto mb-3" />
            <h2 className="text-lg font-extrabold text-[#171c18] mb-2">
              Your cart is currently empty
            </h2>
            <p className="text-xs text-[#4a554a] mb-5">
              Add Korean skincare, ramyun, or lifestyle items to your bag before checking out.
            </p>
            <Link
              href="/shop"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
            >
              <span>Browse Shop</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handlePlaceOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          >
            {/* Left Form Column */}
            <div className="lg:col-span-7 space-y-6">
              {/* Saved Address Selector for Signed-In Users */}
              {user && addresses.length > 0 && (
                <div className="bg-white border border-[#e2e8e2] rounded-2xl p-5 shadow-xs">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#388e3c] mb-3">
                    Saved Sri Lankan Delivery Addresses
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => applySavedAddress(addr.id)}
                        className="text-left p-3 rounded-xl border border-[#e2e8e2] hover:border-[#1b5e20] bg-[#fafcfb] transition-colors text-xs"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-[#171c18]">{addr.label}</span>
                          {addr.isDefault && (
                            <span className="text-[10px] font-bold uppercase bg-[#e8f5e9] text-[#1b5e20] px-1.5 py-0.5 rounded">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-[#4a554a] line-clamp-1">{addr.addressLine}</p>
                        <p className="text-[#717a6d]">
                          {addr.city}, {addr.district}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Recipient & Address Fields */}
              <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4">
                <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                  1. Recipient &amp; Sri Lanka Delivery Address
                </h2>

                {formError && (
                  <div className="bg-[#fff5f5] border border-[#f5c2c7] text-[#93000a] rounded-lg p-3 text-xs font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="chk-name"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      Full Name *
                    </label>
                    <input
                      id="chk-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Dilini Senanayake"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="chk-phone"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      Sri Lankan Mobile Number *
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+94 7X XXX XXXX"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="chk-email"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      Email Address *
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="chk-district"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      District (All 25 Supported) *
                    </label>
                    <select
                      id="chk-district"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-sm focus:outline-none focus:border-[#1b5e20]"
                    >
                      {SRI_LANKA_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="chk-city"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      City / Town *
                    </label>
                    <input
                      id="chk-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Colombo 07 / Nugegoda / Kandy"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="chk-postal"
                      className="block text-xs font-bold text-[#171c18] mb-1"
                    >
                      Postal Code (Optional)
                    </label>
                    <input
                      id="chk-postal"
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="e.g. 00700"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="chk-address"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Street Address / House &amp; Lane *
                  </label>
                  <input
                    id="chk-address"
                    type="text"
                    required
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="No. 42, Ward Place"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="chk-notes"
                    className="block text-xs font-bold text-[#171c18] mb-1"
                  >
                    Courier Delivery Notes (Optional)
                  </label>
                  <textarea
                    id="chk-notes"
                    rows={2}
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="Landmark, gate instructions, or preferred delivery time window..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
                  />
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4">
                <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                  2. Payment Method
                </h2>

                <div className="space-y-3">
                  {/* COD */}
                  <label
                    className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'cod'
                        ? 'border-[#1b5e20] bg-[#f0f5ee]'
                        : 'border-[#e2e8e2] hover:border-[#a5d6a7]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="mt-1 accent-[#1b5e20]"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#171c18] flex items-center gap-2">
                          <Truck className="w-4 h-4 text-[#1b5e20]" />
                          Cash on Delivery (COD)
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20]">
                          Recommended
                        </span>
                      </div>
                      <p className="text-xs text-[#4a554a] mt-1">
                        Pay in LKR cash directly to the domestic courier rider upon inspecting your
                        sealed parcel.
                      </p>
                    </div>
                  </label>

                  {/* Bank Transfer */}
                  <label
                    className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'bank_transfer'
                        ? 'border-[#1b5e20] bg-[#f0f5ee]'
                        : 'border-[#e2e8e2] hover:border-[#a5d6a7]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="bank_transfer"
                      checked={paymentMethod === 'bank_transfer'}
                      onChange={() => setPaymentMethod('bank_transfer')}
                      className="mt-1 accent-[#1b5e20]"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#171c18] flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#1b5e20]" />
                          Bank Transfer
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-white border border-[#e2e8e2] text-[#1b5e20]">
                          HNB &amp; BOC
                        </span>
                      </div>
                      <p className="text-xs text-[#4a554a] mt-1">
                        Transfer via LANKAQR / CEFT / Online Banking after order confirmation using
                        your Order ID reference.
                      </p>
                      {paymentMethod === 'bank_transfer' && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-[#4a554a]">
                          <div className="p-3 rounded-lg bg-white border border-[#e2e8e2] space-y-1">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                              Primary Corporate Account
                            </p>
                            <p>
                              <strong>Bank:</strong> {BANK_TRANSFER_PLACEHOLDER.bankName}
                            </p>
                            <p>
                              <strong>Account Type:</strong> {BANK_TRANSFER_PLACEHOLDER.accountType}
                            </p>
                            <p>
                              <strong>Account Name:</strong> {BANK_TRANSFER_PLACEHOLDER.accountName}
                            </p>
                            <p>
                              <strong>Account Number:</strong>{' '}
                              <span className="font-mono font-bold text-[#1b5e20]">
                                {BANK_TRANSFER_PLACEHOLDER.accountNumber}
                              </span>
                            </p>
                            <p>
                              <strong>Branch:</strong> {BANK_TRANSFER_PLACEHOLDER.branch}
                            </p>
                          </div>

                          <div className="p-3 rounded-lg bg-white border border-[#e2e8e2] space-y-1">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                              Alternative Bank Account
                            </p>
                            <p>
                              <strong>Bank:</strong>{' '}
                              {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.bankName}
                            </p>
                            <p>
                              <strong>Branch:</strong>{' '}
                              {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.branch}
                            </p>
                            <p>
                              <strong>Account Holder:</strong>{' '}
                              {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountHolder}
                            </p>
                            <p>
                              <strong>Account Number:</strong>{' '}
                              <span className="font-mono font-bold text-[#1b5e20]">
                                {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountNumber}
                              </span>
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Right Summary Column */}
            <aside className="lg:col-span-5 bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs sticky top-28 space-y-5">
              <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                Order Review ({cartCount} items)
              </h2>

              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {hydratedCart.map((line) => (
                  <div
                    key={line.item.id}
                    className="flex items-center gap-3 pb-3 border-b border-[#f0f5ee] last:border-b-0 last:pb-0"
                  >
                    <div className="w-12 h-12 rounded-lg bg-[#f5f7f5] border border-[#e2e8e2] shrink-0 flex items-center justify-center p-1">
                      {line.product.image ? (
                        <img
                          src={line.product.image}
                          alt={line.product.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : line.product.mainCategory === 'k-beauty' ? (
                        <Sparkles className="w-5 h-5 text-[#1b5e20]" />
                      ) : (
                        <Leaf className="w-5 h-5 text-[#1b5e20]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#171c18] line-clamp-1">
                        {line.product.name}
                      </p>
                      <p className="text-[11px] text-[#717a6d]">
                        {line.variantLabel} &times; {line.item.quantity}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold tabular-nums text-[#171c18]">
                      {formatLkr(line.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-b border-[#e2e8e2] py-4 text-sm tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-[#4a554a]">Merchandise Subtotal</span>
                  <span className="font-bold text-[#171c18]">{formatLkr(cartSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#4a554a]">Courier Fee ({district})</span>
                  <span className="font-bold text-[#1b5e20]">
                    {shippingFee === 0 ? 'FREE' : formatLkr(shippingFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#717a6d]">
                  <span>Sample Pricing Note</span>
                  <span>Includes Stitch Sample Rates</span>
                </div>
              </div>

              <div className="flex items-center justify-between tabular-nums">
                <span className="text-base font-bold text-[#171c18]">Total Payable</span>
                <span className="text-2xl font-extrabold text-[#1b5e20]">
                  {formatLkr(orderTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-4 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Validating & Placing Order...'
                    : `Place Order (${formatLkr(orderTotal)})`}
                </span>
              </button>

              <div className="bg-[#f0f5ee] rounded-xl p-3.5 flex items-start gap-2.5 text-[11px] text-[#4a554a]">
                <ShieldCheck className="w-4 h-4 text-[#1b5e20] shrink-0 mt-0.5" />
                <span>
                  Submitting formats your order details and sends them directly to our official
                  WhatsApp ({COMPANY_INFO.whatsappDisplay}). Sealed and dispatched by{' '}
                  <strong>{COMPANY_INFO.legalEntity}</strong>.
                </span>
              </div>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
}
