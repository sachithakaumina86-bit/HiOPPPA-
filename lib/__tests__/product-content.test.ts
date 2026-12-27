import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasLegacySectionHeadings,
  parseLegacyDescriptionSections,
  resolveProductDisplayContent,
  sanitizeProductContentFields,
} from '../product-content';
import { Product } from '../types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-prod',
    slug: 'test-prod',
    sku: 'HO-TEST-01',
    name: 'Test Korean Serum',
    brand: 'Test Brand',
    brandSlug: 'test-brand',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty',
    subcategory: 'Serum',
    shortDescription: 'Lightweight hydrating serum for daily use.',
    description: 'Deeply hydrates skin barrier and leaves a soft radiant finish.',
    benefits: [],
    usageSteps: [],
    keyIngredients: [],
    priceLkr: 4500,
    originTag: 'Seoul Direct',
    stockQuantity: 10,
    availabilityStatus: 'in_stock',
    rating: 5,
    reviewCount: 0,
    isSampleData: false,
    lotCode: 'KR-01',
    packSummary: '30ml',
    variants: [],
    sampleReviews: [],
    ...overrides,
  };
}

describe('product-content helpers', () => {
  it('sanitizes and preserves all 6 optional content fields while stripping empty values', () => {
    const cleaned = sanitizeProductContentFields({
      howToUse: '  Apply 2-3 drops after toning.  ',
      keyIngredientsText: 'Niacinamide 5%\nPanthenol 2%',
      ingredientScience: '  ',
      importedIngredients: 'Sourced from Jeju Island, South Korea.',
      shippingInformation: '',
      importantInformation: 'For external use only.',
    });

    assert.deepEqual(cleaned, {
      howToUse: 'Apply 2-3 drops after toning.',
      keyIngredientsText: 'Niacinamide 5%\nPanthenol 2%',
      importedIngredients: 'Sourced from Jeju Island, South Korea.',
      importantInformation: 'For external use only.',
    });
    assert.equal('ingredientScience' in cleaned, false);
    assert.equal('shippingInformation' in cleaned, false);
  });

  it('displays only shortDescription at the top and never falls back to long description', () => {
    const missingShort = makeProduct({
      shortDescription: '',
      description: 'Full detailed product benefits paragraph.',
    });
    const resolvedMissing = resolveProductDisplayContent(missingShort);
    assert.equal(resolvedMissing.topShortDescription, '');
    assert.equal(resolvedMissing.detailsText, 'Full detailed product benefits paragraph.');
    assert.deepEqual(
      resolvedMissing.tabs.map((t) => t.id),
      ['details']
    );

    const longText =
      'This is a very long product description pasted into both the short and full description fields. '.repeat(
        5
      );
    const duplicateLong = makeProduct({
      shortDescription: longText,
      description: longText,
    });
    const resolvedDup = resolveProductDisplayContent(duplicateLong);
    assert.equal(resolvedDup.topShortDescription, '');
    assert.equal(resolvedDup.detailsText, longText.trim());
  });

  it('avoids repeating identical concise shortDescription inside Product Details & Benefits', () => {
    const sameConcise = makeProduct({
      shortDescription: 'Gentle daily foam cleanser.',
      description: 'Gentle daily foam cleanser.',
    });
    const resolved = resolveProductDisplayContent(sameConcise);
    assert.equal(resolved.topShortDescription, 'Gentle daily foam cleanser.');
    assert.equal(resolved.detailsText, '');
    assert.deepEqual(resolved.tabs, []);
  });

  it('renders dedicated tabs in order and hides empty tabs', () => {
    const fullProduct = makeProduct({
      howToUse: 'Use morning and night.',
      keyIngredientsText: 'Centella Asiatica Extract',
      ingredientScience: 'Clinically tested formulation note.',
      importedIngredients: 'Korean botanical extracts.',
      shippingInformation: 'Ships within 24 hours from Matara.',
      importantInformation: 'Discontinue if irritation occurs.',
    });
    const resolved = resolveProductDisplayContent(fullProduct);
    assert.deepEqual(resolved.tabs, [
      { id: 'details', label: 'Product Details & Benefits' },
      { id: 'usage', label: 'How to Use' },
      { id: 'ingredients', label: 'Key Ingredients' },
      { id: 'science', label: 'Science' },
      { id: 'importedIngredients', label: 'Imported Ingredients' },
      { id: 'shipping', label: 'Shipping Information' },
      { id: 'important', label: 'Important Information' },
    ]);

    const partial = makeProduct({
      howToUse: 'Apply evenly.',
      keyIngredientsText: 'Hyaluronic Acid',
    });
    const partialResolved = resolveProductDisplayContent(partial);
    assert.deepEqual(
      partialResolved.tabs.map((t) => t.id),
      ['details', 'usage', 'ingredients']
    );
  });

  it('maps structured legacy fields (benefits, usageSteps, keyIngredients, inciFormula, clinicalMetrics) to their matching tabs', () => {
    const structured = makeProduct({
      benefits: ['Hydrates deeply'],
      usageSteps: [{ step: 1, title: 'Apply', detail: 'Pat gently into skin.' }],
      keyIngredients: [{ name: 'Panthenol', role: 'Supports moisture barrier.' }],
      inciFormula: 'Aqua, Glycerin, Panthenol',
      clinicalMetrics: [{ label: 'Hydration', value: '+45%', percent: 45 }],
      clinicalNote: 'Based on supplier study.',
    });
    const resolved = resolveProductDisplayContent(structured);
    assert.deepEqual(
      resolved.tabs.map((t) => t.id),
      ['details', 'usage', 'ingredients', 'science']
    );
  });

  it('parses legacy headings safely while keeping Product Features, Skin Type, Skin Concerns, and Product Information inside details', () => {
    const legacyDesc = [
      'A gentle daily serum.',
      '',
      'Product Features:',
      '- Absorbs quickly without stickiness',
      '',
      'Key Ingredients:',
      '- Niacinamide',
      '- Ceramide NP',
      '',
      'Suitable Skin Type:',
      'All skin types including sensitive skin',
      '',
      'Skin Concerns:',
      'Dryness, dullness',
      '',
      'How to Use:',
      '1. Cleanse face',
      '2. Apply serum evenly',
      '',
      'Precautions:',
      'Avoid contact with eyes.',
      '',
      'Product Information:',
      'Volume: 50ml',
    ].join('\n');

    assert.equal(hasLegacySectionHeadings(legacyDesc), true);

    const parsed = parseLegacyDescriptionSections(legacyDesc);
    assert.equal(parsed.parsed, true);
    assert.ok(parsed.details.includes('A gentle daily serum.'));
    assert.ok(parsed.details.includes('Product Features'));
    assert.ok(parsed.details.includes('Suitable Skin Type'));
    assert.ok(parsed.details.includes('Skin Concerns'));
    assert.ok(parsed.details.includes('Product Information'));
    assert.ok(!parsed.details.includes('Avoid contact with eyes.'));
    assert.ok(parsed.keyIngredients.includes('Niacinamide'));
    assert.ok(parsed.howToUse.includes('1. Cleanse face'));
    assert.equal(parsed.importantInformation, 'Avoid contact with eyes.');

    // Explicit dedicated fields override parsed legacy sections without discarding description
    const legacyProduct = makeProduct({
      description: legacyDesc,
      howToUse: 'Updated dedicated usage instructions.',
    });
    const resolved = resolveProductDisplayContent(legacyProduct);
    assert.equal(resolved.howToUseText, 'Updated dedicated usage instructions.');
    assert.ok(resolved.keyIngredientsText.includes('Ceramide NP'));
    assert.equal(resolved.importantInformationText, 'Avoid contact with eyes.');
    assert.equal(legacyProduct.description, legacyDesc);
  });

  it('keeps unstructured legacy descriptions strictly inside Product Details & Benefits', () => {
    const plainLegacy =
      'This classic Korean moisturizer provides long-lasting comfort for everyday routines. Apply gently after cleansing.';
    assert.equal(hasLegacySectionHeadings(plainLegacy), false);

    const parsed = parseLegacyDescriptionSections(plainLegacy);
    assert.equal(parsed.parsed, false);
    assert.equal(parsed.details, plainLegacy);
    assert.equal(parsed.howToUse, '');
    assert.equal(parsed.keyIngredients, '');
    assert.equal(parsed.importantInformation, '');

    const resolved = resolveProductDisplayContent(
      makeProduct({ shortDescription: '', description: plainLegacy })
    );
    assert.equal(resolved.topShortDescription, '');
    assert.deepEqual(
      resolved.tabs.map((t) => t.id),
      ['details']
    );
    assert.equal(resolved.detailsText, plainLegacy);
  });
});
