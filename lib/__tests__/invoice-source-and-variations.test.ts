import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildInvoiceReports,
  formatInvoiceReportTableSpec,
  getInvoiceCustomerSourceKey,
  getInvoiceCustomerSourceLabel,
  getInvoiceTypeKey,
} from '../invoice-reports';
import {
  INVOICE_CUSTOMER_SOURCES,
  normalizeInvoiceCustomerSource,
  validateAndComputeInvoice,
} from '../invoice-validation';
import { resolveAuthorizedProductUnitPrice } from '../pricing-utils';
import { InvoiceRecord, Product } from '../types';
import {
  applyVariantStockDeltas,
  computeAggregateStockFromVariants,
  getEffectiveVariantsForStorefront,
  getProductListingPriceSummary,
  getVariantOriginalPriceLkr,
  getVariantSellingPriceLkr,
  resolveProductVariant,
  validateProductVariations,
} from '../variations';

function makeBaseInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv-default',
    invoiceNumber: 'HI-INV-000001',
    isDraftNumber: false,
    sequenceNumber: 1,
    status: 'issued',
    issueDate: '2026-12-10',
    dueDate: '2026-12-17',
    paymentTerms: 'Net 7 Days',
    currency: 'LKR',
    customerSnapshot: {
      customerType: 'manual',
      name: 'Nethmi Perera',
      phone: '0771234567',
    },
    items: [
      {
        id: 'item-1',
        itemType: 'manual_item',
        title: 'Korean Glass Skin Set',
        unitPriceLkr: 5000,
        quantity: 2,
        lineDiscountLkr: 0,
        lineTotalLkr: 10000,
      },
    ],
    itemCount: 1,
    subtotalLkr: 10000,
    lineDiscountTotalLkr: 0,
    invoiceDiscountType: 'fixed',
    invoiceDiscountValue: 0,
    invoiceDiscountAmountLkr: 0,
    taxRatePercent: 0,
    taxAmountLkr: 0,
    additionalChargeLkr: 0,
    grandTotalLkr: 10000,
    amountPaidLkr: 4000,
    outstandingBalanceLkr: 6000,
    createdByUid: 'owner-1',
    createdByEmail: 'owner@hioppa.lk',
    createdByRole: 'owner',
    ...overrides,
  };
}

function makeMultiVariantProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-snail-mucin',
    slug: 'cosrx-snail-mucin-essence',
    sku: 'CRX-SM-BASE',
    name: 'COSRX Advanced Snail 96 Mucin Power Essence',
    brand: 'COSRX',
    brandSlug: 'cosrx',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty',
    subcategory: 'Essences & Serums',
    shortDescription: 'Hydrating snail mucin essence.',
    description: 'Full hydrating snail mucin essence.',
    benefits: ['Hydration', 'Barrier repair'],
    usageSteps: [{ step: 1, title: 'Apply', detail: 'Pat onto skin.' }],
    keyIngredients: [{ name: 'Snail Secretion Filtrate', role: 'Hydrating barrier repair' }],
    priceLkr: 4200,
    originalPriceLkr: 5200,
    originTag: 'Seoul, South Korea',
    stockQuantity: 15,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 40,
    isSampleData: false,
    lotCode: 'LOT-KR-26',
    packSummary: '100ml Bottle',
    variationsEnabled: true,
    variants: [
      {
        id: 'var-50ml',
        label: '50ml Travel',
        sku: 'CRX-SM-50',
        priceLkr: 4200,
        originalPriceLkr: 4800,
        stockQuantity: 10,
        active: true,
        attributes: [{ name: 'Volume', value: '50ml' }],
      },
      {
        id: 'var-100ml',
        label: '100ml Full Size',
        sku: 'CRX-SM-100',
        priceLkr: 6500,
        originalPriceLkr: 7200,
        stockQuantity: 5,
        active: true,
        attributes: [{ name: 'Volume', value: '100ml' }],
      },
      {
        id: 'var-200ml-inactive',
        label: '200ml Salon Refill',
        sku: 'CRX-SM-200',
        priceLkr: 11000,
        stockQuantity: 99,
        active: false,
        attributes: [{ name: 'Volume', value: '200ml' }],
      },
    ],
    sampleReviews: [],
    ...overrides,
  };
}

describe('Part 1: Invoice Customer Acquisition Source', () => {
  it('1. Normalizes valid customerSource options and allows omitted/empty legacy values', () => {
    assert.deepEqual([...INVOICE_CUSTOMER_SOURCES], [
      'Facebook',
      'Instagram',
      'YouTube',
      'WhatsApp',
      'OMS',
    ]);
    assert.equal(normalizeInvoiceCustomerSource('facebook'), 'Facebook');
    assert.equal(normalizeInvoiceCustomerSource('  INSTAGRAM '), 'Instagram');
    assert.equal(normalizeInvoiceCustomerSource('YouTube'), 'YouTube');
    assert.equal(normalizeInvoiceCustomerSource('whatsapp'), 'WhatsApp');
    assert.equal(normalizeInvoiceCustomerSource('oms'), 'OMS');
    assert.equal(normalizeInvoiceCustomerSource(''), undefined);
    assert.equal(normalizeInvoiceCustomerSource(undefined), undefined);
    assert.equal(normalizeInvoiceCustomerSource('TikTok'), undefined);
  });

  it('2. Validates customerSource on invoice computation while keeping it optional and separate from record link', () => {
    const baseInput = {
      issueDate: '2026-12-10',
      dueDate: '2026-12-17',
      paymentTerms: 'Net 7 Days',
      currency: 'LKR',
      customerSnapshot: {
        name: 'Kavindi Silva',
        phone: '0779876543',
      },
      items: [
        {
          id: 'i1',
          itemType: 'erp_product' as const,
          productId: 'prod-snail-mucin',
          sku: 'CRX-SM-100',
          title: 'COSRX Snail Mucin',
          variantId: 'var-100ml',
          variantLabel: '100ml Full Size',
          variantAttributes: [{ name: 'Volume', value: '100ml' }],
          unitPriceLkr: 6500,
          quantity: 1,
        },
      ],
      invoiceDiscountType: 'fixed' as const,
      invoiceDiscountValue: 0,
      taxRatePercent: 0,
      additionalChargeLkr: 0,
    };

    const withoutSource = validateAndComputeInvoice(baseInput);
    assert.equal(withoutSource.valid, true);
    if (withoutSource.valid) {
      assert.equal(withoutSource.data.customerSource, undefined);
      assert.equal(withoutSource.data.items[0].variantId, 'var-100ml');
      assert.deepEqual(withoutSource.data.items[0].variantAttributes, [
        { name: 'Volume', value: '100ml' },
      ]);
    }

    const withValidSource = validateAndComputeInvoice({
      ...baseInput,
      linkedOrderId: 'ord-1001',
      customerSource: 'Instagram',
    });
    assert.equal(withValidSource.valid, true);
    if (withValidSource.valid) {
      assert.equal(withValidSource.data.customerSource, 'Instagram');
      assert.equal(withValidSource.data.linkedOrderId, 'ord-1001');
    }

    const withInvalidSource = validateAndComputeInvoice({
      ...baseInput,
      customerSource: 'Walk-in Office',
    });
    assert.equal(withInvalidSource.valid, false);
  });

  it('3. Builds Invoice Type and Customer Source reports independently with legacy invoices grouped as Not Recorded', () => {
    const invoices: InvoiceRecord[] = [
      makeBaseInvoice({
        id: 'inv-standalone-fb',
        invoiceNumber: 'HI-INV-000010',
        customerSource: 'Facebook',
        grandTotalLkr: 10000,
        amountPaidLkr: 10000,
        outstandingBalanceLkr: 0,
        status: 'paid',
      }),
      makeBaseInvoice({
        id: 'inv-order-ig',
        invoiceNumber: 'HI-INV-000011',
        linkedOrderId: 'hi-oppa-20261210-1001',
        customerSource: 'Instagram',
        grandTotalLkr: 15000,
        amountPaidLkr: 5000,
        outstandingBalanceLkr: 10000,
        status: 'partially_paid',
      }),
      makeBaseInvoice({
        id: 'inv-walkin-oms',
        invoiceNumber: 'HI-INV-000012',
        linkedWalkInSaleId: 'wi-20261210-01',
        customerSource: 'OMS',
        grandTotalLkr: 8000,
        amountPaidLkr: 8000,
        outstandingBalanceLkr: 0,
        status: 'paid',
      }),
      makeBaseInvoice({
        id: 'inv-legacy-none',
        invoiceNumber: 'HI-INV-000001',
        grandTotalLkr: 5000,
        amountPaidLkr: 0,
        outstandingBalanceLkr: 5000,
        status: 'issued',
      }),
    ];

    assert.equal(getInvoiceTypeKey(invoices[0]), 'standalone');
    assert.equal(getInvoiceTypeKey(invoices[1]), 'website_order');
    assert.equal(getInvoiceTypeKey(invoices[2]), 'walkin_sale');
    assert.equal(getInvoiceCustomerSourceKey(invoices[3]), 'not_recorded');
    assert.equal(getInvoiceCustomerSourceLabel(invoices[3]), 'Not Recorded');

    const reports = buildInvoiceReports({
      invoices,
      payments: [],
      filter: {
        datePreset: 'all',
        startDate: '',
        endDate: '',
        dateBasis: 'issueDate',
        customerId: 'all',
        customerQuery: '',
        invoiceStatus: 'all',
        paymentStatus: 'all',
        invoiceType: 'all',
        customerSource: 'all',
      },
      now: new Date('2026-12-12T00:00:00Z'),
    });

    const typeTotal = reports.invoiceTypeBreakdown.reduce((sum, r) => sum + r.totalBilledLkr, 0);
    const sourceTotal = reports.customerSourceBreakdown.reduce((sum, r) => sum + r.totalBilledLkr, 0);
    assert.equal(typeTotal, 38000);
    assert.equal(sourceTotal, 38000);
    assert.equal(reports.summary.totalInvoiceValueLkr, 38000);

    const notRecordedRow = reports.customerSourceBreakdown.find((r) => r.key === 'not_recorded');
    assert.ok(notRecordedRow);
    assert.equal(notRecordedRow.label, 'Not Recorded');
    assert.equal(notRecordedRow.invoiceCount, 1);
    assert.equal(notRecordedRow.totalBilledLkr, 5000);

    const tableSpec = formatInvoiceReportTableSpec({
      reportType: 'invoice_summary',
      reports,
      currency: 'LKR',
    });
    assert.ok(tableSpec.headers.includes('Invoice Type'));
    assert.ok(tableSpec.headers.includes('Customer Source'));
    assert.equal(tableSpec.rows[3][8], 'Not Recorded');

    const filteredBySource = buildInvoiceReports({
      invoices,
      payments: [],
      filter: {
        datePreset: 'all',
        startDate: '',
        endDate: '',
        dateBasis: 'issueDate',
        customerId: 'all',
        customerQuery: '',
        invoiceStatus: 'all',
        paymentStatus: 'all',
        invoiceType: 'all',
        customerSource: 'Instagram',
      },
    });
    assert.equal(filteredBySource.filteredInvoices.length, 1);
    assert.equal(filteredBySource.filteredInvoices[0].id, 'inv-order-ig');
  });
});

describe('Part 2: Product Variations Management, Storefront & ERP Stock/Pricing', () => {
  it('1. Resolves variation-specific retail & original prices and listing price ranges accurately', () => {
    const product = makeMultiVariantProduct();
    const v50 = product.variants[0];
    const v100 = product.variants[1];

    assert.equal(getVariantSellingPriceLkr(product, v50), 4200);
    assert.equal(getVariantOriginalPriceLkr(product, v50), 4800);
    assert.equal(getVariantSellingPriceLkr(product, v100), 6500);
    assert.equal(getVariantOriginalPriceLkr(product, v100), 7200);

    const summary = getProductListingPriceSummary(product);
    assert.equal(summary.minPriceLkr, 4200);
    assert.equal(summary.maxPriceLkr, 6500);
    assert.equal(summary.hasPriceRange, true);
    assert.equal(summary.activeVariantsCount, 2);
    assert.equal(summary.inStockVariantsCount, 2);
    assert.equal(summary.defaultVariant?.id, 'var-50ml');
  });

  it('2. Excludes inactive variations from storefront & aggregate stock while detecting duplicate SKUs', () => {
    const product = makeMultiVariantProduct();
    const visible = getEffectiveVariantsForStorefront(product);
    assert.deepEqual(
      visible.map((v) => v.id),
      ['var-50ml', 'var-100ml']
    );
    assert.equal(computeAggregateStockFromVariants(product.variants), 15);
    assert.equal(
      resolveProductVariant(product, { variantId: 'var-200ml-inactive' }, { activeOnly: true }),
      undefined
    );

    const dupValidation = validateProductVariations(
      [
        product.variants[0],
        { ...product.variants[1], sku: 'crx-sm-50' },
      ],
      product.sku
    );
    assert.equal(dupValidation.valid, false);
    assert.ok(dupValidation.errors.some((e) => e.toLowerCase().includes('duplicate')));

    const noActiveValidation = validateProductVariations([product.variants[2]], product.sku);
    assert.equal(noActiveValidation.valid, false);
  });

  it('3. Atomically deducts and restocks only the targeted variation without altering sibling stocks', () => {
    const product = makeMultiVariantProduct();

    const deducted = applyVariantStockDeltas({
      product,
      deltas: [{ variantId: 'var-100ml', sku: 'CRX-SM-100', quantityDelta: -3 }],
    });

    assert.equal(deducted.variants[0].stockQuantity, 10);
    assert.equal(deducted.variants[1].stockQuantity, 2);
    assert.equal(deducted.variants[2].stockQuantity, 99);
    assert.equal(deducted.stockQuantity, 12);
    assert.equal(deducted.availabilityStatus, 'in_stock');

    const restocked = applyVariantStockDeltas({
      product: { ...product, variants: deducted.variants, stockQuantity: deducted.stockQuantity },
      deltas: [{ variantId: 'var-100ml', quantityDelta: 3 }],
    });
    assert.equal(restocked.variants[1].stockQuantity, 5);
    assert.equal(restocked.stockQuantity, 15);

    assert.throws(() =>
      applyVariantStockDeltas({
        product,
        deltas: [{ variantId: 'var-100ml', quantityDelta: -6 }],
      })
    );
    assert.throws(() =>
      applyVariantStockDeltas({
        product,
        deltas: [{ variantId: 'var-200ml-inactive', quantityDelta: -1 }],
      })
    );
  });

  it('4. Resolves authorized retail & tier prices per selected variation on storefront and ERP', () => {
    const product = makeMultiVariantProduct();

    const retail100 = resolveAuthorizedProductUnitPrice({
      product,
      requestedPricingType: 'retail',
      quantity: 2,
      variantId: 'var-100ml',
      allowNonRetailPrices: false,
    });
    assert.equal(retail100.ok, true);
    if (retail100.ok) {
      assert.equal(retail100.unitPriceLkr, 6500);
      assert.equal(retail100.lineTotalLkr, 13000);
      assert.equal(retail100.sku, 'CRX-SM-100');
      assert.equal(retail100.variantId, 'var-100ml');
    }

    const inactiveReject = resolveAuthorizedProductUnitPrice({
      product,
      requestedPricingType: 'retail',
      quantity: 1,
      variantId: 'var-200ml-inactive',
      allowNonRetailPrices: false,
    });
    assert.equal(inactiveReject.ok, false);

    const wholesaleBlockedOnStorefront = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: {
        id: product.id,
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        wholesaleEnabled: true,
        wholesalePriceLkr: 5100,
        wholesaleMinQty: 5,
        bulkEnabled: false,
        bulkTiers: [],
      },
      requestedPricingType: 'wholesale',
      quantity: 5,
      variantId: 'var-100ml',
      allowNonRetailPrices: false,
    });
    assert.equal(wholesaleBlockedOnStorefront.ok, false);

    const wholesaleErp = resolveAuthorizedProductUnitPrice({
      product,
      productPricing: {
        id: product.id,
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        wholesaleEnabled: true,
        wholesalePriceLkr: 5100,
        wholesaleMinQty: 5,
        bulkEnabled: false,
        bulkTiers: [],
      },
      requestedPricingType: 'wholesale',
      quantity: 5,
      variantId: 'var-100ml',
      allowNonRetailPrices: true,
    });
    assert.equal(wholesaleErp.ok, true);
    if (wholesaleErp.ok) {
      assert.equal(wholesaleErp.unitPriceLkr, 5100);
      assert.equal(wholesaleErp.listUnitPriceLkr, 6500);
      assert.equal(wholesaleErp.sku, 'CRX-SM-100');
      assert.equal(wholesaleErp.variantId, 'var-100ml');
    }
  });
});
