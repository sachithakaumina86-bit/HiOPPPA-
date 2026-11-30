'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Heart,
  LayoutDashboard,
  LogOut,
  Package,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { useStore } from './StoreContext';

interface AccountShellProps {
  title: string;
  subtitle?: string;
  allowGuestView?: boolean;
  children: React.ReactNode;
}

export function AccountShell({
  title,
  subtitle,
  allowGuestView = false,
  children,
}: AccountShellProps) {
  const pathname = usePathname();
  const { user, authReady, profile, signInWithGoogle, logout, wishlistIds } = useStore();

  const navLinks = [
    { href: '/account', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/account/profile', label: 'Profile & Addresses', icon: User },
    { href: '/account/orders', label: 'Orders & Tracking', icon: Package },
    { href: '/account/wishlist', label: `Wishlist (${wishlistIds.length})`, icon: Heart },
  ];

  if (!authReady) {
    return (
      <div className="bg-[#fafcfb] min-h-[65vh] flex items-center justify-center text-xs text-[#4a554a]">
        Loading your HI OPPA account...
      </div>
    );
  }

  if (!user && !allowGuestView) {
    return (
      <div className="bg-[#f0f5ee] min-h-[75vh] py-14 px-4 flex items-center justify-center">
        <div className="max-w-md w-full bg-white border border-[#e2e8e2] rounded-2xl p-8 text-center shadow-sm space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#171c18]">Sign In Required</h1>
            <p className="text-xs text-[#4a554a] mt-1.5 leading-relaxed">
              Sign in with Google to view your HI OPPA customer profile, saved Sri Lankan addresses,
              and Firestore-synced order history.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full py-3.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
          >
            <UserCheck className="w-4 h-4" />
            <span>Continue with Google</span>
          </button>
          <div className="flex items-center justify-center gap-4 text-xs pt-2 border-t border-[#e2e8e2]">
            <Link href="/account/wishlist" className="font-semibold text-[#1b5e20] hover:underline">
              View Guest Wishlist
            </Link>
            <Link href="/account/orders" className="font-semibold text-[#1b5e20] hover:underline">
              View Guest Orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#fafcfb] min-h-screen py-10 px-4 lg:px-8">
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-[#e2e8e2] rounded-2xl p-5 shadow-xs space-y-5">
          <div className="pb-4 border-b border-[#e2e8e2]">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#388e3c]">
              {user ? 'Verified Customer' : 'Guest Session'}
            </span>
            <h2 className="text-base font-extrabold text-[#171c18] mt-0.5 truncate">
              {profile?.displayName || user?.displayName || 'HI OPPA Shopper'}
            </h2>
            {user?.email && <p className="text-xs text-[#717a6d] truncate">{user.email}</p>}
          </div>

          <nav className="space-y-1.5" aria-label="Account navigation">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/account'
                  ? pathname === '/account'
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#1b5e20] text-white'
                      : 'text-[#4a554a] hover:bg-[#f0f5ee] hover:text-[#1b5e20]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-[#e2e8e2]">
            {user ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full py-2.5 px-3 rounded-xl border border-[#e2e8e2] text-xs font-bold text-[#93000a] hover:bg-[#fff5f5] transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="w-full py-2.5 px-3 rounded-xl bg-[#1b5e20] text-white text-xs font-bold hover:bg-[#388e3c] transition-colors flex items-center justify-center gap-2"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <section className="lg:col-span-9 space-y-6">
          <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs">
            <h1 className="text-2xl font-extrabold text-[#171c18]">{title}</h1>
            {subtitle && <p className="text-xs text-[#4a554a] mt-1">{subtitle}</p>}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}
