'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Heart, MapPin, Package, ShoppingBag, User } from 'lucide-react';
import { AccountShell } from '@/components/AccountShell';
import { useStore } from '@/components/StoreContext';
import { formatLkr } from '@/lib/catalog';
import { fetchCustomerOrders } from '@/lib/store-service';
import { OrderRecord } from '@/lib/types';

export default function AccountDashboardPage() {
  const { user, profile, addresses, wishlistIds, cartCount } = useStore();
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      await Promise.resolve();
      if (!active) return;
      setLoadingOrders(true);
      try {
        const list = await fetchCustomerOrders(user.uid);
        if (active) setRecentOrders(list.slice(0, 3));
      } catch {
        if (active) setRecentOrders([]);
      } finally {
        if (active) setLoadingOrders(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <AccountShell
      title={`Welcome back${profile?.displayName ? `, ${profile.displayName}` : ''}`}
      subtitle="Manage your Sri Lankan delivery details, track orders, and review saved Korean essentials."
    >
      {/* Quick Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          href="/account/orders"
          className="bg-white border border-[#e2e8e2] hover:border-[#1b5e20] rounded-2xl p-5 shadow-xs transition-colors"
        >
          <div className="flex items-center justify-between text-[#1b5e20] mb-3">
            <Package className="w-5 h-5" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <span className="text-2xl font-extrabold text-[#171c18] tabular-nums block">
            {loadingOrders ? '...' : recentOrders.length}
          </span>
          <span className="text-xs font-semibold text-[#4a554a]">Recent Orders</span>
        </Link>

        <Link
          href="/account/profile"
          className="bg-white border border-[#e2e8e2] hover:border-[#1b5e20] rounded-2xl p-5 shadow-xs transition-colors"
        >
          <div className="flex items-center justify-between text-[#1b5e20] mb-3">
            <MapPin className="w-5 h-5" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <span className="text-2xl font-extrabold text-[#171c18] tabular-nums block">
            {addresses.length}
          </span>
          <span className="text-xs font-semibold text-[#4a554a]">Saved Delivery Addresses</span>
        </Link>

        <Link
          href="/account/wishlist"
          className="bg-white border border-[#e2e8e2] hover:border-[#1b5e20] rounded-2xl p-5 shadow-xs transition-colors"
        >
          <div className="flex items-center justify-between text-[#1b5e20] mb-3">
            <Heart className="w-5 h-5" />
            <ArrowRight className="w-4 h-4" />
          </div>
          <span className="text-2xl font-extrabold text-[#171c18] tabular-nums block">
            {wishlistIds.length}
          </span>
          <span className="text-xs font-semibold text-[#4a554a]">Saved Wishlist Items</span>
        </Link>
      </div>

      {/* Recent Orders */}
      <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#171c18]">Recent Order Activity</h2>
          <Link href="/account/orders" className="text-xs font-bold text-[#1b5e20] hover:underline">
            View All Orders &rarr;
          </Link>
        </div>

        {loadingOrders ? (
          <p className="text-xs text-[#4a554a]">Loading orders...</p>
        ) : recentOrders.length === 0 ? (
          <div className="bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-6 text-center space-y-3">
            <ShoppingBag className="w-8 h-8 text-[#388e3c] mx-auto" />
            <p className="text-xs text-[#4a554a]">
              You haven&apos;t placed an order on this account yet.
              {cartCount > 0 ? ` You currently have ${cartCount} item(s) waiting in your cart.` : ''}
            </p>
            <Link
              href={cartCount > 0 ? '/checkout' : '/shop'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
            >
              <span>{cartCount > 0 ? 'Proceed to Checkout' : 'Explore Korean Imports'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8e2]">
            {recentOrders.map((order) => (
              <div
                key={order.orderId}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <Link
                    href={`/account/orders/${order.orderId}`}
                    className="font-mono font-bold text-[#1b5e20] hover:underline"
                  >
                    {order.orderId}
                  </Link>
                  <p className="text-[#717a6d]">
                    {new Date(order.createdAt).toLocaleDateString()} • {order.district} District •{' '}
                    {order.itemCount} item(s)
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] font-bold uppercase text-[10px]">
                    {order.orderStatus}
                  </span>
                  <span className="font-extrabold tabular-nums text-[#171c18]">
                    {formatLkr(order.total)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Profile Summary */}
      <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div className="text-xs">
            <p className="font-bold text-[#171c18]">Account Contact &amp; District</p>
            <p className="text-[#4a554a] mt-0.5">
              {profile?.phone || 'No mobile number saved'} • Preferred District:{' '}
              {profile?.preferredDistrict || 'Colombo'}
            </p>
          </div>
        </div>
        <Link
          href="/account/profile"
          className="px-4 py-2 rounded-lg border border-[#1b5e20] text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold uppercase tracking-wider transition-colors self-start sm:self-auto"
        >
          Update Profile
        </Link>
      </div>
    </AccountShell>
  );
}
