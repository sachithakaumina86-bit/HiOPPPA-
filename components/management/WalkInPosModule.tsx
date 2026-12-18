'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BadgePercent,
  CheckCircle2,
  CreditCard,
  History,
  Minus,
  Package,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { WalkInReceiptModal } from '@/components/management/WalkInReceiptModal';
import {
  PackagingIntegrationBundle,
  PackagingRequirementsCard,
} from '@/components/management/packaging/PackagingRequirementsCard';
import { useAdminAuth } from '@/lib/admin-auth';
import { ManagementActor } from '@/lib/management-service';
import {
  computeProductFivePriceSummary,
  formatPricingTypeLabel,
  getEffectiveProductPricingForVariant,
  isSpecialPriceCurrentlyValid,
  isSpecialQuotationCurrentlyValid,
  resolveAuthorizedProductUnitPrice,
} from '@/lib/pricing-utils';
import { toSafeUserMessage } from '@/lib/security';
import {
  CustomerClassification,
  CustomerRecord,
  InventoryItem,
  PricingRequestMode,
  Product,
  ProductPricingConfig,
  ProductVariant,
  SpecialQuotationPrice,
  WalkInPaymentMethod,
  WalkInSaleRecord,
} from '@/lib/types';
import {
  getEffectiveVariantsForStorefront,
  getProductListingPriceSummary,
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
} from '@/lib/variations';
import {
  completeWalkInSale,
  computeWalkInPaymentState,
  findCustomerByMobile,
  saveWalkInCustomer,
} from '@/lib/walkin-sales-service';

interface PosCartLine {
  lineId: string;
  product: Product;
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  quantity: number;
  pricingType: PricingRequestMode;
  specialQuotationId?: string;
  customNegotiatedUnitPriceLkr?: number;
}

export function WalkInPosModule({
  customers,
  inventory,
  productPricingConfigs = [],
  specialQuotations = [],
  packagingBundle,
}: {
  customers: CustomerRecord[];
  inventory: InventoryItem[];
  productPricingConfigs?: ProductPricingConfig[];
  specialQuotations?: SpecialQuotationPrice[];
  packagingBundle?: PackagingIntegrationBundle;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, categories, brands, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';
  const basePath = role === 'owner' ? '/owner' : '/director';
  const canCreate = hasPermission('walkInSales', 'create');
  const canCreateCustomers = hasPermission('customers', 'create') || canCreate;
  const canViewCustomers = role === 'owner' || hasPermission('customers', 'view');
  const canUseNonRetailPricing = role === 'owner' || hasPermission('pricing', 'view');

  const actor: ManagementActor | null =
    user && role && (canCreate || hasPermission('walkInSales', 'view'))
      ? { uid: user.uid, email: user.email || 'staff', role }
      : null;

  // Step 1: Customer Selection State
  const [customerMode, setCustomerMode] = useState<'registered' | 'guest'>('registered');
  const [customerQuery, setCustomerQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [guestName, setGuestName] = useState('Walk-in Guest');
  const [guestPhone, setGuestPhone] = useState('');

  // Quick Add Walk-in Customer Modal
  const [addCustOpen, setAddCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustClassification, setNewCustClassification] =
    useState<CustomerClassification>('retail');
  const [newCustNotes, setNewCustNotes] = useState('');
  const [savingCust, setSavingCust] = useState(false);

  // Step 2: Catalog Browser State
  const [productQuery, setProductQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');

  // Step 3: POS Cart State
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [discountLkr, setDiscountLkr] = useState(0);

  // Step 4: Payment Management State
  const [paymentMethod, setPaymentMethod] = useState<WalkInPaymentMethod>('cash');
  const [amountPaidInput, setAmountPaidInput] = useState<number>(0);
  const [autoFillFullPayment, setAutoFillFullPayment] = useState(true);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [saleNotes, setSaleNotes] = useState('');

  // Step 5: Submission & Receipt State
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<WalkInSaleRecord | null>(null);
  const [pendingPackagingSale, setPendingPackagingSale] = useState<WalkInSaleRecord | null>(null);
  const [variantPickerProduct, setVariantPickerProduct] = useState<Product | null>(null);

  const stockByProductId = useMemo(() => {
    const map = new Map<string, number>();
    const invMap = new Map(inventory.map((i) => [i.productId || i.id, i]));
    for (const p of products) {
      const inv = invMap.get(p.id);
      map.set(p.id, Math.max(0, inv ? inv.currentStock : p.stockQuantity || 0));
    }
    return map;
  }, [inventory, products]);

  const pricingByProductId = useMemo(() => {
    const map = new Map<string, ProductPricingConfig>();
    for (const cfg of productPricingConfigs) {
      map.set(cfg.productId || cfg.id, cfg);
    }
    return map;
  }, [productPricingConfigs]);

  const matchingCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const digits = customerQuery.replace(/\D/g, '');
    return customers
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (digits && (c.phone.replace(/\D/g, '').includes(digits) || (c.normalizedMobile || '').includes(digits))) ||
          (c.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [customerQuery, customers]);

  const duplicateCheckForNewCustomer = useMemo(
    () => (newCustPhone.trim().length >= 5 ? findCustomerByMobile(customers, newCustPhone) : null),
    [customers, newCustPhone]
  );

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.mainCategory !== categoryFilter) return false;
      if (brandFilter !== 'all' && p.brandSlug !== brandFilter && p.brand !== brandFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.variants || []).some(
          (v) => v.label.toLowerCase().includes(q) || (v.sku || '').toLowerCase().includes(q)
        )
      );
    });
  }, [brandFilter, categoryFilter, productQuery, products]);

  const resolvedCart = useMemo(() => {
    const activeClassification: CustomerClassification =
      customerMode === 'registered' && selectedCustomer?.customerClassification === 'wholesale'
        ? 'wholesale'
        : 'retail';

    return cart.map((line) => {
      const cfg = pricingByProductId.get(line.product.id) || null;
      const variantsEnabled = hasVariationsEnabled(line.product);
      const matchedVariant = variantsEnabled
        ? resolveProductVariant(
            line.product,
            { variantId: line.variantId, variantLabel: line.variantLabel, sku: line.sku },
            { activeOnly: false }
          )
        : null;
      const resolvedVarId = matchedVariant?.id || line.variantId;
      const effectiveView = getEffectiveProductPricingForVariant(cfg, resolvedVarId);
      const quotes = specialQuotations.filter(
        (sq) =>
          sq.productId === line.product.id &&
          isSpecialQuotationCurrentlyValid(sq).valid &&
          (!sq.variantId || !resolvedVarId || sq.variantId === resolvedVarId)
      );
      const retailUnitPriceLkr = variantsEnabled
        ? getVariantSellingPriceLkr(line.product, matchedVariant)
        : line.product.priceLkr;
      const outcome = resolveAuthorizedProductUnitPrice({
        product: line.product,
        productPricing: cfg,
        specialQuotations: quotes,
        requestedPricingType: line.pricingType,
        quantity: line.quantity,
        variantId: resolvedVarId,
        variantLabel: matchedVariant?.label || line.variantLabel,
        sku: matchedVariant?.sku || line.sku,
        specialQuotationId: line.specialQuotationId,
        customNegotiatedUnitPriceLkr: line.customNegotiatedUnitPriceLkr,
        customerId: customerMode === 'registered' ? selectedCustomer?.id : undefined,
        customerEmail: customerMode === 'registered' ? selectedCustomer?.email : undefined,
        customerPhone: customerMode === 'registered' ? selectedCustomer?.phone : undefined,
        customerClassification: activeClassification,
        allowNonRetailPrices: canUseNonRetailPricing,
      });
      const availableStock = variantsEnabled
        ? Math.max(0, matchedVariant?.stockQuantity ?? 0)
        : stockByProductId.get(line.product.id) ?? 0;

      return {
        ...line,
        matchedVariant,
        retailUnitPriceLkr,
        resolvedVariantLabel: matchedVariant ? getVariantDisplayLabel(matchedVariant) : line.variantLabel,
        resolvedSku: matchedVariant?.sku || line.sku || line.product.sku,
        availableStock,
        pricingConfig: cfg,
        effectivePricingConfig: effectiveView.config,
        productQuotes: quotes,
        outcome,
        unitPriceLkr: outcome.ok ? outcome.unitPriceLkr : retailUnitPriceLkr,
        lineTotalLkr: outcome.ok ? outcome.lineTotalLkr : retailUnitPriceLkr * line.quantity,
      };
    });
  }, [canUseNonRetailPricing, cart, customerMode, pricingByProductId, selectedCustomer, specialQuotations, stockByProductId]);

  const subtotalLkr = useMemo(
    () => resolvedCart.reduce((sum, l) => sum + l.lineTotalLkr, 0),
    [resolvedCart]
  );

  const totalQtyInCartByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.product.id, (map.get(line.product.id) || 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const totalQtyInCartByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      const key = `${line.product.id}::${line.variantId || ''}`;
      map.set(key, (map.get(key) || 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const clampedDiscount = Math.max(0, Math.min(subtotalLkr, Math.round(discountLkr || 0)));
  const finalPayablePreview = Math.max(0, subtotalLkr - clampedDiscount);
  const effectiveAmountInput = autoFillFullPayment ? finalPayablePreview : amountPaidInput;

  const paymentCalc = useMemo(
    () =>
      computeWalkInPaymentState({
        subtotalLkr,
        discountLkr: clampedDiscount,
        amountEnteredLkr: effectiveAmountInput,
        paymentMethod,
      }),
    [clampedDiscount, effectiveAmountInput, paymentMethod, subtotalLkr]
  );

  const handleAddToCart = (product: Product, chosenVariant?: ProductVariant) => {
    setError(null);
    let selectedVariant = chosenVariant;
    if (hasVariationsEnabled(product) && !selectedVariant) {
      const activeVariants = getEffectiveVariantsForStorefront(product);
      if (activeVariants.length === 0) {
        setError(`No active variations are configured for "${product.name}".`);
        return;
      }
      if (activeVariants.length === 1) {
        selectedVariant = activeVariants[0];
      } else {
        setVariantPickerProduct(product);
        return;
      }
    }

    const available = selectedVariant
      ? Math.max(0, selectedVariant.stockQuantity)
      : stockByProductId.get(product.id) ?? 0;
    const cartKey = `${product.id}::${selectedVariant?.id || ''}`;
    const alreadyInCart = totalQtyInCartByKey.get(cartKey) || 0;
    const displayTitle = selectedVariant ? `${product.name} (${selectedVariant.label})` : product.name;

    if (available <= 0) {
      setError(`"${displayTitle}" is currently out of stock.`);
      return;
    }
    if (alreadyInCart + 1 > available) {
      setError(`Only ${available} unit(s) of "${displayTitle}" available in warehouse.`);
      return;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (l) =>
          l.product.id === product.id &&
          (l.variantId || '') === (selectedVariant?.id || '') &&
          l.pricingType === 'retail'
      );
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          lineId: `${product.id}_${selectedVariant?.id || 'std'}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          product,
          variantId: selectedVariant?.id,
          variantLabel: selectedVariant ? getVariantDisplayLabel(selectedVariant) : undefined,
          sku: selectedVariant?.sku || product.sku,
          quantity: 1,
          pricingType: 'retail',
        },
      ];
    });
  };

  const handleQtyChange = (lineId: string, nextQty: number) => {
    const target = resolvedCart.find((l) => l.lineId === lineId);
    if (!target) return;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.lineId !== lineId));
      return;
    }
    const cartKey = `${target.product.id}::${target.variantId || ''}`;
    const available = target.availableStock;
    const otherQty = (totalQtyInCartByKey.get(cartKey) || 0) - target.quantity;
    const maxForLine = Math.max(1, available - otherQty);
    const clamped = Math.min(maxForLine, Math.round(nextQty));
    if (nextQty > maxForLine) {
      setError(`Stock limit reached: max ${available} unit(s) available for "${target.product.name}${target.resolvedVariantLabel ? ` (${target.resolvedVariantLabel})` : ''}".`);
    } else {
      setError(null);
    }
    setCart((prev) =>
      prev.map((l) => (l.lineId === lineId ? { ...l, quantity: clamped } : l))
    );
  };

  const handlePricingTypeChange = (
    lineId: string,
    pricingType: PricingRequestMode,
    specialQuotationId?: string,
    customNegotiatedUnitPriceLkr?: number
  ) => {
    setCart((prev) =>
      prev.map((l) =>
        l.lineId === lineId
          ? {
              ...l,
              pricingType,
              specialQuotationId,
              customNegotiatedUnitPriceLkr,
            }
          : l
      )
    );
  };

  const handleCreateQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canCreateCustomers || savingCust) return;
    setSavingCust(true);
    setError(null);
    try {
      const saved = await saveWalkInCustomer(
        {
          name: newCustName,
          phone: newCustPhone,
          email: newCustEmail,
          addressLine: newCustAddress,
          customerClassification: newCustClassification,
          notes: newCustNotes,
          customerSource: 'walk_in',
        },
        customers,
        actor
      );
      setCustomerMode('registered');
      setSelectedCustomer(saved);
      setNotice(`Customer "${saved.name}" registered and selected for this sale.`);
      setAddCustOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustEmail('');
      setNewCustAddress('');
      setNewCustClassification('retail');
      setNewCustNotes('');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to register customer.'));
    } finally {
      setSavingCust(false);
    }
  };

  const handleCompleteSale = async () => {
    if (!actor || !canCreate || submitting) return;
    setError(null);
    setNotice(null);

    if (customerMode === 'registered' && !selectedCustomer) {
      setError('Step 1: Select an existing customer, add a new customer, or switch to Guest Customer.');
      return;
    }
    if (cart.length === 0) {
      setError('Step 2: Add at least one product to the POS cart.');
      return;
    }

    const invalidLine = resolvedCart.find((l) => !l.outcome.ok);
    if (invalidLine && !invalidLine.outcome.ok) {
      setError(invalidLine.outcome.error);
      return;
    }

    setSubmitting(true);
    try {
      // Server-side validation when non-retail tiers are selected
      const hasNonRetail = cart.some((l) => l.pricingType !== 'retail');
      if (hasNonRetail && user) {
        const token = await user.getIdToken();
        const res = await fetch('/api/pricing/validate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            customerId: customerMode === 'registered' ? selectedCustomer?.id : undefined,
            customerEmail: customerMode === 'registered' ? selectedCustomer?.email : undefined,
            customerPhone: customerMode === 'registered' ? selectedCustomer?.phone : undefined,
            items: cart.map((l) => ({
              productId: l.product.id,
              variantId: l.variantId,
              variantLabel: l.variantLabel,
              sku: l.sku,
              quantity: l.quantity,
              pricingType: l.pricingType,
              specialQuotationId: l.specialQuotationId,
              customNegotiatedUnitPriceLkr: l.customNegotiatedUnitPriceLkr,
            })),
          }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Authorized pricing validation failed.');
        }
      }

      const saleRecord = await completeWalkInSale(
        {
          customerType: customerMode,
          customer: customerMode === 'registered' ? selectedCustomer : null,
          guestName: customerMode === 'guest' ? guestName : undefined,
          guestPhone: customerMode === 'guest' ? guestPhone : undefined,
          items: resolvedCart.map((l) => ({
            product: l.product,
            variantId: l.variantId,
            variantLabel: l.resolvedVariantLabel || l.variantLabel,
            sku: l.resolvedSku,
            quantity: l.quantity,
            pricingType: l.pricingType,
            specialQuotationId: l.specialQuotationId,
            customNegotiatedUnitPriceLkr: l.customNegotiatedUnitPriceLkr,
            validatedUnitPriceLkr: l.unitPriceLkr,
            validatedTierLabel: l.outcome.ok ? l.outcome.tierLabel : undefined,
          })),
          discountLkr: clampedDiscount,
          amountPaidInputLkr: effectiveAmountInput,
          paymentMethod,
          paymentReference,
          paymentNotes,
          saleNotes,
        },
        actor
      );

      setCompletedReceipt(saleRecord);
      if (packagingBundle?.canView) {
        setPendingPackagingSale(saleRecord);
      }
      setNotice(
        `Sale ${saleRecord.saleId} completed (${saleRecord.paymentStatus.replace('_', ' ').toUpperCase()}) & inventory deducted.`
      );
      // Reset POS cart & payment fields for next customer
      setCart([]);
      setDiscountLkr(0);
      setAutoFillFullPayment(true);
      setAmountPaidInput(0);
      setPaymentReference('');
      setPaymentNotes('');
      setSaleNotes('');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to complete walk-in sale.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            {error ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top POS Bar */}
      <div className="bg-white rounded-2xl border border-[#a5d6a7] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
            <ShoppingCart className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Direct Office Walk-in POS Counter
            </h2>
            <p className="text-xs text-[#4a554a]">
              Authorized in-person billing, partial payment ledger, and live warehouse stock deduction.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canViewCustomers && (
            <Link
              href={`${basePath}/customers`}
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Customers CRM</span>
            </Link>
          )}
          <Link
            href={`${basePath}/walk-in-history`}
            className="h-9 px-3.5 rounded-lg bg-[#e8f5e9] border border-[#81c784] hover:bg-[#a5d6a7]/40 text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <History className="w-3.5 h-3.5" />
            <span>Walk-in Sales History</span>
          </Link>
        </div>
      </div>

      {packagingBundle && packagingBundle.canView && pendingPackagingSale && (
        <div className="bg-white rounded-2xl border border-[#81c784] p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Step 5 (Explicit Confirmation): Confirm Packaging Used for Completed Sale{' '}
              <span className="font-mono">{pendingPackagingSale.saleId}</span>
            </span>
            <button
              type="button"
              onClick={() => setPendingPackagingSale(null)}
              className="p-1 rounded hover:bg-[#f5f7f5] text-[#5c685c]"
              aria-label="Dismiss packaging confirmation panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <PackagingRequirementsCard
            mode="confirmable"
            sourceType="walkin_pos_sale"
            sourceId={pendingPackagingSale.id || pendingPackagingSale.saleId}
            sourceReference={pendingPackagingSale.saleId}
            sourceStatus={pendingPackagingSale.saleStatus}
            sourceItems={(pendingPackagingSale.items || []).map((it) => ({
              productId: it.productId,
              productSku: it.sku,
              productName: it.productName,
              variantLabel: it.variantLabel,
              quantity: it.quantity,
            }))}
            bundle={packagingBundle}
            currencySymbol={currency}
            compact
            onConsumed={(rec, already) => {
              setNotice(
                already
                  ? `Packaging already confirmed for ${rec.sourceReference} (${rec.consumptionNumber}).`
                  : `Confirmed packaging consumption ${rec.consumptionNumber} for POS sale ${rec.sourceReference}.`
              );
            }}
          />
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Step 1 (Customer) + Step 2 (Product Catalog) */}
        <div className="xl:col-span-7 space-y-5">
          {/* STEP 1: SELECT CUSTOMER */}
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Step 1
                </span>
                <h3 className="text-sm font-extrabold text-[#171c18]">Select Customer</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomerMode('registered')}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    customerMode === 'registered'
                      ? 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] border border-[#e6ebe6] text-[#4a554a]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Registered Customer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('guest')}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    customerMode === 'guest'
                      ? 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] border border-[#e6ebe6] text-[#4a554a]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Guest Customer</span>
                </button>
                {canCreateCustomers && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setAddCustOpen(true);
                    }}
                    className="h-8 px-3 rounded-lg border border-[#1b5e20] bg-[#e8f5e9] hover:bg-[#a5d6a7]/40 text-[#1b5e20] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>New Customer</span>
                  </button>
                )}
              </div>
            </div>

            {customerMode === 'guest' ? (
              <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-4 space-y-3">
                <div className="text-xs font-semibold text-[#1b5e20]">
                  Guest Checkout Mode — Purchase will record without creating or overwriting any CRM customer profile.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold block mb-1 text-[#4a554a]">
                      Receipt Display Name (Optional)
                    </label>
                    <input
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Walk-in Guest"
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6]"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1 text-[#4a554a]">
                      Reference Phone (Optional)
                    </label>
                    <input
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="Optional mobile for receipt"
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#e6ebe6]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedCustomer ? (
                  <div className="p-3.5 rounded-xl bg-[#e8f5e9]/70 border border-[#81c784] flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs space-y-0.5">
                      <div className="font-extrabold text-[#1b5e20] flex items-center gap-2 flex-wrap">
                        <span>{selectedCustomer.name}</span>
                        <span className="px-2 py-0.5 rounded bg-white text-[10px] uppercase">
                          {selectedCustomer.loyaltyTier}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                            selectedCustomer.customerClassification === 'wholesale'
                              ? 'bg-[#1b5e20] text-white'
                              : 'bg-white border border-[#e6ebe6] text-[#4a554a]'
                          }`}
                        >
                          {selectedCustomer.customerClassification === 'wholesale' ? 'Wholesale Account' : 'Retail'}
                        </span>
                      </div>
                      <div className="text-[#4a554a] font-mono">
                        {selectedCustomer.phone}
                        {selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}
                      </div>
                      <div className="text-[11px] text-[#4a554a]">
                        Lifetime Orders: <strong>{selectedCustomer.totalOrders}</strong> &bull; Spent:{' '}
                        <strong>
                          {currency} {(selectedCustomer.totalSpentLkr || 0).toLocaleString()}
                        </strong>
                        {(selectedCustomer.outstandingBalanceLkr || 0) > 0 && (
                          <span className="ml-2 text-[#ba1a1a] font-bold">
                            &bull; Outstanding: {currency}{' '}
                            {(selectedCustomer.outstandingBalanceLkr || 0).toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(null)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-xs font-bold hover:border-[#ba1a1a] hover:text-[#ba1a1a]"
                    >
                      Change Customer
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={customerQuery}
                        onChange={(e) => setCustomerQuery(e.target.value)}
                        placeholder="Search customer by name or mobile number (e.g. 0771234567)..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
                      />
                    </div>
                    {matchingCustomers.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs text-[#4a554a] flex items-center justify-between gap-2">
                        <span>No matching registered customers found.</span>
                        {canCreateCustomers && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewCustName(customerQuery);
                              setAddCustOpen(true);
                            }}
                            className="font-bold text-[#1b5e20] hover:underline"
                          >
                            + Register Customer
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                        {matchingCustomers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedCustomer(c)}
                            className="p-2.5 rounded-xl bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#e6ebe6] hover:border-[#81c784] text-left transition-colors text-xs"
                          >
                            <div className="font-bold text-[#171c18] truncate flex items-center gap-1.5">
                              <span className="truncate">{c.name}</span>
                              {c.customerClassification === 'wholesale' && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1b5e20] text-white text-[9px] font-extrabold uppercase shrink-0">
                                  Wholesale
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[#1b5e20]">{c.phone}</div>
                            <div className="text-[10px] text-[#717a6d] truncate">
                              {c.totalOrders} orders &bull; {currency}{' '}
                              {(c.totalSpentLkr || 0).toLocaleString()}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* STEP 2: SELECT PRODUCTS */}
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Step 2
                </span>
                <h3 className="text-sm font-extrabold text-[#171c18]">Select Products</h3>
              </div>
              <span className="text-[11px] font-semibold text-[#4a554a]">
                {filteredProducts.length} SKU{filteredProducts.length === 1 ? '' : 's'} shown
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="relative sm:col-span-6">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search product name, SKU, or barcode..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="sm:col-span-3 h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="sm:col-span-3 h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="py-12 text-center space-y-2 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6]">
                <Package className="w-8 h-8 text-[#81c784] mx-auto" />
                <p className="text-xs font-bold text-[#171c18]">No products match your search</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[560px] overflow-y-auto pr-1">
                {filteredProducts.map((product) => {
                  const variantsEnabled = hasVariationsEnabled(product);
                  const activeVariants = variantsEnabled
                    ? getEffectiveVariantsForStorefront(product)
                    : [];
                  const stockQty = variantsEnabled
                    ? activeVariants.reduce((sum, v) => sum + Math.max(0, v.stockQuantity), 0)
                    : stockByProductId.get(product.id) ?? 0;
                  const inCart = totalQtyInCartByProduct.get(product.id) || 0;
                  const remaining = Math.max(0, stockQty - inCart);
                  const outOfStock = remaining <= 0 || (variantsEnabled && activeVariants.length === 0);
                  const priceSummary = getProductListingPriceSummary(product);
                  const prodPricingCfg = pricingByProductId.get(product.id);
                  const fiveSummary = computeProductFivePriceSummary(
                    product,
                    prodPricingCfg,
                    specialQuotations
                  );
                  const hasSpecialOrTier =
                    fiveSummary.specialActive ||
                    fiveSummary.wholesaleActive ||
                    fiveSummary.bulkActive ||
                    fiveSummary.quotationRefActive;

                  return (
                    <div
                      key={product.id}
                      className="rounded-xl border border-[#e6ebe6] hover:border-[#81c784] bg-[#f5f7f5]/50 p-3 flex flex-col justify-between gap-2.5 transition-colors"
                    >
                      <div className="flex items-start gap-2.5">
                        <StoreImage
                          src={product.image}
                          alt={product.name}
                          className="w-12 h-12 rounded-lg object-cover border border-[#e6ebe6] bg-white shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-[#171c18] line-clamp-2 leading-snug">
                            {product.name}
                          </div>
                          <div className="text-[10px] font-mono text-[#717a6d] truncate mt-0.5">
                            {product.sku}
                            {product.barcode ? ` · ${product.barcode}` : ''}
                          </div>
                          <div className="text-[10px] text-[#4a554a] truncate">
                            {product.brand}
                            {variantsEnabled && activeVariants.length > 0 && (
                              <span className="ml-1.5 font-bold text-[#1b5e20]">
                                &bull; {activeVariants.length} options
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#e6ebe6]">
                        <div>
                          <div className="text-xs font-extrabold text-[#1b5e20] tabular-nums">
                            {priceSummary.hasPriceRange
                              ? `${currency} ${priceSummary.minPriceLkr.toLocaleString()} – ${priceSummary.maxPriceLkr.toLocaleString()}`
                              : `${currency} ${priceSummary.minPriceLkr.toLocaleString()}`}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span
                              className={`text-[10px] font-bold tabular-nums ${
                                stockQty <= 0
                                  ? 'text-[#ba1a1a]'
                                  : stockQty <= 10
                                  ? 'text-[#1b5e20]'
                                  : 'text-[#388e3c]'
                              }`}
                            >
                              {stockQty <= 0 ? 'Out of Stock' : `${remaining} avail (${stockQty})`}
                            </span>
                            {hasSpecialOrTier && (
                              <span
                                title="Special, wholesale, bulk, or quotation tiers available in cart"
                                className="text-[#1b5e20] inline-flex items-center gap-0.5"
                              >
                                <BadgePercent className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => handleAddToCart(product)}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
                            outOfStock
                              ? 'bg-[#e6ebe6] text-[#717a6d] cursor-not-allowed'
                              : 'bg-[#1b5e20] hover:bg-[#388e3c] text-white'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{variantsEnabled && activeVariants.length > 1 ? 'Choose' : 'Add'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Step 3 (Cart) + Step 4 (Payment) + Step 5 (Complete Sale) */}
        <div className="xl:col-span-5 space-y-5 xl:sticky xl:top-20">
          {/* STEP 3: MANAGE CART */}
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Step 3
                </span>
                <h3 className="text-sm font-extrabold text-[#171c18]">POS Cart &amp; Discount</h3>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-extrabold tabular-nums">
                {cart.reduce((s, l) => s + l.quantity, 0)} item(s)
              </span>
            </div>

            {resolvedCart.length === 0 ? (
              <div className="py-8 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
                Select products from the catalog to start building the walk-in invoice.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {resolvedCart.map((line) => {
                  const cfg = line.effectivePricingConfig;
                  const canWholesale = Boolean(cfg?.wholesaleEnabled);
                  const canBulk = Boolean(cfg?.bulkEnabled && (cfg.bulkTiers?.length || 0) > 0);
                  const canSpecialPrice = Boolean(
                    cfg?.specialPriceEnabled && isSpecialPriceCurrentlyValid(cfg).valid
                  );
                  const canQuoteRef = Boolean(
                    cfg?.quotationEnabled && (cfg.quotationPriceLkr || 0) > 0
                  );
                  const isCustomNegotiated =
                    line.pricingType === 'special_quotation' &&
                    !line.specialQuotationId &&
                    line.customNegotiatedUnitPriceLkr !== undefined;
                  const selectValue =
                    line.pricingType === 'special_quotation' && line.specialQuotationId
                      ? `sq:${line.specialQuotationId}`
                      : isCustomNegotiated
                      ? 'custom_quote'
                      : line.pricingType;

                  return (
                    <div
                      key={line.lineId}
                      className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[#171c18] truncate">
                            {line.product.name}
                          </div>
                          {line.resolvedVariantLabel && (
                            <div className="text-[11px] font-semibold text-[#1b5e20] truncate">
                              Option: {line.resolvedVariantLabel}
                            </div>
                          )}
                          <div className="text-[10px] font-mono text-[#717a6d]">
                            {line.resolvedSku} &bull; Unit: {currency}{' '}
                            {line.unitPriceLkr.toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleQtyChange(line.lineId, 0)}
                          className="p-1 rounded text-[#ba1a1a] hover:bg-[#ffdad6]/50"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {canUseNonRetailPricing && (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              value={selectValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val.startsWith('sq:')) {
                                  handlePricingTypeChange(
                                    line.lineId,
                                    'special_quotation',
                                    val.slice(3),
                                    undefined
                                  );
                                } else if (val === 'custom_quote') {
                                  handlePricingTypeChange(
                                    line.lineId,
                                    'special_quotation',
                                    undefined,
                                    line.unitPriceLkr || line.retailUnitPriceLkr
                                  );
                                } else {
                                  handlePricingTypeChange(
                                    line.lineId,
                                    val as PricingRequestMode,
                                    undefined,
                                    undefined
                                  );
                                }
                              }}
                              className="h-7 px-2 rounded bg-white border border-[#e6ebe6] text-[10px] font-bold text-[#1b5e20]"
                            >
                              <option value="auto">Auto Best Rate</option>
                              <option value="retail">
                                Retail ({currency} {line.retailUnitPriceLkr.toLocaleString()})
                              </option>
                              {canSpecialPrice && cfg && (
                                <option value="special">
                                  Special: {cfg.specialPriceLabel || 'Promo'} ({currency}{' '}
                                  {Math.round(cfg.specialPriceLkr || 0).toLocaleString()})
                                </option>
                              )}
                              {canWholesale && cfg && (
                                <option value="wholesale">
                                  Wholesale ({currency} {cfg.wholesalePriceLkr.toLocaleString()}, min{' '}
                                  {cfg.wholesaleMinQty})
                                </option>
                              )}
                              {canBulk && <option value="bulk">Bulk Tier Pricing</option>}
                              {canQuoteRef && cfg && (
                                <option value="special_quotation">
                                  Quotation Ref ({currency}{' '}
                                  {Math.round(cfg.quotationPriceLkr || 0).toLocaleString()})
                                </option>
                              )}
                              {line.productQuotes.map((sq) => (
                                <option key={sq.id} value={`sq:${sq.id}`}>
                                  Quote: {sq.arrangementLabel} ({currency}{' '}
                                  {sq.unitPriceLkr.toLocaleString()})
                                </option>
                              ))}
                              <option value="custom_quote">Custom Negotiated Rate...</option>
                            </select>

                            {isCustomNegotiated && (
                              <input
                                type="number"
                                min={1}
                                value={line.customNegotiatedUnitPriceLkr ?? ''}
                                onChange={(e) =>
                                  handlePricingTypeChange(
                                    line.lineId,
                                    'special_quotation',
                                    undefined,
                                    Math.max(1, Math.round(Number(e.target.value) || 0))
                                  )
                                }
                                placeholder="Unit LKR"
                                className="w-24 h-7 px-2 rounded bg-white border border-[#81c784] text-[10px] font-bold tabular-nums text-[#1b5e20]"
                              />
                            )}
                          </div>
                          {line.outcome.ok && line.outcome.eligibilityReason && (
                            <div className="text-[10px] font-semibold text-[#388e3c]">
                              {formatPricingTypeLabel(line.outcome.pricingType)} &bull;{' '}
                              {line.outcome.eligibilityReason}
                            </div>
                          )}
                        </div>
                      )}

                      {!line.outcome.ok && (
                        <div className="text-[10px] font-semibold text-[#ba1a1a]">
                          {line.outcome.error}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <div className="inline-flex items-center gap-1 bg-white rounded-lg border border-[#e6ebe6] p-0.5">
                          <button
                            type="button"
                            onClick={() => handleQtyChange(line.lineId, line.quantity - 1)}
                            className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#f5f7f5]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, line.availableStock)}
                            value={line.quantity}
                            onChange={(e) =>
                              handleQtyChange(line.lineId, Number(e.target.value) || 1)
                            }
                            className="w-10 text-center font-bold tabular-nums bg-transparent outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleQtyChange(line.lineId, line.quantity + 1)}
                            className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#f5f7f5]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="font-extrabold text-[#1b5e20] tabular-nums">
                          {currency} {line.lineTotalLkr.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-[#e6ebe6] grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1 text-[#4a554a]">
                  Authorized Discount ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  max={subtotalLkr}
                  value={discountLkr}
                  onChange={(e) => setDiscountLkr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-bold tabular-nums"
                />
              </div>
              <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] px-3 py-2 flex flex-col justify-center text-right">
                <span className="text-[10px] font-bold uppercase text-[#4a554a]">
                  Final Payable
                </span>
                <span className="text-base font-extrabold text-[#1b5e20] tabular-nums">
                  {currency} {paymentCalc.finalPayableLkr.toLocaleString()}
                </span>
              </div>
            </div>
          </section>

          {/* STEP 4 & 5: PAYMENT MANAGEMENT & COMPLETE SALE */}
          <section className="bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Step 4 &amp; 5
                </span>
                <h3 className="text-sm font-extrabold text-[#171c18]">
                  Payment &amp; Complete Sale
                </h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                  paymentCalc.paymentStatus === 'paid'
                    ? 'bg-[#1b5e20] text-white'
                    : paymentCalc.paymentStatus === 'partially_paid'
                    ? 'bg-[#e8f5e9] border border-[#81c784] text-[#1b5e20]'
                    : 'bg-[#ffdad6]/70 text-[#93000a]'
                }`}
              >
                {paymentCalc.paymentStatus.replace('_', ' ')}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1.5 text-[#4a554a]">Payment Method</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ['cash', 'Cash'],
                      ['bank_transfer', 'Bank Transfer'],
                      ['card', 'Card Payment'],
                      ['other', 'Other'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPaymentMethod(key)}
                      className={`h-8 px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                        paymentMethod === key
                          ? 'bg-[#1b5e20] border-[#1b5e20] text-white'
                          : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#171c18] hover:border-[#81c784]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-[#4a554a]">Amount Paid ({currency})</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoFillFullPayment(true);
                        setAmountPaidInput(paymentCalc.finalPayableLkr);
                      }}
                      className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold hover:bg-[#a5d6a7]/40"
                    >
                      Full
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoFillFullPayment(false);
                        setAmountPaidInput(Math.round(paymentCalc.finalPayableLkr / 2));
                      }}
                      className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-bold"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoFillFullPayment(false);
                        setAmountPaidInput(0);
                      }}
                      className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-bold"
                    >
                      Unpaid (0)
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  value={effectiveAmountInput}
                  onChange={(e) => {
                    setAutoFillFullPayment(false);
                    setAmountPaidInput(Math.max(0, Number(e.target.value) || 0));
                  }}
                  className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-extrabold text-sm tabular-nums text-[#1b5e20]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold block mb-1 text-[#4a554a]">
                    Payment Reference (Optional)
                  </label>
                  <input
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Slip / Card Auth / Receipt #"
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1 text-[#4a554a]">
                    Sale Notes (Optional)
                  </label>
                  <input
                    value={saleNotes}
                    onChange={(e) => setSaleNotes(e.target.value)}
                    placeholder="Counter pickup notes..."
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>

              {paymentCalc.outstandingBalanceLkr > 0 && (
                <div>
                  <label className="font-bold block mb-1 text-[#4a554a]">
                    Partial / Balance Payment Notes (Optional)
                  </label>
                  <input
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder="Promised settlement date or agreement..."
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              )}

              {/* Financial Summary Readout */}
              <div className="bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Total Amount</span>
                  <span className="font-bold tabular-nums">
                    {currency} {paymentCalc.subtotalLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4a554a]">Discount</span>
                  <span className="font-bold tabular-nums text-[#1b5e20]">
                    &minus;{currency} {paymentCalc.discountLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-[#171c18]">
                  <span>Final Payable Amount</span>
                  <span className="tabular-nums">
                    {currency} {paymentCalc.finalPayableLkr.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-[#1b5e20]">
                  <span>Amount Paid</span>
                  <span className="tabular-nums">
                    {currency} {paymentCalc.amountPaidLkr.toLocaleString()}
                  </span>
                </div>
                {paymentCalc.changeDueLkr > 0 && (
                  <div className="flex justify-between font-bold text-[#388e3c]">
                    <span>Change Due (Cash)</span>
                    <span className="tabular-nums">
                      {currency} {paymentCalc.changeDueLkr.toLocaleString()}
                    </span>
                  </div>
                )}
                <div
                  className={`flex justify-between pt-1.5 border-t border-[#e6ebe6] font-extrabold ${
                    paymentCalc.outstandingBalanceLkr > 0 ? 'text-[#ba1a1a]' : 'text-[#1b5e20]'
                  }`}
                >
                  <span>Outstanding Balance</span>
                  <span className="tabular-nums">
                    {currency} {paymentCalc.outstandingBalanceLkr.toLocaleString()}
                  </span>
                </div>
              </div>

              {packagingBundle && packagingBundle.canView && (
                <PackagingRequirementsCard
                  mode="preview_only"
                  sourceType="walkin_pos_sale"
                  sourceItems={resolvedCart.map((l) => ({
                    productId: l.product.id,
                    productSku: l.resolvedSku,
                    productName: l.product.name,
                    variantLabel: l.resolvedVariantLabel || l.variantLabel,
                    quantity: l.quantity,
                  }))}
                  bundle={packagingBundle}
                  currencySymbol={currency}
                  compact
                />
              )}

              {canCreate ? (
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void handleCompleteSale()}
                  className="w-full h-11 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <Receipt className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Processing Sale & Deducting Stock...'
                      : 'Complete Walk-in Sale & Issue Receipt'}
                  </span>
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-center text-[11px] font-bold text-[#4a554a]">
                  View-only Walk-in POS access. Contact the Owner to enable sale creation.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Quick Register Walk-in Customer Modal */}
      {addCustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setAddCustOpen(false)} />
          <form
            onSubmit={handleCreateQuickCustomer}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                Register Walk-in Customer
              </h3>
              <button type="button" onClick={() => setAddCustOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Customer Name *</label>
                <input
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Full customer name"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">
                  Mobile Number * (Unique Identifier)
                </label>
                <input
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="0771234567"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
                {duplicateCheckForNewCustomer && (
                  <div className="mt-1.5 p-2 rounded-lg bg-[#ffdad6]/50 border border-[#ba1a1a]/30 text-[11px] text-[#93000a] flex items-center justify-between gap-2">
                    <span>
                      Already registered: <strong>{duplicateCheckForNewCustomer.name}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerMode('registered');
                        setSelectedCustomer(duplicateCheckForNewCustomer);
                        setAddCustOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-white text-[#1b5e20] font-bold border border-[#81c784]"
                    >
                      Select Existing
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold block mb-1">Email Address (Optional)</label>
                <input
                  type="email"
                  value={newCustEmail}
                  onChange={(e) => setNewCustEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Address (Optional)</label>
                <input
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  placeholder="Street / Town / Area"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Customer Classification</label>
                <select
                  value={newCustClassification}
                  onChange={(e) =>
                    setNewCustClassification(e.target.value as CustomerClassification)
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="retail">Retail Customer</option>
                  <option value="wholesale">Wholesale Account</option>
                </select>
              </div>

              <div>
                <label className="font-bold block mb-1">Customer Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={newCustNotes}
                  onChange={(e) => setNewCustNotes(e.target.value)}
                  placeholder="Preferences, skincare type, wholesale notes..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddCustOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCust || Boolean(duplicateCheckForNewCustomer)}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{savingCust ? 'Registering...' : 'Save & Select Customer'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Variation Selection Modal for Multi-Variant Products */}
      {variantPickerProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setVariantPickerProduct(null)}
          />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-2 border-b border-[#e6ebe6]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#388e3c]">
                  Select Product Variation
                </span>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  {variantPickerProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVariantPickerProduct(null)}
                className="p-1 rounded-lg hover:bg-[#f5f7f5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {getEffectiveVariantsForStorefront(variantPickerProduct).map((variant) => {
                const cartKey = `${variantPickerProduct.id}::${variant.id}`;
                const inCart = totalQtyInCartByKey.get(cartKey) || 0;
                const remaining = Math.max(0, variant.stockQuantity - inCart);
                const disabled = remaining <= 0;
                const price = getVariantSellingPriceLkr(variantPickerProduct, variant);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      handleAddToCart(variantPickerProduct, variant);
                      setVariantPickerProduct(null);
                    }}
                    className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 text-xs ${
                      disabled
                        ? 'border-[#e6ebe6] bg-[#f5f7f5] opacity-60 cursor-not-allowed'
                        : 'border-[#e6ebe6] bg-[#f5f7f5]/60 hover:bg-[#e8f5e9] hover:border-[#81c784]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#171c18]">
                        {getVariantDisplayLabel(variant)}
                      </div>
                      <div className="text-[10px] font-mono text-[#717a6d]">
                        {variant.sku || variantPickerProduct.sku} &bull;{' '}
                        {disabled ? 'Out of stock' : `${remaining} remaining`}
                      </div>
                    </div>
                    <div className="font-extrabold text-[#1b5e20] tabular-nums shrink-0">
                      {currency} {price.toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Printable / PDF Receipt Modal */}
      {completedReceipt && (
        <WalkInReceiptModal
          sale={completedReceipt}
          onClose={() => setCompletedReceipt(null)}
        />
      )}
    </div>
  );
}
