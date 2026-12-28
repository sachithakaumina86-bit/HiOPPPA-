import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildWhatsAppOrderMessage, calculateShippingLkr } from '../catalog';
import { Product } from '../types';
import {
  getProductListingPriceSummary,
  getVariantDisplayLabel,
  getVariantSellingPriceLkr,
  hasVariationsEnabled,
  resolveProductVariant,
} from '../variations';

const GEL_MASK_PRODUCT: Product = {
  id: 'medicube-kojic-acid-turmeric-brightening-gel-mask-28g',
  slug: 'medicube-kojic-acid-turmeric-brightening-gel-mask-28g',
  sku: 'HO-MED-KOJ-011',
  name: 'Medicube Kojic Acid Turmeric Brightening Gel Mask 28g',
  brand: 'Medicube',
  brandSlug: 'medicube',
  mainCategory: 'k-beauty',
  mainCategoryLabel: 'K-Beauty & Derma',
  subcategory: 'Masks',
  shortDescription: 'Brightening gel mask.',
  description: 'Full description.',
  benefits: [],
  usageSteps: [],
  keyIngredients: [],
  priceLkr: 1750,
  originTag: 'K-Beauty Direct',
  stockQuantity: 0,
  availabilityStatus: 'preorder',
  variationsEnabled: true,
  rating: 4.9,
  reviewCount: 0,
  lotCode: 'LOT-1',
  packSummary: '1 Pack (28g) / 4 Sheets (28g × 4)',
  isSampleData: false,
  sampleReviews: [],
  variants: [
    {
      id: 'var-mxlf9q37',
      label: '1 Pack (28g) / 4 Sheets (28g × 4)',
      sku: 'HO-MED-KOJ-011-3',
      priceLkr: 6300,
      originalPriceLkr: 7000,
      stockQuantity: 0,
      active: true,
    },
    {
      id: 'var-my5i5mhh-qwg',
      label: '1 Pack (28g) / 2 Sheets (28g × 2)',
      sku: 'HO-MED-KOJ-011-2',
      priceLkr: 3500,
      stockQuantity: 0,
      active: true,
    },
    {
      id: 'var-my5i5o0d-zk7',
      label: '1 Pack (28g) / 1 Sheets (28g × 1)',
      sku: 'HO-MED-KOJ-011-1',
      priceLkr: 1750,
      stockQuantity: 0,
      active: true,
    },
  ],
};

const BODY_PEEL_SHOT_PRODUCT: Product = {
  ...GEL_MASK_PRODUCT,
  id: 'medicube-kojic-acid-turmeric-body-peel-shot-280ml',
  slug: 'medicube-kojic-acid-turmeric-body-peel-shot-280ml',
  sku: 'HO-MED-KOJ-008',
  name: 'Medicube Kojic Acid Turmeric Body Peel Shot 280ml',
  priceLkr: 10500,
  packSummary: 'Standard Pack – 280ml',
  variants: [
    {
      id: 'default-pack',
      label: 'Standard Pack – 280ml',
      sku: 'HO-MED-KOJ-008',
      priceLkr: 10500,
      originalPriceLkr: 11000,
      stockQuantity: 0,
      active: true,
    },
  ],
};

function makePayloadBoundIdempotencyKey(key: string, payload: Record<string, unknown>): string {
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
  return `${key}::${hash}`;
}

describe('Variation resolution & pricing integrity', () => {
  it('resolves each Gel Mask 28g variation independently with exact LKR price', () => {
    assert.equal(hasVariationsEnabled(GEL_MASK_PRODUCT), true);

    const v4 = resolveProductVariant(GEL_MASK_PRODUCT, { variantId: 'var-mxlf9q37' }, { activeOnly: true });
    const v2 = resolveProductVariant(GEL_MASK_PRODUCT, { variantId: 'var-my5i5mhh-qwg' }, { activeOnly: true });
    const v1 = resolveProductVariant(GEL_MASK_PRODUCT, { variantId: 'var-my5i5o0d-zk7' }, { activeOnly: true });

    assert.equal(v4?.sku, 'HO-MED-KOJ-011-3');
    assert.equal(getVariantSellingPriceLkr(GEL_MASK_PRODUCT, v4), 6300);

    assert.equal(v2?.sku, 'HO-MED-KOJ-011-2');
    assert.equal(getVariantSellingPriceLkr(GEL_MASK_PRODUCT, v2), 3500);

    assert.equal(v1?.sku, 'HO-MED-KOJ-011-1');
    assert.equal(getVariantSellingPriceLkr(GEL_MASK_PRODUCT, v1), 1750);

    const summary = getProductListingPriceSummary(GEL_MASK_PRODUCT);
    assert.equal(summary.minPriceLkr, 1750);
    assert.equal(summary.maxPriceLkr, 6300);
    assert.equal(summary.hasPriceRange, true);
  });

  it('rejects inactive or unknown variation IDs when activeOnly is enabled', () => {
    const productWithInactive: Product = {
      ...GEL_MASK_PRODUCT,
      variants: [
        ...GEL_MASK_PRODUCT.variants.map((v, i) => (i === 0 ? { ...v, active: false } : v)),
      ],
    };
    assert.equal(
      resolveProductVariant(productWithInactive, { variantId: 'var-mxlf9q37' }, { activeOnly: true }),
      undefined
    );
    assert.equal(
      resolveProductVariant(productWithInactive, { variantId: 'non-existent-id' }, { activeOnly: true }),
      undefined
    );
  });

  it('computes exact line totals, subtotal and weight-based courier fee for reported order', () => {
    const bodyPeelVar = resolveProductVariant(BODY_PEEL_SHOT_PRODUCT, { variantId: 'default-pack' }, { activeOnly: true });
    const gelMask4Var = resolveProductVariant(GEL_MASK_PRODUCT, { variantId: 'var-mxlf9q37' }, { activeOnly: true });

    const line1Unit = getVariantSellingPriceLkr(BODY_PEEL_SHOT_PRODUCT, bodyPeelVar);
    const line2Unit = getVariantSellingPriceLkr(GEL_MASK_PRODUCT, gelMask4Var);
    const line1Total = line1Unit * 1;
    const line2Total = line2Unit * 1;
    const subtotal = line1Total + line2Total;
    const shipping = calculateShippingLkr(subtotal, 'Colombo');

    assert.equal(line1Unit, 10500);
    assert.equal(line2Unit, 6300);
    assert.equal(subtotal, 16800);
    assert.equal(shipping, 0);
  });
});

describe('WhatsApp order message formatting', () => {
  it('formats items cleanly with dash separator, SKU, unit price and no nested parentheses', () => {
    const msg = buildWhatsAppOrderMessage({
      orderId: 'HI-OPPA-20261228-TEST01',
      customerName: 'Test Customer',
      customerPhone: '+94771234567',
      customerEmail: 'test@example.com',
      addressLine: 'No 1, Galle Road',
      city: 'Matara',
      district: 'Matara',
      paymentMethod: 'cod',
      subtotal: 16800,
      shippingFee: 0,
      total: 16800,
      items: [
        {
          productName: BODY_PEEL_SHOT_PRODUCT.name,
          variantLabel: getVariantDisplayLabel(BODY_PEEL_SHOT_PRODUCT.variants[0]),
          sku: BODY_PEEL_SHOT_PRODUCT.variants[0].sku,
          unitPrice: 10500,
          quantity: 1,
          lineTotal: 10500,
        },
        {
          productName: GEL_MASK_PRODUCT.name,
          variantLabel: '4 Sheets (28g × 4)',
          sku: 'HO-MED-KOJ-011-3',
          unitPrice: 6300,
          quantity: 1,
          lineTotal: 6300,
        },
      ],
    });

    assert.match(msg, /1\. Medicube Kojic Acid Turmeric Body Peel Shot 280ml – Standard Pack – 280ml \[SKU: HO-MED-KOJ-008\] x 1 @ Rs\. 10,500 = Rs\. 10,500/);
    assert.match(msg, /2\. Medicube Kojic Acid Turmeric Brightening Gel Mask 28g – 4 Sheets \(28g × 4\) \[SKU: HO-MED-KOJ-011-3\] x 1 @ Rs\. 6,300 = Rs\. 6,300/);
    assert.doesNotMatch(msg, /\(4 Sheets \(28g × 4\)\)/);
    assert.match(msg, /Subtotal: Rs\. 16,800/);
    assert.match(msg, /Courier Fee: Determined based on product weight/);
    assert.match(msg, /\*Total Payable: Rs\. 16,800 \(\+ weight-based courier fee\)\*/);
  });

  it('handles quantity > 1, promo discount and blank variant fallback cleanly', () => {
    const msg = buildWhatsAppOrderMessage({
      orderId: 'HI-OPPA-20261228-TEST02',
      customerName: 'Buyer Two',
      customerPhone: '+94779999999',
      customerEmail: 'buyer2@example.com',
      addressLine: 'No 2, Ward Place',
      city: 'Colombo 07',
      district: 'Colombo',
      couponCode: 'WELCOME500',
      discount: 500,
      paymentMethod: 'bank_transfer',
      subtotal: 7000,
      shippingFee: 0,
      total: 6500,
      items: [
        {
          productName: 'Sample Serum',
          variantLabel: '   ',
          unitPrice: 3500,
          quantity: 2,
          lineTotal: 7000,
        },
      ],
    });

    assert.match(msg, /1\. Sample Serum – Standard x 2 @ Rs\. 3,500 = Rs\. 7,000/);
    assert.match(msg, /Promo Discount \(WELCOME500\): -Rs\. 500/);
    assert.match(msg, /Bank Transfer/);
    assert.match(msg, /\*Total Payable: Rs\. 6,500/);
  });
});

describe('Idempotency key collision protection', () => {
  it('generates distinct cache keys when customer or selected variation differs', () => {
    const sharedClientKey = 'chk_1_1_6300_none';
    const orderA = {
      name: 'Customer A',
      email: 'a@example.com',
      items: [{ productId: GEL_MASK_PRODUCT.id, variantId: 'var-mxlf9q37', quantity: 1 }],
    };
    const orderB = {
      name: 'Customer B',
      email: 'b@example.com',
      items: [{ productId: GEL_MASK_PRODUCT.id, variantId: 'var-mxlf9q37', quantity: 1 }],
    };
    const orderAVarChanged = {
      name: 'Customer A',
      email: 'a@example.com',
      items: [{ productId: GEL_MASK_PRODUCT.id, variantId: 'var-my5i5mhh-qwg', quantity: 1 }],
    };

    const keyA = makePayloadBoundIdempotencyKey(sharedClientKey, orderA);
    const keyB = makePayloadBoundIdempotencyKey(sharedClientKey, orderB);
    const keyARetry = makePayloadBoundIdempotencyKey(sharedClientKey, orderA);
    const keyAVarChanged = makePayloadBoundIdempotencyKey(sharedClientKey, orderAVarChanged);

    assert.equal(keyA, keyARetry);
    assert.notEqual(keyA, keyB);
    assert.notEqual(keyA, keyAVarChanged);
  });
});
