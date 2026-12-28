'use client';

import React, { useMemo, useRef, useState } from 'react';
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
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  buildWhatsAppOrderMessage,
  formatLkr,
  SRI_LANKA_DISTRICTS,
} from '@/lib/catalog';
import { saveGuestOrderLocal, savePublicOrder } from '@/lib/store-service';
import { toSafeUserMessage } from '@/lib/security';
import { OrderRecord, PaymentMethod } from '@/lib/types';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { useStore } from '@/components/StoreContext';

export default function CheckoutPage() {
  const { contactSettings, footerSettings, calculateShipping, websiteSettings } = useCms();
  const { hydratedCart, cartCount, cartSubtotal, emptyCart, showToast } = useStore();

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [promoInput, setPromoInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount: number;
    description?: string;
  } | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [copiedWhatsappMsg, setCopiedWhatsappMsg] = useState(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  const createAttemptNonce = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `chk_${crypto.randomUUID().replace(/-/g, '')}`;
    }
    return `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  };

  const hasInvalidCartItems = useMemo(
    () => hydratedCart.some((line) => line.hasInvalidVariant),
    [hydratedCart]
  );

  const checkoutSignature = useMemo(
    () =>
      JSON.stringify({
        customerName,
        customerEmail,
        customerPhone,
        district,
        city,
        addressLine,
        postalCode,
        deliveryNotes,
        paymentMethod,
        coupon: appliedCoupon?.code || '',
        items: hydratedCart.map((l) => `${l.product.id}:${l.item.variantId}:${l.item.quantity}`),
      }),
    [
      addressLine,
      appliedCoupon?.code,
      city,
      customerEmail,
      customerName,
      customerPhone,
      deliveryNotes,
      district,
      hydratedCart,
      paymentMethod,
      postalCode,
    ]
  );

  const getIdempotencyKey = () => {
    if (idempotencyRef.current && idempotencyRef.current.signature === checkoutSignature) {
      return idempotencyRef.current.key;
    }
    const nextKey = createAttemptNonce();
    idempotencyRef.current = { signature: checkoutSignature, key: nextKey };
    return nextKey;
  };

  const shippingFee = calculateShipping(cartSubtotal, district);
  const activeDiscount = Math.min(cartSubtotal, appliedCoupon?.discount || 0);
  const orderTotal = Math.max(0, cartSubtotal + shippingFee - activeDiscount);

  const handleApplyCoupon = async () => {
    const cleaned = promoInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleaned) {
      setCouponError('Enter a promo code to apply.');
      return;
    }
    if (hydratedCart.length === 0 || couponChecking) return;

    setCouponChecking(true);
    setCouponError(null);
    try {
      const res = await fetch('/api/orders/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previewCouponOnly: true,
          couponCode: cleaned,
          district,
          items: hydratedCart.map((line) => ({
            productId: line.product.id,
            variantId: line.item.variantId,
            quantity: line.item.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.preview || !data.couponCode) {
        setAppliedCoupon(null);
        setCouponError(data.error || 'Promo code could not be applied.');
        return;
      }
      setAppliedCoupon({
        code: data.couponCode,
        discount: Number(data.discount || 0),
        description: data.couponDescription,
      });
      setPromoInput(data.couponCode);
      idempotencyRef.current = null;
      showToast(`Promo code ${data.couponCode} applied (-${formatLkr(Number(data.discount || 0))}).`);
    } catch {
      setCouponError('Unable to verify promo code right now.');
    } finally {
      setCouponChecking(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setPromoInput('');
    setCouponError(null);
    idempotencyRef.current = null;
  };

  const makeWhatsAppUrlForOrder = (order: OrderRecord) => {
    const msg = buildWhatsAppOrderMessage(order);
    const num = (contactSettings.whatsappNumber || '94770847071').replace(/[^\d]/g, '');
    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || hydratedCart.length === 0) return;
    if (hasInvalidCartItems) {
      setFormError(
        'One or more items in your cart use an unavailable variation. Please remove them and re-select an active option.'
      );
      return;
    }
    setFormError(null);
    setSubmitting(true);

    try {
      const validateRes = await fetch('/api/orders/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: getIdempotencyKey(),
          customerName,
          customerEmail,
          customerPhone,
          district,
          city,
          addressLine,
          postalCode,
          deliveryNotes,
          couponCode: appliedCoupon?.code || undefined,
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

      const nowIso = new Date().toISOString();
      const created: OrderRecord = {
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
        couponCode: payload.couponCode || undefined,
        subtotal: payload.subtotal,
        shippingFee: payload.shippingFee,
        discount: payload.discount,
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        paymentStatus: payload.paymentStatus,
        orderStatus: 'pending',
        stockDeducted: false,
        itemCount: payload.itemCount,
        createdAt: nowIso,
        updatedAt: nowIso,
        items: payload.items.map(
          (item: {
            id: string;
            productId: string;
            productName: string;
            variantId?: string;
            sku?: string;
            variantLabel: string;
            variantAttributes?: Array<{ name: string; value: string }>;
            unitPrice: number;
            quantity: number;
            lineTotal: number;
          }) => ({
            ...item,
            orderId: payload.orderId,
            customerId: 'guest_session',
          })
        ),
      };
      await savePublicOrder(created);
      saveGuestOrderLocal(created);

      idempotencyRef.current = null;
      await emptyCart();
      setConfirmedOrder(created);

      const whatsappUrl = makeWhatsAppUrlForOrder(created);
      let openedWhatsapp = false;
      try {
        const waAnchor = document.createElement('a');
        waAnchor.href = whatsappUrl;
        waAnchor.target = '_blank';
        waAnchor.rel = 'noopener noreferrer';
        document.body.appendChild(waAnchor);
        waAnchor.click();
        waAnchor.remove();
        openedWhatsapp = true;
      } catch {
        openedWhatsapp = false;
      }

      showToast(
        openedWhatsapp
          ? `Order ${created.orderId} saved & dashboard notified! Review and tap Send in WhatsApp to dispatch your order.`
          : `Order ${created.orderId} saved & dashboard notified! Use the Send via WhatsApp button below to send your order.`
      );
    } catch (err: unknown) {
      idempotencyRef.current = null;
      setFormError(
        toSafeUserMessage(
          err,
          'Unable to submit order to store database. Your cart was preserved — please try again.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const whatsappOrderUrl = makeWhatsAppUrlForOrder(confirmedOrder);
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
        <div className="max-w-3xl mx-auto bg-white border border-[#e2e8e2] rounded-2xl p-5 sm:p-10 shadow-sm space-y-6">
          <div className="flex items-start gap-3 sm:gap-4 pb-6 border-b border-[#e2e8e2]">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#388e3c]">
                Order Received • Hanguk Eco Trade Lanka
              </span>
              <h1 className="text-xl sm:text-3xl font-extrabold text-[#171c18] mt-1 break-words">
                Thank you, {confirmedOrder.customerName}!
              </h1>
              <p className="text-xs sm:text-sm text-[#4a554a] mt-1 break-words">
                Order Reference:{' '}
                <strong className="font-mono text-[#1b5e20] break-all">{confirmedOrder.orderId}</strong>
                <span className="block sm:inline sm:ml-2 text-[11px] text-[#717a6d]">
                  (Saved in store system &amp; this browser session)
                </span>
              </p>
            </div>
          </div>

          {/* Direct WhatsApp Order Dispatch Box */}
          <div className="bg-[#e8f5e9]/70 border border-[#81c784] rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#1b5e20] flex items-center gap-2">
                  <MessageCircle className="w-4 h-4" />
                  <span>Direct WhatsApp Order Dispatch ({contactSettings.whatsappDisplay})</span>
                </h2>
                <p className="text-xs text-[#4a554a] mt-0.5">
                  Your order is saved and a live alert has been sent to the dashboard. Review the
                  pre-filled WhatsApp message below and tap <strong>Send</strong> in WhatsApp. If
                  WhatsApp did not open automatically, click the button to retry or copy the message.
                </p>
              </div>
              <a
                href={whatsappOrderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{contactSettings.whatsappButtonLabel || 'Send via WhatsApp'}</span>
              </a>
            </div>

            <pre className="bg-white border border-[#e2e8e2] rounded-lg p-3 text-[11px] font-sans text-[#171c18] whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {whatsappOrderText}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4a554a]">
              <span>
                Official Support Email: <strong>{contactSettings.email}</strong>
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
                Items Payable:{' '}
                <strong className="text-base text-[#1b5e20]">
                  {formatLkr(confirmedOrder.total)}
                </strong>
                {confirmedOrder.discount > 0 && (
                  <span className="ml-2 text-[11px] font-bold text-[#388e3c]">
                    (Saved {formatLkr(confirmedOrder.discount)}
                    {confirmedOrder.couponCode ? ` • ${confirmedOrder.couponCode}` : ''})
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[#4a554a]">
                Courier Fee:{' '}
                <strong className="text-[#1b5e20]">
                  {confirmedOrder.shippingFee > 0
                    ? formatLkr(confirmedOrder.shippingFee)
                    : 'Determined based on product weight after weighing & assessment.'}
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
              <p className="text-[#4a554a]">{contactSettings.bankInstructions}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="bg-white rounded-lg p-3.5 border border-[#e2e8e2] space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                    Primary Corporate Account
                  </div>
                  <p>
                    <span className="text-[#717a6d]">Bank:</span>{' '}
                    <strong className="text-[#171c18]">{contactSettings.primaryBank.bankName}</strong>
                  </p>
                  {contactSettings.primaryBank.accountType && (
                    <p>
                      <span className="text-[#717a6d]">Account Type:</span>{' '}
                      <strong className="text-[#171c18]">
                        {contactSettings.primaryBank.accountType}
                      </strong>
                    </p>
                  )}
                  <p>
                    <span className="text-[#717a6d]">Account Name:</span>{' '}
                    <strong className="text-[#171c18]">
                      {contactSettings.primaryBank.accountName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Number:</span>{' '}
                    <strong className="text-[#1b5e20] font-mono">
                      {contactSettings.primaryBank.accountNumber}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Branch:</span>{' '}
                    <strong className="text-[#171c18]">{contactSettings.primaryBank.branch}</strong>
                  </p>
                </div>

                <div className="bg-white rounded-lg p-3.5 border border-[#e2e8e2] space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                    Alternative Bank Account
                  </div>
                  <p>
                    <span className="text-[#717a6d]">Bank:</span>{' '}
                    <strong className="text-[#171c18]">
                      {contactSettings.secondaryBank.bankName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Branch:</span>{' '}
                    <strong className="text-[#171c18]">
                      {contactSettings.secondaryBank.branch}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Holder:</span>{' '}
                    <strong className="text-[#171c18]">
                      {contactSettings.secondaryBank.accountHolder}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[#717a6d]">Account Number:</span>{' '}
                    <strong className="text-[#1b5e20] font-mono">
                      {contactSettings.secondaryBank.accountNumber}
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
                    className="px-4 py-3 flex items-start sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#171c18] break-words">{item.productName}</p>
                      <p className="text-[#717a6d] break-words">
                        {item.variantLabel} &times; {item.quantity}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums text-[#171c18] shrink-0">
                      {formatLkr(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              href="/track-order"
              className="px-5 py-3 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Track Order Status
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
            Secure LKR Checkout • {footerSettings.legalEntity}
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
              {/* Recipient & Address Fields */}
              <div className="bg-white border border-[#e2e8e2] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
                <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                  1. Recipient &amp; Sri Lanka Delivery Address
                </h2>

                {hasInvalidCartItems && (
                  <div className="bg-[#fff5f5] border border-[#f5c2c7] text-[#93000a] rounded-lg p-3 text-xs font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      One or more items in your cart use an unavailable variation. Please return to
                      your{' '}
                      <Link href="/cart" className="underline font-bold">
                        cart
                      </Link>{' '}
                      to remove them and re-select an active option.
                    </span>
                  </div>
                )}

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
              <div className="bg-white border border-[#e2e8e2] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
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
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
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
                              <strong>Bank:</strong> {contactSettings.primaryBank.bankName}
                            </p>
                            {contactSettings.primaryBank.accountType && (
                              <p>
                                <strong>Account Type:</strong>{' '}
                                {contactSettings.primaryBank.accountType}
                              </p>
                            )}
                            <p>
                              <strong>Account Name:</strong>{' '}
                              {contactSettings.primaryBank.accountName}
                            </p>
                            <p>
                              <strong>Account Number:</strong>{' '}
                              <span className="font-mono font-bold text-[#1b5e20]">
                                {contactSettings.primaryBank.accountNumber}
                              </span>
                            </p>
                            <p>
                              <strong>Branch:</strong> {contactSettings.primaryBank.branch}
                            </p>
                          </div>

                          <div className="p-3 rounded-lg bg-white border border-[#e2e8e2] space-y-1">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                              Alternative Bank Account
                            </p>
                            <p>
                              <strong>Bank:</strong> {contactSettings.secondaryBank.bankName}
                            </p>
                            <p>
                              <strong>Branch:</strong> {contactSettings.secondaryBank.branch}
                            </p>
                            <p>
                              <strong>Account Holder:</strong>{' '}
                              {contactSettings.secondaryBank.accountHolder}
                            </p>
                            <p>
                              <strong>Account Number:</strong>{' '}
                              <span className="font-mono font-bold text-[#1b5e20]">
                                {contactSettings.secondaryBank.accountNumber}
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
            <aside className="lg:col-span-5 bg-white border border-[#e2e8e2] rounded-2xl p-4 sm:p-6 shadow-xs lg:sticky lg:top-28 space-y-5">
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
                        <StoreImage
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
                      <p className={`text-[11px] break-words ${line.hasInvalidVariant ? 'text-[#93000a] font-semibold' : 'text-[#717a6d]'}`}>
                        {line.variantLabel} &times; {line.item.quantity}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold tabular-nums text-[#171c18] shrink-0">
                      {formatLkr(line.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Promo / Coupon Code */}
              <div className="border-t border-[#e2e8e2] pt-4 space-y-2">
                <label
                  htmlFor="chk-promo"
                  className="text-[11px] font-bold uppercase tracking-wider text-[#4a554a] flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5 text-[#1b5e20]" />
                  <span>Promo / Coupon Code (Optional)</span>
                </label>

                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-extrabold text-[#1b5e20]">
                        {appliedCoupon.code}
                      </span>
                      <span className="text-[#388e3c] font-bold ml-2 tabular-nums">
                        (-{formatLkr(activeDiscount)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-[#4a554a] hover:text-[#93000a] p-1"
                      aria-label="Remove promo code"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      id="chk-promo"
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Enter promo code"
                      className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#e2e8e2] text-xs font-mono uppercase focus:outline-none focus:border-[#1b5e20]"
                    />
                    <button
                      type="button"
                      disabled={couponChecking}
                      onClick={() => void handleApplyCoupon()}
                      className="h-10 px-4 shrink-0 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#1b5e20] hover:text-white text-[#1b5e20] text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {couponChecking ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                )}

                {couponError && (
                  <p className="text-[11px] font-semibold text-[#93000a]">{couponError}</p>
                )}
              </div>

              <div className="space-y-2 border-t border-b border-[#e2e8e2] py-4 text-sm tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-[#4a554a]">Merchandise Subtotal</span>
                  <span className="font-bold text-[#171c18]">{formatLkr(cartSubtotal)}</span>
                </div>
                {activeDiscount > 0 && (
                  <div className="flex items-center justify-between text-[#1b5e20]">
                    <span>
                      Promo Discount{appliedCoupon ? ` (${appliedCoupon.code})` : ''}
                    </span>
                    <span className="font-bold">-{formatLkr(activeDiscount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#4a554a]">Courier Fee ({district})</span>
                  <span className="font-bold text-xs text-[#1b5e20] text-right">
                    {shippingFee === 0 ? 'Assessed by weight' : formatLkr(shippingFee)}
                  </span>
                </div>
                <p className="text-[11px] text-[#4a554a] pt-1 leading-relaxed">
                  {websiteSettings.weightBasedDeliveryNote ||
                    'Delivery fees are determined based on the weight of the products after parcel packing and assessment.'}
                </p>
              </div>

              <div className="flex items-center justify-between tabular-nums">
                <div>
                  <span className="text-base font-bold text-[#171c18] block">Items Total</span>
                  <span className="text-[11px] text-[#717a6d]">
                    + weight-based courier charge
                  </span>
                </div>
                <span className="text-2xl font-extrabold text-[#1b5e20]">
                  {formatLkr(orderTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting || hasInvalidCartItems}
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
                  Submitting sends your order alert immediately to our store dashboard and opens
                  our official WhatsApp ({contactSettings.whatsappDisplay}) with your formatted order
                  details. Sealed and dispatched by <strong>{footerSettings.legalEntity}</strong>.
                </span>
              </div>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
}
