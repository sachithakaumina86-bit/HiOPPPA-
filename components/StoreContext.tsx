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
import {
  getEffectiveVariantsForStorefront,
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
} from '@/lib/variations';
import { CartItem, Product, ProductVariantAttribute } from '@/lib/types';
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
  variantSku?: string;
  variantAttributes?: ProductVariantAttribute[];
  unitPrice: number;
  lineTotal: number;
  maxStock: number;
  hasInvalidVariant?: boolean;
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

function resolveCartMaxStock(
  product: Product,
  variant?: Product['variants'][number]
): number {
  if (product.availabilityStatus === 'preorder') {
    return 50;
  }
  if (hasVariationsEnabled(product)) {
    const stock = Math.max(0, Math.round(Number(variant?.stockQuantity) || 0));
    return Math.min(50, stock);
  }
  const fallbackStock = Math.max(
    0,
    Math.round(Number(variant?.stockQuantity ?? product.stockQuantity ?? 50))
  );
  return Math.min(50, fallbackStock > 0 ? fallbackStock : Math.max(0, Math.round(product.stockQuantity || 0)));
}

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
      const varMode = hasVariationsEnabled(product);
      const activePool = getEffectiveVariantsForStorefront(product);
      const variant =
        resolveProductVariant(
          product,
          { variantId: item.variantId },
          { activeOnly: varMode }
        ) || (!varMode ? activePool[0] : undefined);
      const hasInvalidVariant = Boolean(varMode && !variant);
      const unitPrice = hasInvalidVariant ? 0 : getVariantSellingPriceLkr(product, variant);
      const maxQty = hasInvalidVariant ? 0 : Math.max(1, resolveCartMaxStock(product, variant));
      lines.push({
        item,
        product,
        variantLabel: hasInvalidVariant
          ? 'Unavailable Option (Re-select)'
          : variant
          ? getVariantDisplayLabel(variant, product.packSummary)
          : product.packSummary || 'Standard',
        variantSku: variant?.sku || product.sku,
        variantAttributes: variant?.attributes,
        unitPrice,
        lineTotal: unitPrice * item.quantity,
        maxStock: maxQty,
        ...(hasInvalidVariant ? { hasInvalidVariant: true } : {}),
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

      const varMode = hasVariationsEnabled(product);
      const activePool = getEffectiveVariantsForStorefront(product);
      let variant = resolveProductVariant(
        product,
        { variantId },
        { activeOnly: varMode }
      );

      if (varMode) {
        if (!variant && !variantId && activePool.length === 1) {
          variant = activePool[0];
        }
        if (!variant) {
          showToast('Please select an active product variation first.', 'info');
          setQuickViewProductId(product.id);
          return;
        }
        if (product.availabilityStatus !== 'preorder' && (variant.stockQuantity || 0) <= 0) {
          showToast(`"${variant.label}" is currently out of stock.`, 'error');
          return;
        }
      } else {
        variant = variant || activePool[0];
      }

      const resolvedVariantId = variant?.id || 'standard';
      const maxQty = resolveCartMaxStock(product, variant);
      if (maxQty <= 0 && product.availabilityStatus !== 'preorder') {
        showToast('This option is currently out of stock.', 'error');
        return;
      }

      const itemId = `${product.id}__${resolvedVariantId}`;
      const existing = cart.find((c) => c.id === itemId);
      const desiredQty = (existing?.quantity || 0) + Math.max(1, quantity);
      const effectiveCap = Math.max(1, maxQty);
      const nextQty = Math.min(effectiveCap, desiredQty);

      if (existing && existing.quantity >= effectiveCap) {
        showToast(`Maximum available stock (${effectiveCap}) already in cart.`, 'info');
        if (openDrawer) setCartDrawerOpen(true);
        return;
      }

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

      showToast(
        varMode && variant
          ? `${product.name} (${variant.label}) added to cart.`
          : `${product.name} added to cart.`
      );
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
      const varMode = hasVariationsEnabled(product);
      const variant = product
        ? resolveProductVariant(
            product,
            { variantId: existing.variantId },
            { activeOnly: varMode }
          ) || (!varMode ? product.variants?.[0] : undefined)
        : undefined;
      const maxQty = product ? Math.max(1, resolveCartMaxStock(product, variant)) : 25;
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
