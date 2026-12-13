import { NextRequest } from 'next/server';
import { getProductById } from './catalog';
import {
  getFirestoreRestDoc,
  FirestoreRestError,
} from './firestore-rest';
import {
  ComputedInvoiceData,
  InvoiceValidationInput,
  normalizeInvoicePrefix,
  validateAndComputeInvoice,
} from './invoice-validation';
import { DEFAULT_BUSINESS_SETTINGS } from './management-service';
import { resolveAuthorizedProductUnitPrice } from './pricing-utils';
import { sanitizeSingleLine } from './security';
import {
  BulkPriceTier,
  PricingType,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
  WorkspaceRole,
} from './types';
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

export async function verifyInvoiceReferencesAndNormalize(params: {
  payload: InvoiceValidationInput;
  actor: VerifiedInvoiceActor;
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
  const { payload, actor } = params;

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

  const customerId = sanitizeSingleLine(
    payload.customerId || payload.customerSnapshot?.customerId || '',
    128
  );
  if (payload.customerSnapshot?.customerType === 'registered' && customerId) {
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
      if (!orderDoc.exists) {
        return {
          ok: false,
          status: 404,
          error: `Linked order "${linkedOrderId}" does not exist.`,
        };
      }
    } catch {
      return { ok: false, status: 403, error: 'Unable to verify linked order record.' };
    }
  }

  const linkedWalkInSaleId = sanitizeSingleLine(payload.linkedWalkInSaleId || '', 128);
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
      if (!saleDoc.exists) {
        return {
          ok: false,
          status: 404,
          error: `Linked Walk-In Sale "${linkedWalkInSaleId}" does not exist.`,
        };
      }
    } catch {
      return { ok: false, status: 403, error: 'Unable to verify linked Walk-In Sale record.' };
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
        product = prodDoc.data as unknown as Product;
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

    if (!product) {
      return {
        ok: false,
        status: 404,
        error: `ERP product "${productId}" was not found.`,
      };
    }

    const requestedPricingType: PricingType =
      rawItem?.pricingType === 'wholesale' ||
      rawItem?.pricingType === 'bulk' ||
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
    let resolvedUnitPrice = Number(product.priceLkr || 0);
    let resolvedPricingType: PricingType = 'retail';
    let resolvedTierLabel = 'Retail Standard';
    let resolvedSpecialQuoteId: string | undefined;

    const variantLabel = sanitizeSingleLine(rawItem?.variantLabel || '', 100);
    if (requestedPricingType === 'retail' && variantLabel && Array.isArray(product.variants)) {
      const matchedVariant = product.variants.find(
        (v) => v.label.trim().toLowerCase() === variantLabel.toLowerCase()
      );
      if (matchedVariant && Number.isFinite(matchedVariant.priceLkr) && matchedVariant.priceLkr > 0) {
        resolvedUnitPrice = matchedVariant.priceLkr;
        resolvedTierLabel = `Retail (${matchedVariant.label})`;
      }
    }

    if (requestedPricingType !== 'retail') {
      let productPricing: ProductPricingConfig | null = null;
      if (requestedPricingType === 'wholesale' || requestedPricingType === 'bulk') {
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
            error: 'Access denied to wholesale/bulk pricing configuration.',
          };
        }
      }

      const specialQuotes: SpecialQuotationPrice[] = [];
      const quoteId = sanitizeSingleLine(rawItem?.specialQuotationId || '', 128);
      if (requestedPricingType === 'special_quotation') {
        if (!quoteId) {
          return {
            ok: false,
            status: 400,
            error: `Select an authorized special quotation for "${product.name}".`,
          };
        }
        try {
          const quoteDoc = await getFirestoreRestDoc(actor.idToken, `specialQuotations/${quoteId}`);
          if (quoteDoc.exists && quoteDoc.data) {
            specialQuotes.push(quoteDoc.data as unknown as SpecialQuotationPrice);
          }
        } catch {
          return {
            ok: false,
            status: 403,
            error: 'Access denied to special quotation record.',
          };
        }
      }

      const outcome = resolveAuthorizedProductUnitPrice({
        product,
        productPricing,
        specialQuotations: specialQuotes,
        requestedPricingType,
        quantity: qtyForPricing,
        specialQuotationId: quoteId,
        customerId,
        customerEmail: payload.customerSnapshot?.email,
        customerPhone: payload.customerSnapshot?.phone,
        allowNonRetailPrices: actor.canUseNonRetailPricing,
      });

      if (!outcome.ok) {
        return { ok: false, status: 400, error: outcome.error };
      }

      resolvedUnitPrice = outcome.unitPriceLkr;
      resolvedPricingType = outcome.pricingType;
      resolvedTierLabel = outcome.tierLabel;
      resolvedSpecialQuoteId = outcome.specialQuotationId;
    }

    normalizedInputItems.push({
      ...rawItem,
      itemType: 'erp_product',
      productId: product.id,
      sku: product.sku,
      title: product.name,
      unitPriceLkr: resolvedUnitPrice,
      pricingType: resolvedPricingType,
      pricingTierLabel: resolvedTierLabel,
      specialQuotationId: resolvedSpecialQuoteId,
    });
  }

  const validation = validateAndComputeInvoice({
    ...payload,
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
