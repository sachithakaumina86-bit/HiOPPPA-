'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';
import {
  loadGuestCart,
  loadGuestWishlist,
  loadRecentlyViewed,
  pushRecentlyViewed,
  saveGuestCart,
  saveGuestWishlist,
} from '@/lib/store-service';
import { CartItem, Product } from '@/lib/types';
import { useCms } from './CmsContext';

export interface ToastItem {
  id: string;
  title: string;
  type?: 'success' | 'info' | 'error';
}

export interface HydratedCartLine {
  item: CartItem;
  product: Product;
  variantLabel: string;
  unitPrice: number;
  lineTotal: number;
  maxStock: number;
}

interface StoreContextValue {
  cart: CartItem[];
  hydratedCart: HydratedCartLine[];
  cartCount: number;
  cartSubtotal: number;
  addToCart: (productId: string, variantId?: string, quantity?: number, openDrawer?: boolean) => Promise<void>;
  updateCartQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeFromCart: (itemId: string) => Promise<void>;
  emptyCart: () => Promise<void>;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  wishlistIds: string[];
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => Promise<void>;
  quickViewProduct: Product | null;
  openQuickView: (product: Product) => void;
  closeQuickView: () => void;
  recentlyViewedIds: string[];
  trackProductView: (productId: string) => void;
  showToast: (title: string, type?: 'success' | 'info' | 'error') => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { products, getProductById } = useCms();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [quickViewProductId, setQuickViewProductId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const quickViewProduct = useMemo(
    () => (quickViewProductId ? getProductById(quickViewProductId) ?? null : null),
    [getProductById, quickViewProductId]
  );

  const showToast = useCallback((title: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setRecentlyViewedIds(loadRecentlyViewed());
      setCart(loadGuestCart());
      setWishlistIds(loadGuestWishlist());
    });
  }, []);

  const hydratedCart = useMemo<HydratedCartLine[]>(() => {
    const lines: HydratedCartLine[] = [];
    for (const item of cart) {
      const product = getProductById(item.productId) || products.find((p) => p.id === item.productId);
      if (!product) continue;
      const variants = product.variants || [];
      const variant = variants.find((v) => v.id === item.variantId) || variants[0];
      const isDefaultVariant = !variant || variant.id === variants[0]?.id;
      const unitPrice = isDefaultVariant ? product.priceLkr : variant.priceLkr;
      const maxQty = Math.max(25, variant?.stockQuantity || product.stockQuantity || 50);
      lines.push({
        item,
        product,
        variantLabel: variant?.label || product.packSummary || 'Standard',
        unitPrice,
        lineTotal: unitPrice * item.quantity,
        maxStock: maxQty,
      });
    }
    return lines;
  }, [cart, getProductById, products]);

  const cartCount = useMemo(
    () => hydratedCart.reduce((sum, line) => sum + line.item.quantity, 0),
    [hydratedCart]
  );

  const cartSubtotal = useMemo(
    () => hydratedCart.reduce((sum, line) => sum + line.lineTotal, 0),
    [hydratedCart]
  );

  const addToCart = useCallback(
    async (productId: string, variantId?: string, quantity = 1, openDrawer = true) => {
      const product = getProductById(productId);
      if (!product) return;
      if (product.availabilityStatus === 'out_of_stock') {
        showToast('This item is currently marked unavailable.', 'error');
        return;
      }

      const variants = product.variants || [];
      const variant = variants.find((v) => v.id === variantId) || variants[0];
      const resolvedVariantId = variant?.id || 'standard';
      const maxQty = Math.max(25, variant?.stockQuantity || product.stockQuantity || 50);
      const itemId = `${product.id}__${resolvedVariantId}`;
      const existing = cart.find((c) => c.id === itemId);
      const nextQty = Math.min(maxQty, (existing?.quantity || 0) + quantity);

      const nextItem: CartItem = {
        id: itemId,
        productId: product.id,
        variantId: resolvedVariantId,
        quantity: nextQty,
        updatedAt: new Date().toISOString(),
      };

      const nextCart = existing
        ? cart.map((c) => (c.id === itemId ? nextItem : c))
        : [...cart, nextItem];
      setCart(nextCart);
      saveGuestCart(nextCart);

      showToast(`${product.name} added to cart.`);
      if (openDrawer) {
        setCartDrawerOpen(true);
      }
    },
    [cart, getProductById, showToast]
  );

  const updateCartQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      const existing = cart.find((c) => c.id === itemId);
      if (!existing) return;
      if (quantity <= 0) {
        const next = cart.filter((c) => c.id !== itemId);
        setCart(next);
        saveGuestCart(next);
        return;
      }

      const product = getProductById(existing.productId);
      const variants = product?.variants || [];
      const variant = variants.find((v) => v.id === existing.variantId) || variants[0];
      const maxQty = Math.max(25, variant?.stockQuantity || product?.stockQuantity || 50);
      const clampedQty = Math.min(maxQty, Math.max(1, quantity));
      const updatedItem: CartItem = { ...existing, quantity: clampedQty };

      const next = cart.map((c) => (c.id === itemId ? updatedItem : c));
      setCart(next);
      saveGuestCart(next);
    },
    [cart, getProductById]
  );

  const removeFromCart = useCallback(
    async (itemId: string) => {
      const next = cart.filter((c) => c.id !== itemId);
      setCart(next);
      saveGuestCart(next);
      showToast('Item removed from cart.', 'info');
    },
    [cart, showToast]
  );

  const emptyCart = useCallback(async () => {
    setCart([]);
    saveGuestCart([]);
  }, []);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const currentlyIn = wishlistIds.includes(productId);
      const product = getProductById(productId);
      const next = currentlyIn
        ? wishlistIds.filter((id) => id !== productId)
        : [...wishlistIds, productId];
      setWishlistIds(next);
      saveGuestWishlist(next);
      showToast(
        currentlyIn
          ? `Removed ${product?.name || 'item'} from wishlist.`
          : `Saved ${product?.name || 'item'} to wishlist.`,
        currentlyIn ? 'info' : 'success'
      );
    },
    [getProductById, showToast, wishlistIds]
  );

  const openQuickView = useCallback((product: Product) => {
    setQuickViewProductId(product.id);
  }, []);

  const closeQuickView = useCallback(() => {
    setQuickViewProductId(null);
  }, []);

  const trackProductView = useCallback((productId: string) => {
    const next = pushRecentlyViewed(productId);
    queueMicrotask(() => {
      setRecentlyViewedIds(next);
    });
  }, []);

  return (
    <StoreContext.Provider
      value={{
        cart,
        hydratedCart,
        cartCount,
        cartSubtotal,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        emptyCart,
        cartDrawerOpen,
        setCartDrawerOpen,
        wishlistIds,
        isWishlisted,
        toggleWishlist,
        quickViewProduct,
        openQuickView,
        closeQuickView,
        recentlyViewedIds,
        trackProductView,
        showToast,
      }}
    >
      {children}

      {/* Botanical Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold transition-all ${
              toast.type === 'error'
                ? 'bg-[#fff5f5] border-[#f5c2c7] text-[#93000a]'
                : toast.type === 'info'
                ? 'bg-white border-[#e2e8e2] text-[#171c18]'
                : 'bg-[#1b5e20] border-[#388e3c] text-white'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'info' ? (
                <Info className="w-4 h-4 shrink-0 text-[#388e3c]" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.title}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}
