import { NextRequest } from 'next/server';
import { getProductById } from './catalog';
import {
  getFirestoreRestDoc,
  FirestoreRestError,
  runFirestoreRestQuery,
} from './firestore-rest';
import {
  ComputedInvoiceData,
  InvoiceValidationInput,
  normalizeInvoicePrefix,
  normalizeRegisteredCustomerId,
  toMinorUnits,
  validateAndComputeInvoice,
} from './invoice-validation';
import { DEFAULT_BUSINESS_SETTINGS } from './management-service';
import { resolveAuthorizedProductUnitPrice } from './pricing-utils';
import { sanitizeSingleLine } from './security';
import {
  BulkPriceTier,
  CustomerClassification,
  OrderItem,
  OrderRecord,
  PricingRequestMode,
  PricingType,
  Product,
  ProductPricingConfig,
  ProductVariantAttribute,
  SpecialQuotationPrice,
  WalkInSaleItem,
  WalkInSaleRecord,
  WorkspaceRole,
} from './types';
import {
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
  sanitizeVariantAttributes,
} from './variations';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from './verify-owner-token';

export interface VerifiedInvoiceActor {
  uid: string;
  email: string;
  role: WorkspaceRole;
  idToken: string;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canExport: boolean;
  canUseNonRetailPricing: boolean;
  canReadOrders: boolean;
  canReadWalkInSales: boolean;
}

export type AuthInvoiceOutcome =
  | { ok: true; actor: VerifiedInvoiceActor }
  | { ok: false; status: number; error: string };

export async function authenticateInvoiceActor(
  req: NextRequest,
  requiredAction: 'view' | 'create' | 'edit' | 'create_or_edit' | 'approve'
): Promise<AuthInvoiceOutcome> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access HI OPPA invoice services.',
    };
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status === 'invalid') {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired authentication session. Please sign in again.',
    };
  }
  if (verification.status === 'error') {
    return {
      ok: false,
      status: 503,
      error: 'Authentication service is temporarily unavailable.',
    };
  }

  const claims = verification.user;
  if (isVerifiedOwner(claims)) {
    return {
      ok: true,
      actor: {
        uid: claims.uid,
        email: claims.email || 'hioppa.lk@gmail.com',
        role: 'owner',
        idToken,
        canCreate: true,
        canEdit: true,
        canApprove: true,
        canExport: true,
        canUseNonRetailPricing: true,
        canReadOrders: true,
        canReadWalkInSales: true,
      },
    };
  }

  const dirAccess = await resolveDirectorProfile(idToken, claims.uid, claims.email);
  if (!dirAccess.authorized || !dirAccess.permissions) {
    return {
      ok: false,
      status: 403,
      error: 'Your account is not authorized for management invoice operations.',
    };
  }

  const invPerms = dirAccess.permissions.invoices;
  const hasView = Boolean(invPerms?.view);
  const hasRequiredAction =
    requiredAction === 'view'
      ? hasView
      : requiredAction === 'create'
        ? hasView && Boolean(invPerms?.create)
        : requiredAction === 'edit'
          ? hasView && Boolean(invPerms?.edit)
          : requiredAction === 'approve'
            ? hasView && Boolean(invPerms?.approve)
            : hasView && Boolean(invPerms?.create || invPerms?.edit);

  if (!hasRequiredAction) {
    return {
      ok: false,
      status: 403,
      error: 'Permission denied: your Director profile does not grant the required Invoices permission.',
    };
  }

  return {
    ok: true,
    actor: {
      uid: claims.uid,
      email: claims.email,
      role: 'director',
      idToken,
      canCreate: hasView && Boolean(invPerms?.create),
      canEdit: hasView && Boolean(invPerms?.edit),
      canApprove: hasView && Boolean(invPerms?.approve),
      canExport: hasView && Boolean(invPerms?.export),
      canUseNonRetailPricing: Boolean(dirAccess.permissions.pricing?.view),
      canReadOrders: Boolean(dirAccess.permissions.orders?.view),
      canReadWalkInSales: Boolean(dirAccess.permissions.walkInSales?.view),
    },
  };
}

interface VerifiedHistoricalItemMatch {
  unitPriceLkr: number;
  title: string;
  sku?: string;
  variantId?: string;
  variantLabel?: string;
  variantAttributes?: ProductVariantAttribute[];
  pricingType?: PricingType;
  pricingTierLabel?: string;
  eligibilityReason?: string;
  customNegotiatedPrice?: boolean;
  specialQuotationId?: string;
}

function matchHistoricalOrderItem(
  linkedOrder: OrderRecord | null,
  rawItem: InvoiceValidationInput['items'][number]
): VerifiedHistoricalItemMatch | null {
  if (!linkedOrder || !Array.isArray(linkedOrder.items) || !rawItem.productId) {
    return null;
  }
  const requestedMinor = toMinorUnits(Number(rawItem.unitPriceLkr || 0));
  const rawVariantId = sanitizeSingleLine(rawItem.variantId || '', 80);
  const rawVariant = sanitizeSingleLine(rawItem.variantLabel || '', 100).toLowerCase();

  const candidates = (linkedOrder.items as OrderItem[]).filter(
    (it) => it.productId === rawItem.productId
  );
  if (candidates.length === 0) return null;

  const exactMatch = candidates.find((it) => {
    const priceMatches = toMinorUnits(Number(it.unitPrice || 0)) === requestedMinor;
    if (!priceMatches) return false;
    if (rawVariantId && it.variantId) return it.variantId === rawVariantId;
    if (!rawVariant || !it.variantLabel) return true;
    return it.variantLabel.trim().toLowerCase() === rawVariant;
  });

  if (!exactMatch) return null;
  return {
    unitPriceLkr: Number(exactMatch.unitPrice || 0),
    title: sanitizeSingleLine(exactMatch.productName || rawItem.title, 180) || rawItem.title,
    sku: exactMatch.sku || rawItem.sku,
    variantId: exactMatch.variantId || rawItem.variantId,
    variantLabel: exactMatch.variantLabel || rawItem.variantLabel,
    variantAttributes: exactMatch.variantAttributes || rawItem.variantAttributes,
    pricingType: exactMatch.pricingType || 'retail',
    pricingTierLabel: exactMatch.pricingTierLabel || 'Order Historical Price',
    eligibilityReason: exactMatch.eligibilityReason,
    customNegotiatedPrice: exactMatch.customNegotiatedPrice,
    specialQuotationId: exactMatch.specialQuotationId,
  };
}

function matchHistoricalWalkInItem(
  linkedSale: WalkInSaleRecord | null,
  rawItem: InvoiceValidationInput['items'][number]
): VerifiedHistoricalItemMatch | null {
  if (!linkedSale || !Array.isArray(linkedSale.items) || !rawItem.productId) {
    return null;
  }
  const requestedMinor = toMinorUnits(Number(rawItem.unitPriceLkr || 0));
  const rawVariantId = sanitizeSingleLine(rawItem.variantId || '', 80);
  const rawVariant = sanitizeSingleLine(rawItem.variantLabel || '', 100).toLowerCase();

  const candidates = (linkedSale.items as WalkInSaleItem[]).filter(
    (it) => it.productId === rawItem.productId
  );
  if (candidates.length === 0) return null;

  const exactMatch = candidates.find((it) => {
    const priceMatches = toMinorUnits(Number(it.unitPriceLkr || 0)) === requestedMinor;
    if (!priceMatches) return false;
    if (rawVariantId && it.variantId) return it.variantId === rawVariantId;
    if (!rawVariant || !it.variantLabel) return true;
    return it.variantLabel.trim().toLowerCase() === rawVariant;
  });

  if (!exactMatch) return null;
  return {
    unitPriceLkr: Number(exactMatch.unitPriceLkr || 0),
    title: sanitizeSingleLine(exactMatch.productName || rawItem.title, 180) || rawItem.title,
    sku: exactMatch.sku || rawItem.sku,
    variantId: exactMatch.variantId || rawItem.variantId,
    variantLabel: exactMatch.variantLabel || rawItem.variantLabel,
    variantAttributes: exactMatch.variantAttributes || rawItem.variantAttributes,
    pricingType: exactMatch.pricingType || 'retail',
    pricingTierLabel: exactMatch.pricingTierLabel || 'Walk-in Historical Price',
    eligibilityReason: exactMatch.eligibilityReason,
    customNegotiatedPrice: exactMatch.customNegotiatedPrice,
    specialQuotationId: exactMatch.specialQuotationId,
  };
}

export async function verifyInvoiceReferencesAndNormalize(params: {
  payload: InvoiceValidationInput;
  actor: VerifiedInvoiceActor;
  excludeInvoiceId?: string;
}): Promise<
  | {
      ok: true;
      data: ComputedInvoiceData;
      invoicePrefix: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      errors?: string[];
    }
> {
  const { payload, actor, excludeInvoiceId } = params;

  if (!payload || typeof payload !== 'object') {
    return { ok: false, status: 400, error: 'Invalid invoice payload.' };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0 || rawItems.length > 50) {
    return {
      ok: false,
      status: 400,
      error: 'An invoice must include between 1 and 50 line items.',
    };
  }

  let invoicePrefix = normalizeInvoicePrefix(DEFAULT_BUSINESS_SETTINGS.invoicePrefix);
  let defaultCurrency = DEFAULT_BUSINESS_SETTINGS.defaultCurrency || 'LKR';
  try {
    const settingsDoc = await getFirestoreRestDoc(actor.idToken, 'businessSettings/main');
    if (settingsDoc.exists && settingsDoc.data) {
      if (typeof settingsDoc.data.invoicePrefix === 'string' && settingsDoc.data.invoicePrefix.trim()) {
        invoicePrefix = normalizeInvoicePrefix(settingsDoc.data.invoicePrefix);
      }
      if (
        typeof settingsDoc.data.defaultCurrency === 'string' &&
        settingsDoc.data.defaultCurrency.trim()
      ) {
        defaultCurrency = sanitizeSingleLine(settingsDoc.data.defaultCurrency, 12).toUpperCase() || 'LKR';
      }
    }
  } catch (err) {
    if (err instanceof FirestoreRestError && (err.status === 401 || err.status === 403)) {
      return {
        ok: false,
        status: 403,
        error: 'Unable to read Business Settings for invoice defaults due to missing permissions.',
      };
    }
  }

  const rawCustomerId = sanitizeSingleLine(
    payload.customerId || payload.customerSnapshot?.customerId || '',
    128
  );
  const customerId = normalizeRegisteredCustomerId(rawCustomerId) || '';
  const requestedRegisteredType =
    payload.customerSnapshot?.customerType === 'registered' && Boolean(customerId);

  let verifiedCustomerClassification: CustomerClassification = 'retail';
  if (requestedRegisteredType && customerId) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(customerId)) {
      return { ok: false, status: 400, error: 'Selected customer ID format is invalid.' };
    }
    try {
      const custDoc = await getFirestoreRestDoc(actor.idToken, `customers/${customerId}`);
      if (!custDoc.exists) {
        return {
          ok: false,
          status: 404,
          error: `Registered customer "${customerId}" could not be found in Firestore.`,
        };
      }
      if (custDoc.data?.customerClassification === 'wholesale') {
        verifiedCustomerClassification = 'wholesale';
      }
    } catch (err) {
      if (err instanceof FirestoreRestError && (err.status === 401 || err.status === 403)) {
        return {
          ok: false,
          status: 403,
          error: 'Permission denied while verifying the selected registered customer.',
        };
      }
      return {
        ok: false,
        status: 503,
        error: 'Unable to verify customer record right now.',
      };
    }
  }

  const linkedOrderId = sanitizeSingleLine(payload.linkedOrderId || '', 128);
  const linkedWalkInSaleId = sanitizeSingleLine(payload.linkedWalkInSaleId || '', 128);

  // Mutual exclusion guard: an invoice can link to at most ONE ERP sales source
  if (linkedOrderId && linkedWalkInSaleId) {
    return {
      ok: false,
      status: 400,
      error: 'An invoice can link to either a Website Order OR a Walk-in Sale, not both.',
    };
  }

  let linkedOrderData: OrderRecord | null = null;
  if (linkedOrderId) {
    if (!actor.canReadOrders) {
      return {
        ok: false,
        status: 403,
        error: 'Permission denied: linking an Order requires Orders View access.',
      };
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(linkedOrderId)) {
      return { ok: false, status: 400, error: 'Linked Order ID format is invalid.' };
    }
    try {
      const orderDoc = await getFirestoreRestDoc(actor.idToken, `orders/${linkedOrderId}`);
      if (!orderDoc.exists || !orderDoc.data) {
        return {
          ok: false,
          status: 404,
          error: `Linked order "${linkedOrderId}" does not exist.`,
        };
      }
      linkedOrderData = orderDoc.data as unknown as OrderRecord;
      if (linkedOrderData.orderStatus === 'cancelled') {
        return {
          ok: false,
          status: 409,
          error: `Linked order "${linkedOrderId}" has been cancelled and cannot be invoiced.`,
        };
      }

      // Guard against duplicate active invoices for the same order
      const dupes = await runFirestoreRestQuery(actor.idToken, {
        from: [{ collectionId: 'invoices' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'linkedOrderId' },
            op: 'EQUAL',
            value: { stringValue: linkedOrderId },
          },
        },
        limit: 20,
      });
      const existingActive = dupes.find(
        (row) => row.id !== excludeInvoiceId && row.data?.status !== 'cancelled'
      );
      if (existingActive) {
        return {
          ok: false,
          status: 409,
          error: `Order "${linkedOrderId}" already has active invoice ${String(
            existingActive.data?.invoiceNumber || existingActive.id
          )}. Cancel that invoice before issuing another.`,
        };
      }
    } catch (err) {
      if (err instanceof FirestoreRestError && (err.status === 401 || err.status === 403)) {
        return { ok: false, status: 403, error: 'Unable to verify linked order record.' };
      }
      return { ok: false, status: 503, error: 'Unable to verify linked order right now.' };
    }
  }

  let linkedWalkInData: WalkInSaleRecord | null = null;
  if (linkedWalkInSaleId) {
    if (!actor.canReadWalkInSales) {
      return {
        ok: false,
        status: 403,
        error: 'Permission denied: linking a Walk-In Sale requires Walk-In Sales View access.',
      };
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(linkedWalkInSaleId)) {
      return { ok: false, status: 400, error: 'Linked Walk-In Sale ID format is invalid.' };
    }
    try {
      const saleDoc = await getFirestoreRestDoc(actor.idToken, `walkInSales/${linkedWalkInSaleId}`);
      if (!saleDoc.exists || !saleDoc.data) {
        return {
          ok: false,
          status: 404,
          error: `Linked Walk-In Sale "${linkedWalkInSaleId}" does not exist.`,
        };
      }
      linkedWalkInData = saleDoc.data as unknown as WalkInSaleRecord;
      if (linkedWalkInData.saleStatus === 'voided') {
        return {
          ok: false,
          status: 409,
          error: `Linked Walk-In Sale "${linkedWalkInSaleId}" is voided and cannot be invoiced.`,
        };
      }

      // Guard against duplicate active invoices for the same walk-in sale
      const dupes = await runFirestoreRestQuery(actor.idToken, {
        from: [{ collectionId: 'invoices' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'linkedWalkInSaleId' },
            op: 'EQUAL',
            value: { stringValue: linkedWalkInSaleId },
          },
        },
        limit: 20,
      });
      const existingActive = dupes.find(
        (row) => row.id !== excludeInvoiceId && row.data?.status !== 'cancelled'
      );
      if (existingActive) {
        return {
          ok: false,
          status: 409,
          error: `Walk-In Sale "${linkedWalkInSaleId}" already has active invoice ${String(
            existingActive.data?.invoiceNumber || existingActive.id
          )}. Cancel that invoice before issuing another.`,
        };
      }
    } catch (err) {
      if (err instanceof FirestoreRestError && (err.status === 401 || err.status === 403)) {
        return { ok: false, status: 403, error: 'Unable to verify linked Walk-In Sale record.' };
      }
      return { ok: false, status: 503, error: 'Unable to verify linked Walk-In Sale right now.' };
    }
  }

  const normalizedInputItems: InvoiceValidationInput['items'] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const rawItem = rawItems[i];
    const itemType = rawItem?.itemType === 'erp_product' ? 'erp_product' : 'manual_item';

    if (itemType === 'manual_item') {
      normalizedInputItems.push({
        ...rawItem,
        itemType: 'manual_item',
        pricingType: undefined,
        pricingTierLabel: undefined,
        specialQuotationId: undefined,
      });
      continue;
    }

    const productId = sanitizeSingleLine(rawItem?.productId || '', 128);
    if (!productId || !/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
      return {
        ok: false,
        status: 400,
        error: `Line item #${i + 1}: Select a valid ERP product.`,
      };
    }

    let product: Product | undefined;
    try {
      const prodDoc = await getFirestoreRestDoc(actor.idToken, `products/${productId}`);
      if (prodDoc.exists && prodDoc.data) {
        product = {
          ...(prodDoc.data as unknown as Product),
          id: (typeof prodDoc.data.id === 'string' && prodDoc.data.id) || productId,
        };
      } else {
        product = getProductById(productId);
      }
    } catch (err) {
      if (err instanceof FirestoreRestError && (err.status === 401 || err.status === 403)) {
        return {
          ok: false,
          status: 403,
          error: 'Permission denied while reading ERP product catalog.',
        };
      }
      product = getProductById(productId);
    }

    // Check historical Order or Walk-in line BEFORE rejecting deleted/archived catalog products
    const historicalMatch =
      matchHistoricalOrderItem(linkedOrderData, { ...rawItem, productId }) ||
      matchHistoricalWalkInItem(linkedWalkInData, { ...rawItem, productId });

    if (historicalMatch) {
      normalizedInputItems.push({
        ...rawItem,
        itemType: 'erp_product',
        productId: product?.id || productId,
        sku: sanitizeSingleLine(historicalMatch.sku || rawItem.sku || product?.sku || '', 64) || undefined,
        title: historicalMatch.title || product?.name || rawItem.title,
        variantId: historicalMatch.variantId || rawItem.variantId,
        variantLabel: historicalMatch.variantLabel || rawItem.variantLabel,
        variantAttributes: historicalMatch.variantAttributes,
        unitPriceLkr: historicalMatch.unitPriceLkr,
        pricingType: historicalMatch.pricingType || 'retail',
        pricingTierLabel: historicalMatch.pricingTierLabel,
        eligibilityReason: historicalMatch.eligibilityReason,
        customNegotiatedPrice: historicalMatch.customNegotiatedPrice,
        specialQuotationId: historicalMatch.specialQuotationId,
      });
      continue;
    }

    if (!product) {
      return {
        ok: false,
        status: 404,
        error: `ERP product "${productId}" was not found.`,
      };
    }

    const requestedPricingType: PricingRequestMode =
      rawItem?.pricingType === 'auto' ||
      rawItem?.pricingType === 'wholesale' ||
      rawItem?.pricingType === 'bulk' ||
      rawItem?.pricingType === 'special' ||
      rawItem?.pricingType === 'special_quotation'
        ? rawItem.pricingType
        : 'retail';

    if (requestedPricingType !== 'retail' && !actor.canUseNonRetailPricing) {
      return {
        ok: false,
        status: 403,
        error: `Permission denied: "${requestedPricingType}" pricing requires Owner authorization or Pricing View permission.`,
      };
    }

    const qtyForPricing = Math.max(1, Math.round(Number(rawItem?.quantity || 1)));
    const variationsOn = hasVariationsEnabled(product);
    const variantIdInput = sanitizeSingleLine(rawItem?.variantId || '', 80);
    const variantLabelInput = sanitizeSingleLine(rawItem?.variantLabel || '', 100);
    const skuInput = sanitizeSingleLine(rawItem?.sku || '', 64);

    let matchedVariant = variationsOn
      ? resolveProductVariant(
          product,
          {
            variantId: variantIdInput,
            variantLabel: variantLabelInput,
            sku: skuInput,
          },
          { activeOnly: true }
        )
      : resolveProductVariant(
          product,
          {
            variantId: variantIdInput,
            variantLabel: variantLabelInput,
            sku: skuInput,
          },
          { activeOnly: false }
        );

    if (variationsOn) {
      const activeVariants = (product.variants || []).filter((v) => v.active !== false);
      if (activeVariants.length === 0) {
        return {
          ok: false,
          status: 400,
          error: `Line item #${i + 1}: "${product.name}" has no active variations configured.`,
        };
      }
      if ((variantIdInput || variantLabelInput || skuInput) && !matchedVariant) {
        return {
          ok: false,
          status: 400,
          error: `Line item #${i + 1}: Selected variation for "${product.name}" is inactive or unavailable.`,
        };
      }
      if (!matchedVariant) {
        if (activeVariants.length === 1) {
          matchedVariant = activeVariants[0];
        } else {
          return {
            ok: false,
            status: 400,
            error: `Line item #${i + 1}: Select an active variation for "${product.name}".`,
          };
        }
      }
    }

    let resolvedUnitPrice =
      variationsOn && matchedVariant
        ? getVariantSellingPriceLkr(product, matchedVariant)
        : Number(product.priceLkr || 0);
    let resolvedPricingType: PricingType = 'retail';
    let resolvedTierLabel =
      variationsOn && matchedVariant
        ? `Retail (${matchedVariant.label})`
        : 'Retail Standard';
    let resolvedEligibilityReason: string | undefined;
    let resolvedCustomNegotiatedPrice = false;
    let resolvedSpecialQuoteId: string | undefined;

    if (requestedPricingType !== 'retail') {
      let productPricing: ProductPricingConfig | null = null;
      try {
        const pricingDoc = await getFirestoreRestDoc(actor.idToken, `productPricing/${product.id}`);
        if (pricingDoc.exists && pricingDoc.data) {
          productPricing = {
            ...(pricingDoc.data as unknown as ProductPricingConfig),
            bulkTiers: Array.isArray(pricingDoc.data.bulkTiers)
              ? (pricingDoc.data.bulkTiers as BulkPriceTier[])
              : [],
          };
        }
      } catch {
        return {
          ok: false,
          status: 403,
          error: 'Access denied to product pricing configuration.',
        };
      }

      const specialQuotes: SpecialQuotationPrice[] = [];
      const quoteId = sanitizeSingleLine(rawItem?.specialQuotationId || '', 128);
      if (requestedPricingType === 'special_quotation' && quoteId) {
        try {
          const quoteDoc = await getFirestoreRestDoc(actor.idToken, `specialQuotations/${quoteId}`);
          if (quoteDoc.exists && quoteDoc.data) {
            specialQuotes.push({
              ...(quoteDoc.data as unknown as SpecialQuotationPrice),
              id: (typeof quoteDoc.data.id === 'string' && quoteDoc.data.id) || quoteId,
            });
          }
        } catch {
          return {
            ok: false,
            status: 403,
            error: 'Access denied to special quotation record.',
          };
        }
      }

      const customNegotiatedUnitPriceLkr =
        requestedPricingType === 'special_quotation' && !quoteId
          ? typeof rawItem.customNegotiatedUnitPriceLkr === 'number'
            ? rawItem.customNegotiatedUnitPriceLkr
            : rawItem.customNegotiatedPrice
            ? rawItem.unitPriceLkr
            : undefined
          : undefined;

      const outcome = resolveAuthorizedProductUnitPrice({
        product,
        productPricing,
        specialQuotations: specialQuotes,
        requestedPricingType,
        quantity: qtyForPricing,
        variantId: matchedVariant?.id || variantIdInput,
        variantLabel: matchedVariant?.label || variantLabelInput,
        sku: matchedVariant?.sku || skuInput,
        specialQuotationId: quoteId,
        customNegotiatedUnitPriceLkr,
        customerId: customerId || undefined,
        customerEmail: payload.customerSnapshot?.email,
        customerPhone: payload.customerSnapshot?.phone,
        customerClassification: verifiedCustomerClassification,
        allowNonRetailPrices: actor.canUseNonRetailPricing,
      });

      if (!outcome.ok) {
        return { ok: false, status: 400, error: outcome.error };
      }

      resolvedUnitPrice = outcome.unitPriceLkr;
      resolvedPricingType = outcome.pricingType;
      resolvedTierLabel = outcome.tierLabel;
      resolvedEligibilityReason = outcome.eligibilityReason;
      resolvedCustomNegotiatedPrice = Boolean(outcome.customNegotiatedPrice);
      resolvedSpecialQuoteId = outcome.specialQuotationId;
    }

    const finalSku =
      (variationsOn && matchedVariant?.sku) ||
      (!variationsOn && matchedVariant?.sku) ||
      product.sku;
    const finalVariantLabel =
      variationsOn && matchedVariant
        ? getVariantDisplayLabel(matchedVariant)
        : matchedVariant?.label || variantLabelInput || undefined;
    const finalVariantAttributes = matchedVariant
      ? sanitizeVariantAttributes(matchedVariant.attributes)
      : undefined;

    normalizedInputItems.push({
      ...rawItem,
      itemType: 'erp_product',
      productId: product.id,
      sku: sanitizeSingleLine(finalSku || '', 64) || product.sku,
      title: product.name,
      variantId: matchedVariant?.id || undefined,
      variantLabel: finalVariantLabel,
      variantAttributes:
        finalVariantAttributes && finalVariantAttributes.length > 0
          ? finalVariantAttributes
          : undefined,
      unitPriceLkr: resolvedUnitPrice,
      pricingType: resolvedPricingType,
      pricingTierLabel: resolvedTierLabel,
      eligibilityReason: resolvedEligibilityReason,
      customNegotiatedPrice: resolvedCustomNegotiatedPrice ? true : undefined,
      specialQuotationId: resolvedSpecialQuoteId,
    });
  }

  const validation = validateAndComputeInvoice({
    ...payload,
    customerId: customerId || undefined,
    customerSnapshot: {
      ...payload.customerSnapshot,
      customerId: customerId || undefined,
      customerType: requestedRegisteredType ? 'registered' : 'manual',
    },
    currency: payload.currency || defaultCurrency,
    items: normalizedInputItems,
  });

  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: validation.errors[0] || 'Invoice validation failed.',
      errors: validation.errors,
    };
  }

  return {
    ok: true,
    data: validation.data,
    invoicePrefix,
  };
}
