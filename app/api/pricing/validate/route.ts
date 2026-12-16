import { NextRequest, NextResponse } from 'next/server';
import { getProductById } from '@/lib/catalog';
import { resolveAuthorizedProductUnitPrice } from '@/lib/pricing-utils';
import { sanitizePhone, sanitizeSingleLine } from '@/lib/security';
import {
  BulkPriceTier,
  CustomerClassification,
  PricingRequestMode,
  Product,
  ProductPricingConfig,
  SpecialQuotationPrice,
} from '@/lib/types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from '@/lib/verify-owner-token';
import firebaseConfig from '../../../../firebase-applet-config.json';

interface PricingLineRequest {
  productId: string;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
  sku?: string;
  pricingType?: PricingRequestMode;
  specialQuotationId?: string;
  customNegotiatedUnitPriceLkr?: number;
}

interface PricingValidateRequest {
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerClassification?: CustomerClassification;
  items: PricingLineRequest[];
}

type FirestoreVal = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  arrayValue?: { values?: FirestoreVal[] };
  mapValue?: { fields?: Record<string, FirestoreVal> };
};

function decodeFirestoreVal(val?: FirestoreVal): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeFirestoreVal(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decodeFirestoreVal(v);
    }
    return out;
  }
  return undefined;
}

function decodeFields(fields?: Record<string, FirestoreVal>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = decodeFirestoreVal(v);
  }
  return out;
}

async function fetchAuthorizedDoc(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<
  { status: 'ok'; data: Record<string, unknown> } | { status: 'not_found' } | { status: 'denied' }
> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) {
    return { status: 'not_found' };
  }
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (res.status === 404) return { status: 'not_found' };
    if (res.status === 401 || res.status === 403) return { status: 'denied' };
    if (!res.ok) return { status: 'denied' };
    const json = (await res.json()) as { fields?: Record<string, FirestoreVal> };
    if (!json.fields) return { status: 'not_found' };
    return { status: 'ok', data: decodeFields(json.fields) };
  } catch {
    return { status: 'denied' };
  }
}

export async function POST(req: NextRequest) {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return NextResponse.json(
      { error: 'Authentication required to validate authorized order pricing.' },
      { status: 401 }
    );
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status === 'invalid') {
    return NextResponse.json(
      { error: 'Invalid or expired authentication session.' },
      { status: 401 }
    );
  }
  if (verification.status === 'error') {
    return NextResponse.json(
      { error: 'Authentication service temporarily unavailable.' },
      { status: 503 }
    );
  }

  const claims = verification.user;
  const owner = isVerifiedOwner(claims);
  let canUseNonRetailPricing = owner;
  let canCreateOrders = owner;

  if (!owner) {
    const dirAccess = await resolveDirectorProfile(idToken, claims.uid, claims.email);
    if (!dirAccess.authorized || !dirAccess.permissions) {
      return NextResponse.json(
        { error: 'Your management account is not authorized to validate pricing.' },
        { status: 403 }
      );
    }
    canUseNonRetailPricing = Boolean(dirAccess.permissions.pricing?.view);
    canCreateOrders = Boolean(
      (dirAccess.permissions.orders?.view &&
        (dirAccess.permissions.orders?.create || dirAccess.permissions.orders?.edit)) ||
        (dirAccess.permissions.walkInSales?.view &&
          (dirAccess.permissions.walkInSales?.create || dirAccess.permissions.walkInSales?.edit)) ||
        (dirAccess.permissions.invoices?.view &&
          (dirAccess.permissions.invoices?.create || dirAccess.permissions.invoices?.edit))
    );
    if (!canCreateOrders && !canUseNonRetailPricing) {
      return NextResponse.json(
        { error: 'You do not have permission to validate pricing or create orders.' },
        { status: 403 }
      );
    }
  }

  try {
    const body = (await req.json()) as PricingValidateRequest;
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return NextResponse.json(
        { error: 'Between 1 and 50 order line items are required for validation.' },
        { status: 400 }
      );
    }

    const customerId = sanitizeSingleLine(body.customerId || '', 128);
    const customerEmail = sanitizeSingleLine(body.customerEmail || '', 160).toLowerCase();
    const customerPhone = sanitizePhone(body.customerPhone || '');

    // Verify customer classification from CRM document when customerId is provided
    let verifiedClassification: CustomerClassification =
      body.customerClassification === 'wholesale' ? 'wholesale' : 'retail';
    if (customerId) {
      const custRes = await fetchAuthorizedDoc('customers', customerId, idToken);
      if (custRes.status === 'ok') {
        verifiedClassification =
          custRes.data.customerClassification === 'wholesale' ? 'wholesale' : 'retail';
      } else {
        verifiedClassification = 'retail';
      }
    } else {
      // Unregistered / walk-in guest cannot self-claim wholesale classification in auto mode
      verifiedClassification = 'retail';
    }

    const validatedLines = [];
    let subtotalLkr = 0;
    let totalDiscountLkr = 0;

    for (let i = 0; i < body.items.length; i++) {
      const line = body.items[i];
      const productId = sanitizeSingleLine(line?.productId || '', 128);
      const qty = Math.round(Number(line?.quantity || 0));
      const variantId = sanitizeSingleLine(line?.variantId || '', 80);
      const variantLabel = sanitizeSingleLine(line?.variantLabel || '', 120);
      const sku = sanitizeSingleLine(line?.sku || '', 64);
      const requestedPricingType: PricingRequestMode =
        line?.pricingType === 'auto' ||
        line?.pricingType === 'wholesale' ||
        line?.pricingType === 'bulk' ||
        line?.pricingType === 'special' ||
        line?.pricingType === 'special_quotation'
          ? line.pricingType
          : 'retail';
      const specialQuotationId = sanitizeSingleLine(line?.specialQuotationId || '', 128);
      const customNegotiatedUnitPriceLkr =
        typeof line?.customNegotiatedUnitPriceLkr === 'number' &&
        Number.isFinite(line.customNegotiatedUnitPriceLkr)
          ? Math.round(line.customNegotiatedUnitPriceLkr)
          : undefined;

      if (requestedPricingType !== 'retail' && !canUseNonRetailPricing) {
        return NextResponse.json(
          {
            error: `Permission denied: "${requestedPricingType}" pricing requires Owner authorization or Pricing View access.`,
          },
          { status: 403 }
        );
      }

      const prodRes = await fetchAuthorizedDoc('products', productId, idToken);
      let product: Product | undefined;
      if (prodRes.status === 'ok') {
        product = prodRes.data as unknown as Product;
      } else if (prodRes.status === 'not_found') {
        product = getProductById(productId);
      }

      if (!product) {
        return NextResponse.json(
          { error: `Product "${productId}" could not be verified in the catalog.` },
          { status: 400 }
        );
      }

      let productPricing: ProductPricingConfig | null = null;
      if (requestedPricingType !== 'retail') {
        const pricingRes = await fetchAuthorizedDoc('productPricing', product.id, idToken);
        if (pricingRes.status === 'denied') {
          return NextResponse.json(
            { error: 'Access denied to product private pricing configuration.' },
            { status: 403 }
          );
        }
        if (pricingRes.status === 'ok') {
          const rawData = pricingRes.data;
          productPricing = {
            ...(rawData as unknown as ProductPricingConfig),
            bulkTiers: Array.isArray(rawData.bulkTiers)
              ? (rawData.bulkTiers as BulkPriceTier[])
              : [],
          };
        }
      }

      const specialQuotes: SpecialQuotationPrice[] = [];
      if (requestedPricingType === 'special_quotation' && specialQuotationId) {
        const quoteRes = await fetchAuthorizedDoc('specialQuotations', specialQuotationId, idToken);
        if (quoteRes.status === 'denied') {
          return NextResponse.json(
            { error: 'Access denied to special quotation record.' },
            { status: 403 }
          );
        }
        if (quoteRes.status === 'ok') {
          specialQuotes.push(quoteRes.data as unknown as SpecialQuotationPrice);
        }
      }

      const outcome = resolveAuthorizedProductUnitPrice({
        product,
        productPricing,
        specialQuotations: specialQuotes,
        requestedPricingType,
        quantity: qty,
        variantId,
        variantLabel,
        sku,
        specialQuotationId,
        customNegotiatedUnitPriceLkr,
        customerId,
        customerEmail,
        customerPhone,
        customerClassification: verifiedClassification,
        allowNonRetailPrices: canUseNonRetailPricing,
      });

      if (!outcome.ok) {
        return NextResponse.json({ error: outcome.error }, { status: 400 });
      }

      subtotalLkr += outcome.lineTotalLkr;
      totalDiscountLkr += outcome.discountAppliedLkr;
      validatedLines.push({
        productId: product.id,
        productName: product.name,
        variantId: outcome.variantId,
        variantLabel: outcome.variantLabel,
        sku: outcome.sku || product.sku,
        quantity: qty,
        pricingType: outcome.pricingType,
        pricingTierLabel: outcome.tierLabel,
        specialQuotationId: outcome.specialQuotationId,
        eligibilityRef: outcome.eligibilityRef,
        eligibilityReason: outcome.eligibilityReason,
        configScope: outcome.configScope,
        customNegotiatedPrice: outcome.customNegotiatedPrice,
        listUnitPriceLkr: outcome.listUnitPriceLkr,
        unitPrice: outcome.unitPriceLkr,
        lineTotal: outcome.lineTotalLkr,
        discountAppliedLkr: outcome.discountAppliedLkr,
      });
    }

    return NextResponse.json({
      validated: true,
      customerClassification: verifiedClassification,
      subtotalLkr,
      totalDiscountLkr,
      items: validatedLines,
    });
  } catch (err) {
    console.error('Authorized pricing validation error:', err);
    return NextResponse.json(
      { error: 'Unable to validate order pricing configuration.' },
      { status: 500 }
    );
  }
}
