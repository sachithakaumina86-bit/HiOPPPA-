'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Heart,
  Headphones,
  Menu,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react';
import { formatLkr } from '@/lib/catalog';
import { toTelHref, toWhatsAppHref } from '@/lib/cms-service';
import { toSafeHref } from '@/lib/security';
import { buildSkincareAdviceWhatsAppUrl } from '@/lib/skincare';
import { useCms } from './CmsContext';
import { StoreImage } from './StoreImage';
import { useStore } from './StoreContext';

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    products,
    navigation,
    contactSettings,
    resolvedContactNumbers,
    websiteSettings,
    footerSettings,
  } = useCms();
  const { cartCount, wishlistIds, setCartDrawerOpen, showToast } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const liveSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          p.mainCategoryLabel.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [products, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchFocused(false);
    setMobileMenuOpen(false);
    if (q) {
      router.push(`/search?q=${encodeURIComponent(q)}`);
    } else {
      router.push('/shop');
    }
  };

  const navLinkClass = (href: string) => {
    const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
    return active
      ? 'text-[#1b5e20] font-bold py-2 border-b-2 border-[#1b5e20] whitespace-nowrap'
      : 'text-[#171c18] hover:text-[#1b5e20] py-2 transition-colors whitespace-nowrap';
  };

  const visibleHeaderNav = useMemo(
    () =>
      [...navigation.headerItems]
        .filter((item) => item.visible !== false)
        .sort((a, b) => a.order - b.order),
    [navigation.headerItems]
  );

  const skincareAdvice = useMemo(
    () => buildSkincareAdviceWhatsAppUrl({ whatsappNumber: contactSettings.whatsappNumber }),
    [contactSettings.whatsappNumber]
  );

  return (
    <div className="w-full">
      {/* Top Utility Bar & Announcement */}
      {websiteSettings.announcementEnabled && (
        <div className="bg-[#1b5e20] text-white px-4 md:px-8 text-xs py-2">
          <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 font-medium">
              <span className="inline-flex items-center gap-1.5 bg-[#388e3c]/70 px-2 py-0.5 rounded text-[11px] text-white font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4caf50] animate-pulse" />
                DIRECT SEOUL FREIGHT
              </span>
              <span className="text-white text-center md:text-left">
                {websiteSettings.announcementText || '100% Genuine Korean Imports'}
              </span>
            </div>
            <div className="hidden sm:flex flex-wrap items-center justify-end gap-4 text-[11px] text-white/90">
              <span className="hidden xl:flex items-center gap-1">
                <BadgeCheck className="w-3.5 h-3.5 text-[#81c784]" />
                Certified Hanguk Eco Trade
              </span>
              <Link
                href="/track-order"
                className="hover:text-[#81c784] transition-colors flex items-center gap-1"
              >
                <Truck className="w-3.5 h-3.5" />
                Track Order
              </Link>
              <Link
                href="/contact"
                className="hover:text-[#81c784] transition-colors flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-[#94f990]"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Hotline: {contactSettings.companyHotline || contactSettings.primaryPhone || contactSettings.whatsappDisplay}
                </span>
                <span className="text-white/40 hidden lg:inline">|</span>
                <span className="hidden lg:inline">
                  Korean Owner: {contactSettings.koreanOwnerPhone || contactSettings.secondaryPhone || contactSettings.whatsappDisplay}
                </span>
                <span className="text-white/40 hidden md:inline">|</span>
                <span className="hidden md:inline">
                  WA: {contactSettings.whatsappDisplay}
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Primary Header & Search */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-[#e2e8e2] shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="h-16 sm:h-20 flex items-center justify-between gap-1.5 sm:gap-3 md:gap-8">
            {/* Mobile Toggle + Official HI OPPA Logo */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 sm:p-2 rounded-lg border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20] shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <Link href="/" className="flex items-center gap-3 shrink-0 group">
                <StoreImage
                  src={websiteSettings.logoUrl}
                  alt={`${websiteSettings.websiteName} Official Logo`}
                  priority
                  className="h-8 sm:h-10 md:h-12 w-auto object-contain transition-transform group-hover:scale-105"
                />
                <div className="hidden xl:flex flex-col border-l border-[#e2e8e2] pl-3">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-[#388e3c]">
                    Hanguk Eco Trade
                  </span>
                  <span className="text-[9px] uppercase tracking-wider text-[#4a554a] font-medium">
                    Lanka (Pvt) Limited
                  </span>
                </div>
              </Link>
            </div>

            {/* Instant Search Bar */}
            <div className="flex-1 max-w-2xl hidden md:block relative">
              <form
                onSubmit={handleSearchSubmit}
                className="relative flex items-center bg-[#f5f7f5] rounded-lg border border-[#e2e8e2] focus-within:border-[#388e3c] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#e8f5e9] transition-all"
              >
                <div className="pl-3.5 pr-2 flex items-center pointer-events-none">
                  <Search className="w-4 h-4 text-[#388e3c]" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  placeholder="Search Korean products, brands and favourites..."
                  aria-label="Search Korean products"
                  className="w-full bg-transparent border-0 py-2.5 text-sm text-[#171c18] placeholder:text-[#4a554a]/60 focus:ring-0 focus:outline-none"
                />
                <button
                  type="submit"
                  className="mr-2 text-[11px] font-semibold bg-white border border-[#e2e8e2] text-[#1b5e20] hover:bg-[#e8f5e9] px-2.5 py-1 rounded transition-colors shrink-0"
                >
                  Seoul Direct
                </button>
              </form>

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-[#e2e8e2] rounded-xl shadow-xl z-50 overflow-hidden">
                  {liveSearchMatches.length > 0 ? (
                    <div className="divide-y divide-[#e2e8e2]">
                      {liveSearchMatches.map((item) => (
                        <Link
                          key={item.id}
                          href={`/product/${item.slug}`}
                          onClick={() => setSearchFocused(false)}
                          className="flex items-center gap-3 p-3 hover:bg-[#f0f5ee] transition-colors"
                        >
                          <div className="w-11 h-11 rounded-lg bg-[#f5f7f5] p-1 flex items-center justify-center shrink-0">
                            {item.image ? (
                              <StoreImage
                                src={item.image}
                                alt={item.name}
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <Sparkles className="w-5 h-5 text-[#1b5e20]" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[10px] font-bold uppercase text-[#388e3c]">
                              {item.brand}
                            </div>
                            <div className="text-xs font-bold text-[#171c18] truncate">
                              {item.name}
                            </div>
                          </div>
                          <div className="text-xs font-extrabold text-[#1b5e20] tabular-nums shrink-0">
                            {formatLkr(item.priceLkr)}
                          </div>
                        </Link>
                      ))}
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSearchSubmit(e as unknown as React.FormEvent);
                        }}
                        className="w-full py-2.5 px-4 text-left text-xs font-bold text-[#1b5e20] bg-[#f5f7f5] hover:bg-[#e8f5e9] flex items-center justify-between"
                      >
                        <span>View all search results for &ldquo;{searchQuery.trim()}&rdquo;</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 text-xs text-[#4a554a]">
                      No matches for &ldquo;{searchQuery.trim()}&rdquo;. Press Enter to browse the
                      full Korean catalogue.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Header Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 md:gap-4 shrink-0">
              {skincareAdvice.configured && skincareAdvice.url ? (
                <a
                  href={skincareAdvice.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden xl:flex items-center gap-1.5 text-xs font-semibold text-[#1b5e20] hover:text-[#388e3c] transition-colors bg-[#e8f5e9] px-3 py-1.5 rounded-lg border border-[#81c784]/40"
                >
                  <MessageCircle className="w-4 h-4 text-[#388e3c]" />
                  <span>Skincare Advice</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    showToast(
                      'WhatsApp skincare advice number is not configured yet. Please check Contact Us.',
                      'error'
                    )
                  }
                  className="hidden xl:flex items-center gap-1.5 text-xs font-semibold text-[#1b5e20] hover:text-[#388e3c] transition-colors bg-[#e8f5e9] px-3 py-1.5 rounded-lg border border-[#81c784]/40"
                >
                  <Headphones className="w-4 h-4 text-[#388e3c]" />
                  <span>Skincare Advice</span>
                </button>
              )}

              {/* Customer Account Coming Soon entry point (/account) */}
              <Link
                href="/account"
                aria-label="Customer Account"
                title="Customer Account"
                className="w-9 h-9 rounded-full bg-[#f5f7f5] flex items-center justify-center border border-[#e2e8e2] hover:border-[#388e3c] text-[#1b5e20] transition-colors"
              >
                <User className="w-4 h-4" />
              </Link>

              <Link
                href="/wishlist"
                aria-label="Wishlist"
                className="relative flex items-center justify-center w-9 h-9 rounded-full bg-[#f5f7f5] border border-[#e2e8e2] text-[#171c18] hover:text-[#1b5e20] hover:border-[#388e3c] transition-all"
              >
                <Heart className="w-4 h-4" />
                <span className="absolute -top-1 -right-1 bg-[#388e3c] text-white font-bold text-[10px] min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center tabular-nums">
                  {wishlistIds.length}
                </span>
              </Link>

              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="flex items-center gap-1.5 sm:gap-2 bg-[#1b5e20] text-white px-2.5 sm:px-3.5 py-2 rounded-lg hover:bg-[#388e3c] transition-colors shadow-xs"
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider hidden sm:inline">
                  Cart
                </span>
                <span className="bg-[#4caf50] text-[#002204] font-bold text-xs px-2 py-0.5 rounded-full tabular-nums">
                  {cartCount}
                </span>
              </button>
            </div>
          </div>

          {/* Desktop Navigation & CMS Links */}
          <nav className="hidden lg:flex border-t border-[#e2e8e2] items-center justify-between text-xs font-semibold tracking-wide uppercase text-[#171c18] py-1">
            <div className="flex items-center gap-5 xl:gap-6 flex-wrap">
              <Link href="/" className={navLinkClass('/')}>
                Home
              </Link>
              <Link href="/shop" className={navLinkClass('/shop')}>
                Shop All
              </Link>

              {visibleHeaderNav.map((navItem) => {
                const safeItemHref = toSafeHref(navItem.href, '/shop');
                const hasDropdown = navItem.dropdownItems && navItem.dropdownItems.length > 0;
                const isOffer = safeItemHref.includes('offers');

                if (hasDropdown) {
                  return (
                    <div key={navItem.id} className="relative group py-2">
                      <Link
                        href={safeItemHref}
                        className="flex items-center gap-1 hover:text-[#1b5e20] transition-colors whitespace-nowrap"
                      >
                        <span>{navItem.label}</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </Link>
                      <div className="hidden group-hover:block absolute top-full left-0 w-64 bg-white border border-[#e2e8e2] rounded-xl p-4 shadow-xl z-50 normal-case font-normal text-sm">
                        <ul className="space-y-2 text-[#4a554a] text-xs">
                          {navItem.dropdownItems?.map((sub) => (
                            <li key={sub.id}>
                              <Link
                                href={toSafeHref(sub.href, '/shop')}
                                className="block py-1 hover:text-[#1b5e20] hover:underline font-medium"
                              >
                                {sub.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                }

                if (isOffer) {
                  return (
                    <Link
                      key={navItem.id}
                      href={safeItemHref}
                      className="hover:text-[#1b5e20] py-2 transition-colors text-[#388e3c] font-bold flex items-center gap-1 whitespace-nowrap"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{navItem.label}</span>
                    </Link>
                  );
                }

                return (
                  <Link key={navItem.id} href={safeItemHref} className={navLinkClass(safeItemHref)}>
                    {navItem.label}
                  </Link>
                );
              })}
            </div>
            <div className="hidden 2xl:flex items-center gap-3 shrink-0 ml-4">
              <span className="text-[11px] font-medium text-[#4a554a]">
                Operated by Hanguk Eco Trade
              </span>
            </div>
          </nav>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed top-0 left-0 bottom-0 w-80 max-w-[85vw] bg-white shadow-2xl flex flex-col z-10 overflow-y-auto">
            <div className="p-4 border-b border-[#e2e8e2] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <StoreImage
                  src={websiteSettings.logoUrl}
                  alt={websiteSettings.websiteName}
                  className="h-9 w-auto object-contain"
                />
                <span className="text-xs font-bold uppercase tracking-wider text-[#1b5e20]">
                  {websiteSettings.websiteName}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="p-4 border-b border-[#e2e8e2]">
              <div className="flex items-center bg-[#f5f7f5] rounded-lg border border-[#e2e8e2] px-3">
                <Search className="w-4 h-4 text-[#388e3c] mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Korean products..."
                  className="w-full py-2.5 bg-transparent text-xs focus:outline-none"
                />
              </div>
            </form>

            <nav className="p-4 flex flex-col gap-1 text-sm font-semibold text-[#171c18]">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors"
              >
                Home
              </Link>
              <Link
                href="/shop"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors"
              >
                Shop All Korean Products
              </Link>
              {visibleHeaderNav.map((item) => (
                <Link
                  key={item.id}
                  href={toSafeHref(item.href, '/shop')}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/track-order"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors"
              >
                Track Your Order
              </Link>
              <Link
                href="/account"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors flex items-center gap-2"
              >
                <User className="w-4 h-4 text-[#1b5e20]" />
                <span>Customer Account</span>
              </Link>
              {skincareAdvice.configured && skincareAdvice.url ? (
                <a
                  href={skincareAdvice.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 px-3 py-2.5 rounded-lg bg-[#e8f5e9] text-[#1b5e20] hover:bg-[#c8e6c9] transition-colors flex items-center gap-2 font-bold"
                >
                  <MessageCircle className="w-4 h-4 text-[#388e3c]" />
                  <span>Skincare Advice (WhatsApp)</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    showToast(
                      'WhatsApp skincare advice number is not configured yet. Please check Contact Us.',
                      'error'
                    );
                  }}
                  className="mt-1 px-3 py-2.5 rounded-lg bg-[#e8f5e9] text-[#1b5e20] hover:bg-[#c8e6c9] transition-colors flex items-center gap-2 font-bold text-left"
                >
                  <Headphones className="w-4 h-4 text-[#388e3c]" />
                  <span>Skincare Advice</span>
                </button>
              )}
            </nav>

            <div className="mt-auto p-4 border-t border-[#e2e8e2] bg-[#f5f7f5] space-y-3 text-xs">
              <div className="bg-white rounded-xl border border-[#e2e8e2] p-3 space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
                  Matara Headquarters &bull; Direct Contact
                </div>
                {resolvedContactNumbers.map((entry) => {
                  const isWhatsAppOnly = entry.type === 'whatsapp';
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#4a554a] font-semibold">
                          {entry.label}
                        </div>
                        <a
                          href={isWhatsAppOnly ? toWhatsAppHref(entry.number) : toTelHref(entry.number)}
                          target={isWhatsAppOnly ? '_blank' : undefined}
                          rel={isWhatsAppOnly ? 'noopener noreferrer' : undefined}
                          className="font-bold text-[#171c18] hover:text-[#1b5e20] inline-flex items-center gap-1"
                        >
                          {isWhatsAppOnly ? (
                            <MessageCircle className="w-3 h-3 text-[#388e3c] shrink-0" />
                          ) : (
                            <Phone className="w-3 h-3 text-[#388e3c] shrink-0" />
                          )}
                          <span>{entry.number}</span>
                        </a>
                      </div>
                      {(entry.type === 'whatsapp' || entry.type === 'both') && (
                        <a
                          href={toWhatsAppHref(entry.number)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1b5e20] hover:underline shrink-0"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WA</span>
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
              <Link
                href="/shop"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-2.5 px-4 bg-[#1b5e20] text-white text-center font-bold rounded-lg uppercase tracking-wider"
              >
                Browse Korean Catalogue
              </Link>
              <p className="text-[11px] text-[#4a554a] text-center">
                Operated by {footerSettings.legalEntity}
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
