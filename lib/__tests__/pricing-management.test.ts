import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateAndComputeInvoice } from '../invoice-validation';
import {
  computeProductFivePriceSummary,
  findMatchingBulkTier,
  formatPricingTypeLabel,
  getEffectiveProductPricingForVariant,
  isSpecialPriceCurrentlyValid,
  isSpecialQuotationCurrentlyValid,
  resolveAuthorizedProductUnitPrice,
  validateBulkTiers,
  validateQuotationReferenceConfig,
  validateSpecialPriceConfig,
  validateSpecialQuotationInput,
  validateVariantPricingOverrides,
  validateWholesaleConfig,
} from '../pricing-utils';
import { Product, ProductPricingConfig, SpecialQuotationPrice } from '../types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-anua-toner',
    slug: 'anua-heartleaf-77-soothing-toner',
    sku: 'ANUA-HT-250',
    name: 'Anua Heartleaf 77% Soothing Toner',
    brand: 'Anua',
    brandSlug: 'anua',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty',
    subcategory: 'Toners',
    shortDescription: 'Calming daily toner.',
    description: 'Calming daily toner for sensitive skin.',
    benefits: ['Soothing', 'Hydrating'],
    usageSteps: [{ step: 1, title: 'Apply', detail: 'Pat after cleansing.' }],
    keyIngredients: [{ name: 'Heartleaf Extract 77%', role: 'Calming' }],
    priceLkr: 5000,
    originalPriceLkr: 5800,
    originTag: 'Seoul, South Korea',
    stockQuantity: 40,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 25,
    isSampleData: false,
    lotCode: 'LOT-ANUA-01',
    packSummary: '250ml Bottle',
    variationsEnabled: false,
    variants: [],
    sampleReviews: [],
    ...overrides,
  };
}

function makeVariantProduct(overrides: Partial<Product> = {}): Product {
  return makeProduct({
    id: 'prod-torriden-serum',
    sku: 'TOR-HA-BASE',
    name: 'Torriden DIVE-IN Hyaluronic Acid Serum',
    priceLkr: 4000,
    variationsEnabled: true,
    variants: [
      {
        id: 'var-50ml',
        label: '50ml Bottle',
        sku: 'TOR-HA-50',
        priceLkr: 4000,
        stockQuantity: 20,
        active: true,
        attributes: [{ name: 'Size', value: '50ml' }],
      },
      {
        id: 'var-100ml',
        label: '100ml Jumbo',
        sku: 'TOR-HA-100',
        priceLkr: 7200,
        stockQuantity: 15,
        active: true,
        attributes: [{ name: 'Size', value: '100ml' }],
      },
    ],
    ...overrides,
  });
}

function makePricingConfig(overrides: Partial<ProductPricingConfig> = {}): ProductPricingConfig {
  return {
    id: 'prod-anua-toner',
    productId: 'prod-anua-toner',
    productSku: 'ANUA-HT-250',
    productName: 'Anua Heartleaf 77% Soothing Toner',
    wholesaleEnabled: true,
    wholesalePriceLkr: 3800,
    wholesaleMinQty: 5,
    bulkEnabled: true,
    bulkTiers: [
      { id: 't1', label: '3–9 units', minQty: 3, maxQty: 9, unitPriceLkr: 4500 },
      { id: 't2', label: '10+ units', minQty: 10, maxQty: null, unitPriceLkr: 4100 },
    ],
    specialPriceEnabled: true,
    specialPriceLkr: 4200,
    specialPriceStartDate: '2026-12-01',
    specialPriceEndDate: '2026-12-31',
    specialPriceLabel: 'Year-End Glow Offer',
    quotationEnabled: true,
    quotationPriceLkr: 3650,
    quotationNotes: 'Salon partner baseline quotation rate',
    ...overrides,
  };
}

describe('Separate Product Pricing Management – 5 Tiers & Auto Engine', () => {
  it('1. Keeps public storefront checkout strictly Retail-only and blocks ERP pricing tiers', () => {
    const product = makeProduct();
    const cfg = makePricingConfig();

    const retailAllowed = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'retail',
      quantity: 10,
      customerClassification: 'wholesale',
      allowNonRetailPrices: false,
    });
    assert.equal(retailAllowed.ok, true);
    if (retailAllowed.ok) {
      assert.equal(retailAllowed.pricingType, 'retail');
      assert.equal(retailAllowed.unitPriceLkr, 5000);
    }

    for (const blockedMode of ['auto', 'wholesale', 'bulk', 'special', 'special_quotation'] as const) {
      const res = resolveAuthorizedProductUnitPrice({
        product,
        productPricing: cfg,
        requestedPricingType: blockedMode,
        quantity: 10,
        customerClassification: 'wholesale',
        allowNonRetailPrices: false,
      });
      assert.equal(res.ok, false);
    }
  });

  it('2. Restricts automatic Wholesale pricing strictly to wholesale-classified customers', () => {
    const product = makeProduct();
    const cfg = makePricingConfig({
      specialPriceEnabled: false,
      bulkEnabled: false,
      wholesaleEnabled: true,
      wholesalePriceLkr: 3800,
      wholesaleMinQty: 5,
    });
    const refDate = new Date('2026-12-15T12:00:00Z');

    // Ordinary retail customer buying >= minQty in 'auto' mode gets Retail, NOT Wholesale
    const retailCustAuto = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 10,
      customerClassification: 'retail',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(retailCustAuto.ok, true);
    if (retailCustAuto.ok) {
      assert.equal(retailCustAuto.pricingType, 'retail');
      assert.equal(retailCustAuto.unitPriceLkr, 5000);
    }

    // Verified wholesale customer below minQty gets Retail
    const wholesaleCustTooFew = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 4,
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(wholesaleCustTooFew.ok, true);
    if (wholesaleCustTooFew.ok) {
      assert.equal(wholesaleCustTooFew.pricingType, 'retail');
      assert.equal(wholesaleCustTooFew.unitPriceLkr, 5000);
    }

    // Verified wholesale customer meeting minQty gets Wholesale automatically
    const wholesaleCustQualified = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 5,
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(wholesaleCustQualified.ok, true);
    if (wholesaleCustQualified.ok) {
      assert.equal(wholesaleCustQualified.pricingType, 'wholesale');
      assert.equal(wholesaleCustQualified.unitPriceLkr, 3800);
      assert.equal(wholesaleCustQualified.discountAppliedLkr, (5000 - 3800) * 5);
    }
  });

  it('3. Selects lowest eligible regular selling price in auto mode with zero stacking', () => {
    const product = makeProduct();
    const cfg = makePricingConfig({
      wholesalePriceLkr: 3800,
      wholesaleMinQty: 5,
      specialPriceLkr: 4200,
      bulkTiers: [
        { id: 't1', minQty: 3, maxQty: 9, unitPriceLkr: 4500 },
        { id: 't2', minQty: 10, maxQty: null, unitPriceLkr: 3600 },
      ],
    });
    const refDate = new Date('2026-12-15T12:00:00Z');

    // Retail customer at qty 4: eligible = Retail (5000), Special (4200), Bulk t1 (4500) -> Special (4200)
    const rQty4 = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 4,
      customerClassification: 'retail',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(rQty4.ok, true);
    if (rQty4.ok) {
      assert.equal(rQty4.pricingType, 'special');
      assert.equal(rQty4.unitPriceLkr, 4200);
      assert.match(rQty4.eligibilityReason || '', /non-stacking/i);
    }

    // Wholesale customer at qty 5: Retail (5000), Special (4200), Bulk t1 (4500), Wholesale (3800) -> Wholesale (3800)
    const wQty5 = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 5,
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(wQty5.ok, true);
    if (wQty5.ok) {
      assert.equal(wQty5.pricingType, 'wholesale');
      assert.equal(wQty5.unitPriceLkr, 3800);
    }

    // Wholesale customer at qty 10: Bulk t2 (3600) beats Wholesale (3800) -> Bulk (3600), not stacked
    const wQty10 = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 10,
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
      referenceDate: refDate,
    });
    assert.equal(wQty10.ok, true);
    if (wQty10.ok) {
      assert.equal(wQty10.pricingType, 'bulk');
      assert.equal(wQty10.unitPriceLkr, 3600);
      assert.equal(wQty10.lineTotalLkr, 36000);
    }
  });
});

describe('Date-Bounded Special Price & Bulk Tier Validation', () => {
  it('4. Enforces date boundaries and active flag on Special Price', () => {
    const invalidRange = validateSpecialPriceConfig({
      specialPriceEnabled: true,
      specialPriceLkr: 4000,
      specialPriceStartDate: '2026-12-20',
      specialPriceEndDate: '2026-12-10',
    });
    assert.equal(invalidRange.valid, false);

    const cfg = makePricingConfig({
      specialPriceEnabled: true,
      specialPriceLkr: 4100,
      specialPriceStartDate: '2026-12-10',
      specialPriceEndDate: '2026-12-20',
      bulkEnabled: false,
      wholesaleEnabled: false,
    });

    assert.equal(
      isSpecialPriceCurrentlyValid(cfg, new Date('2026-12-09T12:00:00Z')).status,
      'scheduled'
    );
    assert.equal(
      isSpecialPriceCurrentlyValid(cfg, new Date('2026-12-10T12:00:00Z')).status,
      'active'
    );
    assert.equal(
      isSpecialPriceCurrentlyValid(cfg, new Date('2026-12-20T12:00:00Z')).status,
      'active'
    );
    assert.equal(
      isSpecialPriceCurrentlyValid(cfg, new Date('2026-12-21T12:00:00Z')).status,
      'expired'
    );

    const product = makeProduct();
    // Auto falls back to retail once special expires
    const expiredAuto = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 2,
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-21T12:00:00Z'),
    });
    assert.equal(expiredAuto.ok, true);
    if (expiredAuto.ok) {
      assert.equal(expiredAuto.pricingType, 'retail');
      assert.equal(expiredAuto.unitPriceLkr, 5000);
    }

    // Explicit special selection returns helpful error when expired
    const expiredExplicit = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: cfg,
      requestedPricingType: 'special',
      quantity: 2,
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-21T12:00:00Z'),
    });
    assert.equal(expiredExplicit.ok, false);
  });

  it('5. Validates non-overlapping bulk tiers and recalculates dynamically with quantity', () => {
    const overlapping = validateBulkTiers(
      [
        { minQty: 2, maxQty: 5, unitPriceLkr: 4500 },
        { minQty: 5, maxQty: 10, unitPriceLkr: 4200 },
      ],
      true
    );
    assert.equal(overlapping.valid, false);

    const multiOpen = validateBulkTiers(
      [
        { minQty: 2, maxQty: null, unitPriceLkr: 4500 },
        { minQty: 10, maxQty: null, unitPriceLkr: 4000 },
      ],
      true
    );
    assert.equal(multiOpen.valid, false);

    const valid = validateBulkTiers(
      [
        { minQty: 10, maxQty: null, unitPriceLkr: 3900 },
        { minQty: 3, maxQty: 9, unitPriceLkr: 4400 },
      ],
      true
    );
    assert.equal(valid.valid, true);
    assert.equal(valid.normalizedTiers[0].minQty, 3);
    assert.equal(findMatchingBulkTier(valid.normalizedTiers, 2), null);
    assert.equal(findMatchingBulkTier(valid.normalizedTiers, 3)?.unitPriceLkr, 4400);
    assert.equal(findMatchingBulkTier(valid.normalizedTiers, 9)?.unitPriceLkr, 4400);
    assert.equal(findMatchingBulkTier(valid.normalizedTiers, 10)?.unitPriceLkr, 3900);

    const wholesaleValid = validateWholesaleConfig({
      wholesaleEnabled: true,
      wholesalePriceLkr: 3500,
      wholesaleMinQty: 5,
    });
    assert.equal(wholesaleValid.valid, true);

    const quoteRefValid = validateQuotationReferenceConfig({
      quotationEnabled: true,
      quotationPriceLkr: 3650,
      quotationNotes: 'Partner reference',
    });
    assert.equal(quoteRefValid.valid, true);
  });
});

describe('Variation Pricing Inheritance, Overrides & Special Quotations', () => {
  it('6. Inherits parent pricing when variation has no override and applies variantOverrides when configured', () => {
    const variantProduct = makeVariantProduct();
    const overrideCheck = validateVariantPricingOverrides({
      'var-100ml': {
        wholesaleEnabled: true,
        wholesalePriceLkr: 5600,
        wholesaleMinQty: 3,
        specialPriceEnabled: true,
        specialPriceLkr: 6100,
        specialPriceStartDate: '2026-12-01',
        specialPriceEndDate: '2026-12-31',
        specialPriceLabel: 'Jumbo Launch Promo',
        quotationEnabled: true,
        quotationPriceLkr: 5400,
      },
    });
    assert.equal(overrideCheck.valid, true);

    const cfg: ProductPricingConfig = {
      id: variantProduct.id,
      productId: variantProduct.id,
      productSku: variantProduct.sku,
      productName: variantProduct.name,
      wholesaleEnabled: true,
      wholesalePriceLkr: 3100,
      wholesaleMinQty: 4,
      bulkEnabled: false,
      bulkTiers: [],
      specialPriceEnabled: false,
      specialPriceLkr: 0,
      quotationEnabled: true,
      quotationPriceLkr: 2950,
      variantOverrides: overrideCheck.normalizedOverrides,
    };

    // Unconfigured 50ml variation inherits parent pricing (scope: 'parent')
    const eff50 = getEffectiveProductPricingForVariant(cfg, 'var-50ml');
    assert.equal(eff50.configScope, 'parent');
    const resolved50 = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      requestedPricingType: 'wholesale',
      quantity: 4,
      variantId: 'var-50ml',
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
    });
    assert.equal(resolved50.ok, true);
    if (resolved50.ok) {
      assert.equal(resolved50.unitPriceLkr, 3100);
      assert.equal(resolved50.listUnitPriceLkr, 4000);
      assert.equal(resolved50.configScope, 'parent');
    }

    // Configured 100ml variation uses variation override (scope: 'variant')
    const eff100 = getEffectiveProductPricingForVariant(cfg, 'var-100ml');
    assert.equal(eff100.configScope, 'variant');
    const resolved100 = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      requestedPricingType: 'auto',
      quantity: 3,
      variantId: 'var-100ml',
      customerClassification: 'wholesale',
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-15T12:00:00Z'),
    });
    assert.equal(resolved100.ok, true);
    if (resolved100.ok) {
      assert.equal(resolved100.pricingType, 'wholesale');
      assert.equal(resolved100.unitPriceLkr, 5600);
      assert.equal(resolved100.listUnitPriceLkr, 7200);
      assert.equal(resolved100.configScope, 'variant');
    }
  });

  it('7. Enforces customer & variation locks on Special Quotations and supports single-line custom negotiated prices', () => {
    const variantProduct = makeVariantProduct();
    const cfg = makePricingConfig({
      id: variantProduct.id,
      productId: variantProduct.id,
      quotationEnabled: true,
      quotationPriceLkr: 5400,
    });

    const quoteValidation = validateSpecialQuotationInput({
      productId: variantProduct.id,
      variantId: 'var-100ml',
      variantLabel: '100ml Jumbo',
      customerName: 'Luxe Spa Colombo',
      arrangementLabel: 'Luxe Spa Annual Retainer',
      customerId: 'cust-luxe-1',
      customerEmail: 'buyer@luxespa.lk',
      customerPhone: '0775551234',
      unitPriceLkr: 5200,
      minQty: 2,
      validFrom: '2026-12-01',
      validUntil: '2026-12-31',
      active: true,
    });
    assert.equal(quoteValidation.valid, true);

    const quote: SpecialQuotationPrice = {
      id: 'sq-luxe-100ml',
      productSku: variantProduct.sku,
      productName: variantProduct.name,
      ...quoteValidation.normalized,
    };
    assert.equal(isSpecialQuotationCurrentlyValid(quote, new Date('2026-12-15T00:00:00Z')).valid, true);

    // Wrong customer rejected
    const wrongCust = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      specialQuotations: [quote],
      requestedPricingType: 'special_quotation',
      specialQuotationId: quote.id,
      quantity: 2,
      variantId: 'var-100ml',
      customerId: 'cust-other',
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-15T00:00:00Z'),
    });
    assert.equal(wrongCust.ok, false);

    // Wrong variation rejected
    const wrongVar = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      specialQuotations: [quote],
      requestedPricingType: 'special_quotation',
      specialQuotationId: quote.id,
      quantity: 2,
      variantId: 'var-50ml',
      customerId: 'cust-luxe-1',
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-15T00:00:00Z'),
    });
    assert.equal(wrongVar.ok, false);

    // Matching customer + variation succeeds
    const matchedQuote = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      specialQuotations: [quote],
      requestedPricingType: 'special_quotation',
      specialQuotationId: quote.id,
      quantity: 3,
      variantId: 'var-100ml',
      customerId: 'cust-luxe-1',
      allowNonRetailPrices: true,
      referenceDate: new Date('2026-12-15T00:00:00Z'),
    });
    assert.equal(matchedQuote.ok, true);
    if (matchedQuote.ok) {
      assert.equal(matchedQuote.pricingType, 'special_quotation');
      assert.equal(matchedQuote.unitPriceLkr, 5200);
      assert.equal(matchedQuote.specialQuotationId, 'sq-luxe-100ml');
    }

    // Single-line custom negotiated price does not mutate catalog config
    const snapshotBefore = JSON.stringify(cfg);
    const customLine = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      requestedPricingType: 'special_quotation',
      customNegotiatedUnitPriceLkr: 5750,
      quantity: 2,
      variantId: 'var-100ml',
      allowNonRetailPrices: true,
    });
    assert.equal(customLine.ok, true);
    if (customLine.ok) {
      assert.equal(customLine.pricingType, 'special_quotation');
      assert.equal(customLine.unitPriceLkr, 5750);
      assert.equal(customLine.customNegotiatedPrice, true);
      assert.equal(customLine.configScope, 'custom');
    }
    assert.equal(JSON.stringify(cfg), snapshotBefore);

    // Reference quotation fallback when neither specialQuotationId nor custom price is provided
    const refQuote = resolveAuthorizedProductUnitPrice({
      product: variantProduct,
      productPricing: cfg,
      requestedPricingType: 'special_quotation',
      quantity: 1,
      variantId: 'var-100ml',
      allowNonRetailPrices: true,
    });
    assert.equal(refQuote.ok, true);
    if (refQuote.ok) {
      assert.equal(refQuote.unitPriceLkr, 5400);
      assert.equal(refQuote.customNegotiatedPrice, undefined);
    }
  });
});

describe('Invoice Integration, Five-Price Summary & Cost Isolation', () => {
  it('8. Preserves eligibilityReason & customNegotiatedPrice in invoice validation and omits raw auto mode', () => {
    const result = validateAndComputeInvoice({
      issueDate: '2026-12-16',
      dueDate: '2026-12-23',
      paymentTerms: 'Net 7 Days',
      customerSnapshot: {
        customerId: 'cust-b2b-1',
        customerType: 'registered',
        name: 'Serene Aesthetics Pvt Ltd',
        phone: '0771112233',
      },
      items: [
        {
          id: 'line-1',
          itemType: 'erp_product',
          productId: 'prod-anua-toner',
          sku: 'ANUA-HT-250',
          title: 'Anua Heartleaf 77% Soothing Toner',
          unitPriceLkr: 3800,
          quantity: 5,
          pricingType: 'wholesale',
          pricingTierLabel: 'Wholesale (Min 5)',
          eligibilityReason: 'Lowest eligible price (Wholesale customer tier) — non-stacking',
        },
        {
          id: 'line-2',
          itemType: 'erp_product',
          productId: 'prod-anua-toner',
          sku: 'ANUA-HT-250',
          title: 'Anua Heartleaf 77% Soothing Toner',
          unitPriceLkr: 3500,
          quantity: 2,
          pricingType: 'special_quotation',
          pricingTierLabel: 'Custom Special Quote',
          customNegotiatedUnitPriceLkr: 3500,
          customNegotiatedPrice: true,
          eligibilityReason: 'Single-line custom negotiated quotation rate',
        },
        {
          id: 'line-3',
          itemType: 'erp_product',
          productId: 'prod-anua-toner',
          sku: 'ANUA-HT-250',
          title: 'Anua Heartleaf 77% Soothing Toner',
          unitPriceLkr: 5000,
          quantity: 1,
          pricingType: 'auto',
        },
      ],
      invoiceDiscountType: 'fixed',
      invoiceDiscountValue: 0,
      taxRatePercent: 0,
      additionalChargeLkr: 0,
    });

    assert.equal(result.valid, true);
    if (result.valid) {
      assert.equal(result.data.subtotalLkr, 3800 * 5 + 3500 * 2 + 5000);
      assert.equal(result.data.items[0].pricingType, 'wholesale');
      assert.match(result.data.items[0].eligibilityReason || '', /non-stacking/i);
      assert.equal(result.data.items[1].customNegotiatedPrice, true);
      assert.equal(result.data.items[1].eligibilityReason, 'Single-line custom negotiated quotation rate');
      assert.equal(result.data.items[2].pricingType, undefined);
    }
  });

  it('9. Computes five-price summary accurately without referencing purchase costs', () => {
    const product = makeProduct();
    const cfg = makePricingConfig({
      variantOverrides: {
        'var-100ml': { wholesaleEnabled: true, wholesalePriceLkr: 5500, wholesaleMinQty: 3 },
      },
    });
    const quotes: SpecialQuotationPrice[] = [
      {
        id: 'q1',
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        customerName: 'Partner A',
        arrangementLabel: 'Partner A Rate',
        unitPriceLkr: 3700,
        minQty: 1,
        active: true,
      },
      {
        id: 'q2',
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        customerName: 'Expired Partner',
        arrangementLabel: 'Expired Partner Rate',
        unitPriceLkr: 3400,
        minQty: 1,
        validUntil: '2026-12-01',
        active: true,
      },
    ];

    const summary = computeProductFivePriceSummary(
      product,
      cfg,
      quotes,
      new Date('2026-12-15T12:00:00Z')
    );

    assert.equal(summary.retailPriceLkr, 5000);
    assert.equal(summary.wholesaleActive, true);
    assert.equal(summary.wholesalePriceLkr, 3800);
    assert.equal(summary.bulkActive, true);
    assert.equal(summary.bulkTiersCount, 2);
    assert.equal(summary.bulkLowestPriceLkr, 4100);
    assert.equal(summary.specialActive, true);
    assert.equal(summary.specialStatus, 'active');
    assert.equal(summary.specialPriceLkr, 4200);
    assert.equal(summary.quotationRefActive, true);
    assert.equal(summary.quotationPriceLkr, 3650);
    assert.equal(summary.customerQuotesCount, 1);
    assert.equal(summary.variantOverrideCount, 1);

    // Ensure no cost property leaks into summary or resolved outcome
    assert.equal('unitCostLkr' in summary, false);
    assert.equal('costPriceLkr' in summary, false);
    assert.equal(formatPricingTypeLabel('auto'), 'Auto Best Rate');
    assert.equal(formatPricingTypeLabel('special'), 'Special Price');
  });
});
