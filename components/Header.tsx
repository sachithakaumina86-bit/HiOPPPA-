'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Heart,
  Menu,
  MessageCircle,
  Search,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react';
import { ASSETS, COMPANY_INFO, formatLkr, PRODUCTS } from '@/lib/catalog';
import { useStore } from './StoreContext';

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, cartCount, wishlistIds, setCartDrawerOpen } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const liveSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return PRODUCTS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.subcategory.toLowerCase().includes(q) ||
        p.mainCategoryLabel.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [searchQuery]);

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

  return (
    <div className="w-full">
      {/* Top Utility Bar & Logistics Disclosure */}
      <div className="bg-[#1b5e20] text-white px-4 md:px-8 text-xs py-2">
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 font-medium">
            <span className="inline-flex items-center gap-1.5 bg-[#388e3c]/70 px-2 py-0.5 rounded text-[11px] text-white font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4caf50] animate-pulse" />
              DIRECT SEOUL FREIGHT
            </span>
            <span className="text-white text-center md:text-left">
              100% Genuine Korean Imports • Free Islandwide Delivery on Orders Over Rs. 15,000
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-5 text-[11px] text-white/90">
            <span className="flex items-center gap-1">
              <BadgeCheck className="w-3.5 h-3.5 text-[#81c784]" />
              Certified Hanguk Eco Trade
            </span>
            <Link
              href="/account/orders"
              className="hover:text-[#81c784] transition-colors flex items-center gap-1"
            >
              <Truck className="w-3.5 h-3.5" />
              Track Order
            </Link>
            <Link
              href="/contact"
              className="hover:text-[#81c784] transition-colors flex items-center gap-1 font-semibold text-[#94f990]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Support ({COMPANY_INFO.whatsappDisplay})
            </Link>
          </div>
        </div>
      </div>

      {/* Primary Header & Search */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-[#e2e8e2] shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8">
          <div className="h-20 flex items-center justify-between gap-3 md:gap-8">
            {/* Mobile Toggle + Official HI OPPA Logo */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#e2e8e2] text-[#171c18] hover:border-[#1b5e20]"
              >
                <Menu className="w-5 h-5" />
              </button>
              <Link href="/" className="flex items-center gap-3 shrink-0 group">
                <img
                  src={ASSETS.hiOppaLogo}
                  alt="HI OPPA Official Logo"
                  className="h-10 md:h-12 w-auto object-contain transition-transform group-hover:scale-105"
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
                              <img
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
            <div className="flex items-center gap-2.5 md:gap-4 shrink-0">
              <Link
                href="/ai-studio"
                className="hidden xl:flex items-center gap-1.5 text-xs font-semibold text-[#1b5e20] hover:text-[#388e3c] transition-colors bg-[#e8f5e9] px-3 py-1.5 rounded-lg border border-[#81c784]/40"
              >
                <Sparkles className="w-4 h-4 text-[#388e3c]" />
                <span>AI Beauty Studio</span>
              </Link>

              <Link
                href={user ? '/account' : '/login'}
                className="flex items-center gap-2 text-[#171c18] hover:text-[#1b5e20] transition-colors group"
              >
                <div className="w-9 h-9 rounded-full bg-[#f5f7f5] flex items-center justify-center border border-[#e2e8e2] group-hover:border-[#388e3c] text-[#1b5e20]">
                  <User className="w-4 h-4" />
                </div>
                <div className="hidden sm:flex flex-col text-left text-xs leading-tight">
                  <span className="text-[#4a554a] text-[10px] truncate max-w-[110px]">
                    {user ? `Hi, ${profile?.displayName?.split(' ')[0] || 'Member'}` : 'Hello, Sign In'}
                  </span>
                  <span className="font-bold text-[#171c18]">My Account</span>
                </div>
              </Link>

              <Link
                href="/account/wishlist"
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
                className="flex items-center gap-2 bg-[#1b5e20] text-white px-3.5 py-2 rounded-lg hover:bg-[#388e3c] transition-colors shadow-xs"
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

          {/* Desktop Navigation & Mega Menus */}
          <nav className="hidden lg:flex border-t border-[#e2e8e2] items-center justify-between text-xs font-semibold tracking-wide uppercase text-[#171c18] py-1">
            <div className="flex items-center gap-5 xl:gap-6">
              <Link href="/" className={navLinkClass('/')}>
                Home
              </Link>
              <Link href="/shop" className={navLinkClass('/shop')}>
                Shop All
              </Link>

              {/* K-Beauty Mega Menu */}
              <div className="relative group py-2">
                <Link
                  href="/category/k-beauty"
                  className="flex items-center gap-1 hover:text-[#1b5e20] transition-colors whitespace-nowrap"
                >
                  <span>K-Beauty</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </Link>
                <div className="hidden group-hover:grid grid-cols-4 gap-6 absolute top-full left-0 w-[760px] bg-white border border-[#e2e8e2] rounded-xl p-6 shadow-xl z-50 normal-case font-normal text-sm">
                  <div>
                    <h4 className="font-bold text-[#1b5e20] text-xs uppercase tracking-wider mb-3">
                      Clinical Skincare
                    </h4>
                    <ul className="space-y-2 text-[#4a554a] text-xs">
                      <li>
                        <Link
                          href="/product/medicube-zero-pore-one-day-cream-50ml"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Medicube Zero Pore One Day Cream
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/medicube-pdrn-pink-peptide-eye-cream-30ml"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          PDRN Pink Peptide Eye Cream
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/medicube-zero-pore-pad-2-70-pads"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Zero Pore Pad 2.0 (70 Pads)
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/medicube-red-succinic-acid-serum-40ml"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Red Succinic Acid Serum
                        </Link>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1b5e20] text-xs uppercase tracking-wider mb-3">
                      Targeted Formulations
                    </h4>
                    <ul className="space-y-2 text-[#4a554a] text-xs">
                      <li>
                        <Link href="/brand/cosrx" className="hover:text-[#1b5e20] hover:underline">
                          Snail Mucin Barrier Repair
                        </Link>
                      </li>
                      <li>
                        <Link href="/brand/anua" className="hover:text-[#1b5e20] hover:underline">
                          Heartleaf Calming Toners
                        </Link>
                      </li>
                      <li>
                        <Link href="/brand/skin1004" className="hover:text-[#1b5e20] hover:underline">
                          Centella Soothing Ampoules
                        </Link>
                      </li>
                      <li>
                        <Link href="/brand/torriden" className="hover:text-[#1b5e20] hover:underline">
                          5D Hyaluronic Hydration
                        </Link>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1b5e20] text-xs uppercase tracking-wider mb-3">
                      Seoul Laboratory Brands
                    </h4>
                    <ul className="space-y-2 text-[#4a554a] text-xs">
                      <li>
                        <Link
                          href="/brand/medicube"
                          className="hover:text-[#1b5e20] hover:underline font-semibold text-[#388e3c]"
                        >
                          Medicube Official
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/brand/beauty-of-joseon"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Beauty of Joseon
                        </Link>
                      </li>
                      <li>
                        <Link href="/brand/round-lab" className="hover:text-[#1b5e20] hover:underline">
                          Round Lab Dokdo
                        </Link>
                      </li>
                      <li>
                        <Link href="/ai-studio" className="hover:text-[#1b5e20] hover:underline">
                          AI Skincare Routine Analyzer
                        </Link>
                      </li>
                    </ul>
                  </div>
                  <div className="bg-[#e8f5e9]/80 rounded-lg p-3.5 flex flex-col justify-between border border-[#81c784]/40">
                    <div>
                      <span className="text-[10px] font-bold text-[#1b5e20] uppercase tracking-wider">
                        Clinical Spotlight
                      </span>
                      <p className="text-xs font-bold text-[#171c18] mt-1">
                        Zero Pore One Day Cream
                      </p>
                      <p className="text-[11px] text-[#4a554a] mt-0.5">
                        Panthenol 5% + BHA pore care formulation.
                      </p>
                    </div>
                    <Link
                      href="/product/medicube-zero-pore-one-day-cream-50ml"
                      className="text-xs font-bold text-[#388e3c] mt-3 flex items-center gap-1 hover:underline"
                    >
                      <span>View Spotlight</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* K-Food Mega Menu */}
              <div className="relative group py-2">
                <Link
                  href="/category/k-food"
                  className="flex items-center gap-1 hover:text-[#1b5e20] transition-colors whitespace-nowrap"
                >
                  <span>K-Food</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </Link>
                <div className="hidden group-hover:grid grid-cols-3 gap-6 absolute top-full left-0 w-[620px] bg-white border border-[#e2e8e2] rounded-xl p-6 shadow-xl z-50 normal-case font-normal text-sm">
                  <div>
                    <h4 className="font-bold text-[#1b5e20] text-xs uppercase tracking-wider mb-3">
                      Iconic Ramyun & Noodles
                    </h4>
                    <ul className="space-y-2 text-[#4a554a] text-xs">
                      <li>
                        <Link
                          href="/product/hotdak-carbo-creamy-stir-fry-ramen-140g"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Hotdak Carbo Creamy Stir-Fry
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/hotdak-original-stir-fry-spicy-chicken-ramen-140g"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Hotdak Original Spicy Chicken
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/cheese-hotdak-stir-fry-ramen-150g"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Cheese Hotdak Stir-Fry
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/nongshim-shin-ramyun-stir-fry-with-melted-cheese"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Shin Ramyun Stir-Fry Cheese
                        </Link>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1b5e20] text-xs uppercase tracking-wider mb-3">
                      Korean Broth & Heritage
                    </h4>
                    <ul className="space-y-2 text-[#4a554a] text-xs">
                      <li>
                        <Link
                          href="/product/nongshim-neoguri-spicy-seafood-noodles-120g"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Neoguri Spicy Seafood 120g
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/product/nongshim-ansungtangmyun-noodle-soup-125g"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          Ansung Fermented Soup 125g
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/brand/nongshim"
                          className="hover:text-[#1b5e20] hover:underline"
                        >
                          All Nongshim Imports
                        </Link>
                      </li>
                    </ul>
                  </div>
                  <div className="bg-[#e8f5e9]/80 rounded-lg p-3.5 flex flex-col justify-between border border-[#81c784]/40">
                    <div>
                      <span className="text-[10px] font-bold text-[#1b5e20] uppercase tracking-wider">
                        Fast Selling Ramyun
                      </span>
                      <p className="text-xs font-bold text-[#171c18] mt-1">Carbo Hotdak 140g</p>
                      <p className="text-[11px] text-[#4a554a] mt-0.5">
                        Creamy carbonara meets Korean chili stir-fry sauce.
                      </p>
                    </div>
                    <Link
                      href="/product/hotdak-carbo-creamy-stir-fry-ramen-140g"
                      className="text-xs font-bold text-[#388e3c] mt-3 flex items-center gap-1 hover:underline"
                    >
                      <span>Grab A Pack</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              <Link href="/category/k-lifestyle" className={navLinkClass('/category/k-lifestyle')}>
                K-Lifestyle
              </Link>
              <Link href="/category/k-goods" className={navLinkClass('/category/k-goods')}>
                K-Goods
              </Link>
              <Link href="/#brands" className="hover:text-[#1b5e20] py-2 transition-colors whitespace-nowrap">
                Korean Brands
              </Link>
              <Link
                href="/shop?collection=offers"
                className="hover:text-[#1b5e20] py-2 transition-colors text-[#388e3c] font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Special Offers</span>
              </Link>
              <Link href="/about" className={navLinkClass('/about')}>
                About Us
              </Link>
              <Link href="/ai-studio" className={navLinkClass('/ai-studio')}>
                AI Studio
              </Link>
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
                <img src={ASSETS.hiOppaLogo} alt="HI OPPA" className="h-9 w-auto object-contain" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#1b5e20]">
                  HI OPPA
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
              {[
                { label: 'Home', href: '/' },
                { label: 'Shop All Korean Products', href: '/shop' },
                { label: 'K-Beauty & Clinical Derma', href: '/category/k-beauty' },
                { label: 'K-Food & Spicy Ramyun', href: '/category/k-food' },
                { label: 'K-Lifestyle & Wellness', href: '/category/k-lifestyle' },
                { label: 'K-Goods & Daily Care', href: '/category/k-goods' },
                { label: 'Special Offers', href: '/shop?collection=offers' },
                { label: 'AI Beauty Analyzer & Studio', href: '/ai-studio' },
                { label: 'About Us & Company Profile', href: '/about' },
                { label: 'Contact Colombo Office', href: '/contact' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg hover:bg-[#e8f5e9] hover:text-[#1b5e20] transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="mt-auto p-4 border-t border-[#e2e8e2] bg-[#f5f7f5] space-y-2 text-xs">
              <Link
                href={user ? '/account' : '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-2.5 px-4 bg-[#1b5e20] text-white text-center font-bold rounded-lg uppercase tracking-wider"
              >
                {user ? 'My Account & Orders' : 'Sign In with Google'}
              </Link>
              <p className="text-[11px] text-[#4a554a] text-center">
                Operated by {COMPANY_INFO.legalEntity}
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
