'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { CheckCircle2, Info, X } from 'lucide-react';
import { auth, googleProvider, testConnection } from '@/lib/firebase';
import { getProductById, PRODUCTS, SHIPPING_CONFIG } from '@/lib/catalog';
import {
  clearCustomerCart,
  ensureCustomerProfile,
  loadGuestCart,
  loadGuestWishlist,
  loadRecentlyViewed,
  mergeGuestCartToFirestore,
  pushRecentlyViewed,
  removeCustomerCartItem,
  saveGuestCart,
  saveGuestWishlist,
  setCustomerWishlistItem,
  subscribeCustomerAddresses,
  subscribeCustomerCart,
  subscribeCustomerWishlist,
  upsertCustomerCartItem,
} from '@/lib/store-service';
import { CartItem, CustomerAddress, CustomerProfile, Product } from '@/lib/types';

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
  user: User | null;
  authReady: boolean;
  profile: CustomerProfile | null;
  refreshProfile: () => Promise<void>;
  addresses: CustomerAddress[];
  signInWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
  cart: CartItem[];
  hydratedCart: HydratedCartLine[];
  cartCount: number;
  cartSubtotal: number;
  freeShippingProgress: number;
  amountToFreeShipping: number;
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
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((title: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    void testConnection();
    queueMicrotask(() => {
      setRecentlyViewedIds(loadRecentlyViewed());
      setCart(loadGuestCart());
      setWishlistIds(loadGuestWishlist());
    });
  }, []);

  useEffect(() => {
    let unsubCart: (() => void) | undefined;
    let unsubWish: (() => void) | undefined;
    let unsubAddr: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      if (unsubCart) unsubCart();
      if (unsubWish) unsubWish();
      if (unsubAddr) unsubAddr();

      setUser(nextUser);

      if (nextUser) {
        try {
          const prof = await ensureCustomerProfile(nextUser);
          setProfile(prof);

          // Merge guest items seamlessly into authenticated Firestore cart/wishlist
          const guestCart = loadGuestCart();
          if (guestCart.length > 0) {
            await mergeGuestCartToFirestore(nextUser.uid, guestCart);
            saveGuestCart([]);
          }
          const guestWish = loadGuestWishlist();
          if (guestWish.length > 0) {
            for (const pid of guestWish) {
              await setCustomerWishlistItem(nextUser.uid, pid, true);
            }
            saveGuestWishlist([]);
          }

          unsubCart = subscribeCustomerCart(nextUser.uid, setCart);
          unsubWish = subscribeCustomerWishlist(nextUser.uid, setWishlistIds);
          unsubAddr = subscribeCustomerAddresses(nextUser.uid, setAddresses);
        } catch (err) {
          console.error('Error hydrating customer session:', err);
        }
      } else {
        setProfile(null);
        setAddresses([]);
        setCart(loadGuestCart());
        setWishlistIds(loadGuestWishlist());
      }
      setAuthReady(true);
    });

    return () => {
      unsubAuth();
      if (unsubCart) unsubCart();
      if (unsubWish) unsubWish();
      if (unsubAddr) unsubAddr();
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const prof = await ensureCustomerProfile(auth.currentUser);
    setProfile(prof);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      showToast(`Signed in as ${result.user.displayName || result.user.email}`);
      return result.user;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled or blocked.';
      showToast(msg.includes('popup-closed') ? 'Google sign-in popup was closed.' : msg, 'error');
      return null;
    }
  }, [showToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
    showToast('Signed out of your HI OPPA account.', 'info');
  }, [showToast]);

  const hydratedCart = useMemo<HydratedCartLine[]>(() => {
    const lines: HydratedCartLine[] = [];
    for (const item of cart) {
      const product = getProductById(item.productId) || PRODUCTS.find((p) => p.id === item.productId);
      if (!product) continue;
      const variant = product.variants.find((v) => v.id === item.variantId) || product.variants[0];
      const unitPrice = variant.priceLkr;
      lines.push({
        item,
        product,
        variantLabel: variant.label,
        unitPrice,
        lineTotal: unitPrice * item.quantity,
        maxStock: variant.stockQuantity,
      });
    }
    return lines;
  }, [cart]);

  const cartCount = useMemo(
    () => hydratedCart.reduce((sum, line) => sum + line.item.quantity, 0),
    [hydratedCart]
  );

  const cartSubtotal = useMemo(
    () => hydratedCart.reduce((sum, line) => sum + line.lineTotal, 0),
    [hydratedCart]
  );

  const amountToFreeShipping = Math.max(
    0,
    SHIPPING_CONFIG.freeShippingThresholdLkr - cartSubtotal
  );

  const freeShippingProgress = Math.min(
    100,
    Math.round((cartSubtotal / SHIPPING_CONFIG.freeShippingThresholdLkr) * 100)
  );

  const addToCart = useCallback(
    async (productId: string, variantId?: string, quantity = 1, openDrawer = true) => {
      const product = getProductById(productId);
      if (!product) return;
      const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
      const itemId = `${product.id}__${variant.id}`;
      const existing = cart.find((c) => c.id === itemId);
      const nextQty = Math.min(variant.stockQuantity, (existing?.quantity || 0) + quantity);

      if (nextQty <= 0) {
        showToast('This variant is currently out of stock.', 'error');
        return;
      }

      const nextItem: CartItem = {
        id: itemId,
        productId: product.id,
        variantId: variant.id,
        quantity: nextQty,
        updatedAt: new Date().toISOString(),
      };

      if (user) {
        await upsertCustomerCartItem(user.uid, nextItem);
      } else {
        const nextCart = existing
          ? cart.map((c) => (c.id === itemId ? nextItem : c))
          : [...cart, nextItem];
        setCart(nextCart);
        saveGuestCart(nextCart);
      }

      showToast(`${product.name} added to cart.`);
      if (openDrawer) {
        setCartDrawerOpen(true);
      }
    },
    [cart, showToast, user]
  );

  const updateCartQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      const existing = cart.find((c) => c.id === itemId);
      if (!existing) return;
      if (quantity <= 0) {
        if (user) {
          await removeCustomerCartItem(user.uid, itemId);
        } else {
          const next = cart.filter((c) => c.id !== itemId);
          setCart(next);
          saveGuestCart(next);
        }
        return;
      }

      const product = getProductById(existing.productId);
      const variant = product?.variants.find((v) => v.id === existing.variantId) || product?.variants[0];
      const clampedQty = Math.min(variant?.stockQuantity || 50, Math.max(1, quantity));
      const updatedItem: CartItem = { ...existing, quantity: clampedQty };

      if (user) {
        await upsertCustomerCartItem(user.uid, updatedItem);
      } else {
        const next = cart.map((c) => (c.id === itemId ? updatedItem : c));
        setCart(next);
        saveGuestCart(next);
      }
    },
    [cart, user]
  );

  const removeFromCart = useCallback(
    async (itemId: string) => {
      if (user) {
        await removeCustomerCartItem(user.uid, itemId);
      } else {
        const next = cart.filter((c) => c.id !== itemId);
        setCart(next);
        saveGuestCart(next);
      }
      showToast('Item removed from cart.', 'info');
    },
    [cart, showToast, user]
  );

  const emptyCart = useCallback(async () => {
    if (user) {
      await clearCustomerCart(user.uid, cart);
    } else {
      setCart([]);
      saveGuestCart([]);
    }
  }, [cart, user]);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const currentlyIn = wishlistIds.includes(productId);
      const product = getProductById(productId);
      if (user) {
        await setCustomerWishlistItem(user.uid, productId, !currentlyIn);
      } else {
        const next = currentlyIn
          ? wishlistIds.filter((id) => id !== productId)
          : [...wishlistIds, productId];
        setWishlistIds(next);
        saveGuestWishlist(next);
      }
      showToast(
        currentlyIn
          ? `Removed ${product?.name || 'item'} from wishlist.`
          : `Saved ${product?.name || 'item'} to wishlist.`,
        currentlyIn ? 'info' : 'success'
      );
    },
    [showToast, user, wishlistIds]
  );

  const openQuickView = useCallback((product: Product) => {
    setQuickViewProduct(product);
  }, []);

  const closeQuickView = useCallback(() => {
    setQuickViewProduct(null);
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
        user,
        authReady,
        profile,
        refreshProfile,
        addresses,
        signInWithGoogle,
        logout,
        cart,
        hydratedCart,
        cartCount,
        cartSubtotal,
        freeShippingProgress,
        amountToFreeShipping,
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
