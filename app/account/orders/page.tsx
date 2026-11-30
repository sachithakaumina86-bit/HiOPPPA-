'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Package } from 'lucide-react';
import { AccountShell } from '@/components/AccountShell';
import { useStore } from '@/components/StoreContext';
import { formatLkr } from '@/lib/catalog';
import { fetchCustomerOrders, getGuestOrdersLocal } from '@/lib/store-service';
import { OrderRecord } from '@/lib/types';

export default function AccountOrdersPage() {
  const { user, authReady } = useStore();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const loadOrders = async () => {
      await Promise.resolve();
      if (!active) return;
      const guestOrders = getGuestOrdersLocal();

      if (!user) {
        setOrders(guestOrders);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const cloudOrders = await fetchCustomerOrders(user.uid);
        if (!active) return;
        const map = new Map<string, OrderRecord>();
        cloudOrders.forEach((o) => map.set(o.orderId, o));
        guestOrders.forEach((o) => {
          if (!map.has(o.orderId)) map.set(o.orderId, o);
        });
        setOrders(Array.from(map.values()));
      } catch {
        if (active) setOrders(guestOrders);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOrders();

    return () => {
      active = false;
    };
  }, [authReady, user]);

  return (
    <AccountShell
      title="Order History & Tracking"
      subtitle="Review all confirmed HI OPPA purchases across Sri Lanka, payment status, and dispatch tracking."
      allowGuestView
    >
      {loading ? (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-8 text-xs text-[#4a554a]">
          Loading order records...
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-10 text-center space-y-4">
          <Package className="w-10 h-10 text-[#1b5e20] mx-auto" />
          <div>
            <h2 className="text-base font-extrabold text-[#171c18]">No orders found yet</h2>
            <p className="text-xs text-[#4a554a] mt-1">
              {user
                ? 'Orders placed while signed in appear here automatically.'
                : 'Guest orders placed in this browser session appear here. Sign in with Google for cloud order sync.'}
            </p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
          >
            <span>Browse Shop</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.orderId}
              className="bg-white border border-[#e2e8e2] rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-extrabold text-sm text-[#1b5e20]">
                    {order.orderId}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20]">
                    {order.orderStatus}
                  </span>
                  <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-[#f5f7f5] text-[#4a554a] border border-[#e2e8e2]">
                    {order.paymentMethod === 'cod' ? 'COD' : 'Bank Transfer'}
                  </span>
                </div>
                <p className="text-xs text-[#4a554a]">
                  Placed {new Date(order.createdAt).toLocaleString()} • {order.city},{' '}
                  {order.district} District • {order.itemCount} item(s)
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="text-left sm:text-right tabular-nums">
                  <span className="text-[10px] uppercase text-[#717a6d] block">Total</span>
                  <span className="text-base font-extrabold text-[#171c18]">
                    {formatLkr(order.total)}
                  </span>
                </div>
                <Link
                  href={`/account/orders/${order.orderId}`}
                  className="px-4 py-2 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Details &rarr;
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </AccountShell>
  );
}
