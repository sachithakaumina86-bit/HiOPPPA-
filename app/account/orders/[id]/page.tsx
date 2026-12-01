'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Building2, CheckCircle2, MapPin, Package, XCircle } from 'lucide-react';
import { AccountShell } from '@/components/AccountShell';
import { useStore } from '@/components/StoreContext';
import { BANK_TRANSFER_PLACEHOLDER, formatLkr } from '@/lib/catalog';
import {
  cancelCustomerPendingOrder,
  fetchCustomerOrderById,
  getGuestOrdersLocal,
  saveGuestOrderLocal,
} from '@/lib/store-service';
import { OrderRecord } from '@/lib/types';

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { user, authReady, showToast } = useStore();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const loadOrder = async () => {
      await Promise.resolve();
      if (!active) return;
      const guestMatch = getGuestOrdersLocal().find((o) => o.orderId === id) || null;

      if (!user) {
        setOrder(guestMatch);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const found = await fetchCustomerOrderById(user.uid, id);
        if (active) setOrder(found || guestMatch);
      } catch {
        if (active) setOrder(guestMatch);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOrder();

    return () => {
      active = false;
    };
  }, [authReady, id, user]);

  const handleCancelOrder = async () => {
    if (!order || order.orderStatus !== 'pending' || cancelling) return;
    setCancelling(true);
    try {
      if (user && order.customerId === user.uid) {
        await cancelCustomerPendingOrder(order.orderId);
      } else {
        saveGuestOrderLocal({ ...order, orderStatus: 'cancelled', updatedAt: new Date().toISOString() });
      }
      setOrder((prev) => (prev ? { ...prev, orderStatus: 'cancelled' } : prev));
      showToast(`Order ${order.orderId} cancelled.`, 'info');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <AccountShell
      title={`Order ${id}`}
      subtitle="Full digital invoice, Sri Lankan courier destination, and status details."
      allowGuestView
    >
      <div>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1b5e20] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to All Orders</span>
        </Link>
      </div>

      {loading ? (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-8 text-xs text-[#4a554a]">
          Loading order invoice...
        </div>
      ) : !order ? (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-[#717a6d] mx-auto" />
          <h2 className="text-base font-extrabold text-[#171c18]">Order Not Found</h2>
          <p className="text-xs text-[#4a554a]">
            We could not locate an order with reference <strong className="font-mono">{id}</strong>{' '}
            in your signed-in account or browser session.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#e2e8e2]">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#388e3c] block">
                Digital Receipt
              </span>
              <h2 className="text-xl font-extrabold font-mono text-[#171c18]">{order.orderId}</h2>
              <p className="text-xs text-[#717a6d]">
                Created: {new Date(order.createdAt).toLocaleString()}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase ${
                  order.orderStatus === 'cancelled'
                    ? 'bg-[#fff5f5] text-[#93000a] border border-[#f5c2c7]'
                    : 'bg-[#e8f5e9] text-[#1b5e20]'
                }`}
              >
                {order.orderStatus === 'cancelled' ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{order.orderStatus}</span>
              </span>

              {order.orderStatus === 'pending' && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancelOrder()}
                  className="px-3.5 py-1.5 rounded-lg border border-[#ba1a1a] text-[#ba1a1a] hover:bg-[#fff5f5] text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {cancelling ? 'Cancelling...' : 'Cancel Pending Order'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c] flex items-center gap-1.5 mb-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>Delivery Destination</span>
              </span>
              <p className="font-bold text-[#171c18]">{order.customerName}</p>
              <p className="text-[#4a554a]">{order.addressLine}</p>
              <p className="text-[#4a554a]">
                {order.city}, {order.district} District{' '}
                {order.postalCode ? `• ${order.postalCode}` : ''}
              </p>
              <p className="font-semibold text-[#171c18] pt-1">{order.customerPhone}</p>
              {order.deliveryNotes && (
                <p className="text-[#717a6d] italic pt-1">Note: {order.deliveryNotes}</p>
              )}
            </div>

            <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4 space-y-2 tabular-nums">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#388e3c] block">
                Payment Breakdown
              </span>
              <div className="flex justify-between">
                <span className="text-[#4a554a]">Payment Method</span>
                <strong className="text-[#171c18]">
                  {order.paymentMethod === 'cod' ? 'Cash on Delivery (COD)' : 'Bank Transfer'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4a554a]">Subtotal</span>
                <span className="font-bold">{formatLkr(order.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4a554a]">Shipping ({order.district})</span>
                <span className="font-bold text-[#1b5e20]">
                  {order.shippingFee === 0 ? 'FREE' : formatLkr(order.shippingFee)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#e2e8e2] text-sm">
                <span className="font-bold text-[#171c18]">Total</span>
                <span className="font-extrabold text-[#1b5e20]">{formatLkr(order.total)}</span>
              </div>
            </div>
          </div>

          {order.paymentMethod === 'bank_transfer' && order.orderStatus !== 'cancelled' && (
            <div className="bg-[#f0f5ee] border border-[#a5d6a7] rounded-xl p-4 text-xs space-y-2.5">
              <div className="flex items-center gap-1.5 font-bold text-[#1b5e20]">
                <Building2 className="w-4 h-4" />
                <span>Bank Transfer Reference Details</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-[#4a554a]">
                <div className="bg-white rounded-lg p-3 border border-[#e2e8e2] space-y-0.5">
                  <p>
                    <strong>Bank:</strong> {BANK_TRANSFER_PLACEHOLDER.bankName} (
                    {BANK_TRANSFER_PLACEHOLDER.accountType})
                  </p>
                  <p>
                    <strong>Account Name:</strong> {BANK_TRANSFER_PLACEHOLDER.accountName}
                  </p>
                  <p>
                    <strong>Account Number:</strong>{' '}
                    <span className="font-mono font-bold text-[#1b5e20]">
                      {BANK_TRANSFER_PLACEHOLDER.accountNumber}
                    </span>{' '}
                    • <strong>Branch:</strong> {BANK_TRANSFER_PLACEHOLDER.branch}
                  </p>
                </div>
                <div className="bg-white rounded-lg p-3 border border-[#e2e8e2] space-y-0.5">
                  <p>
                    <strong>Bank:</strong> {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.bankName}
                  </p>
                  <p>
                    <strong>Account Holder:</strong>{' '}
                    {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountHolder}
                  </p>
                  <p>
                    <strong>Account Number:</strong>{' '}
                    <span className="font-mono font-bold text-[#1b5e20]">
                      {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountNumber}
                    </span>{' '}
                    • <strong>Branch:</strong> {BANK_TRANSFER_PLACEHOLDER.secondaryAccount.branch}
                  </p>
                </div>
              </div>
            </div>
          )}

          {order.items && order.items.length > 0 && (
            <div className="border border-[#e2e8e2] rounded-xl overflow-hidden">
              <div className="bg-[#fafcfb] px-4 py-2.5 border-b border-[#e2e8e2] text-[11px] font-bold uppercase tracking-wider text-[#4a554a]">
                Items Ordered ({order.itemCount})
              </div>
              <div className="divide-y divide-[#e2e8e2]">
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#171c18]">{item.productName}</p>
                      <p className="text-[#717a6d]">
                        {item.variantLabel} &times; {item.quantity} ({formatLkr(item.unitPrice)}{' '}
                        each)
                      </p>
                    </div>
                    <span className="font-extrabold tabular-nums text-[#171c18]">
                      {formatLkr(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </AccountShell>
  );
}
