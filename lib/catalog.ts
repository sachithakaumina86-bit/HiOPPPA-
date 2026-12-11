import { BrandMeta, CategoryMeta, MainCategorySlug, Product } from './types';

export const ASSETS = {
  hiOppaLogo: '/assets/aistudio/hi-oppa-logo_a658686b.png',
  hetlLogo: '/assets/aistudio/HETL-logo_464041b0.png',
  paletteSwatch:
    '/assets/aistudio/673c122d4c42aaab40c94a96_airtable_c930b342603e10e1fe79ce64ed0f40cf_yfwc14qn_47d883f6.png',
  medicubeZeroPoreCream: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.40.52_pm_a90dcaf7.png',
  medicubePdrnEyeCream: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.41.14_pm_0936b717.png',
  hotdakCarbo: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.29.12_pm_a377e6b5.png',
  hotdakOriginal: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.29.13_pm_6bb43fc5.png',
  hotdakCheese: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.29.13_79322425.png',
  shinRamyunCheese: '/assets/aistudio/whatsapp_imge_2026_11_24_at_9ba4d1b2.png',
  neoguriSeafood: '/assets/aistudio/whatsapp_image_2026_11_24_at_f6062203.png',
  ansungSoup: '/assets/aistudio/whatsapp_image_2026_11_24_at_10.29.1_d90a8f99.png',
} as const;

export const COMPANY_INFO = {
  brandName: 'HI OPPA',
  legalEntity: 'HANGUK ECO TRADE LANKA (PVT) LIMITED',
  registrationNo: 'PV 00294812',
  secondaryRegRef: 'PV 00284910',
  headquarters: 'Matara, Southern Province, Sri Lanka',
  companyHotline: '+94 77 084 7071',
  koreanOwnerPhone: '+94 77 084 7071',
  whatsappNumber: '94770847071',
  whatsappDisplay: '+94 77 084 7071',
  whatsappHref: 'https://wa.me/94770847071',
  email: 'hioppa.lk@gmail.com',
  supportEmail: 'hioppa.lk@gmail.com',
  privacyEmail: 'hioppa.lk@gmail.com',
  hours: 'Monday – Saturday: 9:00 AM – 6:30 PM (IST)',
  isContactPlaceholder: false,
};

export type SocialPlatformId = 'facebook' | 'instagram' | 'tiktok' | 'youtube';

export const SOCIAL_LINKS: ReadonlyArray<{
  id: SocialPlatformId;
  label: string;
  href: string;
}> = [
  {
    id: 'facebook',
    label: 'Facebook',
    href: 'https://www.facebook.com/profile.php?id=61593245590093',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    href: 'https://www.instagram.com/hioppa.lk/?hl=en',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    href: 'https://www.tiktok.com/@hioppa.lk',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    href: 'https://www.youtube.com/@hioppaLK',
  },
];

export interface WhatsAppOrderPayload {
  orderId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  addressLine: string;
  city: string;
  district: string;
  postalCode?: string;
  deliveryNotes?: string;
  couponCode?: string;
  discount?: number;
  paymentMethod: 'cod' | 'bank_transfer';
  subtotal: number;
  shippingFee: number;
  total: number;
  items?: Array<{
    productName: string;
    variantLabel: string;
    unitPrice?: number;
    quantity: number;
    lineTotal: number;
  }>;
}

export function buildWhatsAppOrderMessage(order: WhatsAppOrderPayload): string {
  const itemLines =
    order.items && order.items.length > 0
      ? order.items.map((item, idx) => {
          const qty = Math.max(1, Number(item.quantity) || 1);
          const resolvedUnit =
            typeof item.unitPrice === 'number' && item.unitPrice >= 0
              ? item.unitPrice
              : Math.round((Number(item.lineTotal) || 0) / qty);
          return `${idx + 1}. ${item.productName} (${item.variantLabel}) x ${qty} @ ${formatLkr(resolvedUnit)} each = ${formatLkr(item.lineTotal)}`;
        })
      : ['(Order items attached)'];

  const lines = [
    '*HI OPPA - New Website Order*',
    `Order Reference: ${order.orderId}`,
    '',
    '*Customer Details*',
    `Name: ${order.customerName}`,
    `Mobile: ${order.customerPhone}`,
    `Email: ${order.customerEmail}`,
    '',
    '*Delivery Address*',
    `Street: ${order.addressLine}`,
    `City & District: ${order.city}, ${order.district} District`,
    ...(order.postalCode ? [`Postal Code: ${order.postalCode}`] : []),
    ...(order.deliveryNotes ? [`Delivery Notes: ${order.deliveryNotes}`] : []),
    '',
    '*Payment Method*',
    order.paymentMethod === 'cod' ? 'Cash on Delivery (COD)' : 'Bank Transfer',
    '',
    '*Order Items*',
    ...itemLines,
    '',
    `Subtotal: ${formatLkr(order.subtotal)}`,
    ...(order.discount && order.discount > 0
      ? [
          `Promo Discount${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatLkr(order.discount)}`,
        ]
      : []),
    `Courier Fee: ${
      order.shippingFee > 0
        ? formatLkr(order.shippingFee)
        : 'Determined based on product weight'
    }`,
    `*Total Payable: ${formatLkr(order.total)}${
      order.shippingFee === 0 ? ' (+ weight-based courier fee)' : ''
    }*`,
  ];

  return lines.join('\n');
}

export function buildWhatsAppOrderUrl(order: WhatsAppOrderPayload): string {
  const message = buildWhatsAppOrderMessage(order);
  return `https://wa.me/${COMPANY_INFO.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export const BANK_TRANSFER_PLACEHOLDER = {
  isConfigurablePlaceholder: false,
  bankName: 'Hatton National Bank (HNB)',
  accountType: 'Current Account',
  accountName: 'HANGUK ECO TRADE LANKA (PVT) LTD',
  accountNumber: '042010027776',
  branch: 'Matara',
  secondaryAccount: {
    bankName: 'Bank of Ceylon (BOC)',
    branch: 'Matara Branch (24)',
    accountHolder: 'Miss L. C. Abesiriwardana',
    accountNumber: '0001684529',
  },
  instructions:
    'After placing your order, please remit the exact LKR total to either of the official bank accounts below and quote your HI OPPA Order ID as the transfer reference.',
};

export const SHIPPING_CONFIG = {
  pricingMode: 'weight_based' as const,
  standardDeliveryFeeLkr: 0,
  outstationDeliveryFeeLkr: 0,
  weightBasedNotice: 'Determined based on the weight of the products.',
};

export const SRI_LANKA_DISTRICTS: string[] = [
  'Colombo',
  'Gampaha',
  'Kalutara',
  'Kandy',
  'Matale',
  'Nuwara Eliya',
  'Galle',
  'Matara',
  'Hambantota',
  'Jaffna',
  'Kilinochchi',
  'Mannar',
  'Vavuniya',
  'Mullaitivu',
  'Batticaloa',
  'Ampara',
  'Trincomalee',
  'Kurunegala',
  'Puttalam',
  'Anuradhapura',
  'Polonnaruwa',
  'Badulla',
  'Monaragala',
  'Ratnapura',
  'Kegalle',
];

export function calculateShippingLkr(_subtotalLkr: number, _district?: string): number {
  return 0;
}

export function formatLkr(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-LK')}`;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    slug: 'k-beauty',
    name: 'K-BEAUTY',
    subtitle: 'Korean Skincare Labs',
    description:
      'Clinical Skincare & Glowing Essentials. Formulated with PDRN, panthenol, heartleaf, and centella.',
    itemCountLabel: 'Sample Curations',
    ctaLabel: 'SHOP K-BEAUTY',
  },
  {
    slug: 'k-food',
    name: 'K-FOOD',
    subtitle: 'Authentic Seoul Pantry',
    description:
      'Authentic Ramyun, Spicy Noodles & Pantry Favourites. World-famous stir-fry noodles, kelp udons & broths.',
    itemCountLabel: 'Direct Imports',
    ctaLabel: 'SHOP K-FOOD',
  },
  {
    slug: 'k-lifestyle',
    name: 'K-LIFESTYLE',
    subtitle: 'Modern Living',
    description:
      'Seoul Home, Fragrance & Wellness Essentials. Calming aesthetics, thermal drinkware, and mindful home care.',
    itemCountLabel: 'Curated Edits',
    ctaLabel: 'SHOP LIFESTYLE',
  },
  {
    slug: 'k-goods',
    name: 'K-GOODS',
    subtitle: 'Seoul FMCG Direct',
    description:
      'Fast-Moving Consumer Goods & Daily Care. Hand sanitizers, premium dental remedies, and daily essentials.',
    itemCountLabel: 'Essential Stock',
    ctaLabel: 'SHOP K-GOODS',
  },
];

export const BRANDS: BrandMeta[] = [
  {
    slug: 'medicube',
    name: 'Medicube',
    tagline: 'Clinical K-Derma',
    specialty: 'Pore Care & Salmon PDRN Science',
    description:
      'South Korea’s leading dermatological skincare house engineered for pore tightening, barrier resilience, and targeted peptide regeneration.',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'nongshim',
    name: 'Nongshim',
    tagline: 'Authentic Ramyun',
    specialty: 'Heritage Noodles & Broths',
    description:
      'Korea’s iconic noodle maker crafted since 1965—delivering bold fermented soup bases, thick kelp udon, and stir-fry cheese ramyun.',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-food',
  },
  {
    slug: 'anua',
    name: 'Anua',
    tagline: 'Heartleaf Calming',
    specialty: 'Botanical Soothing Skincare',
    description:
      'Clean-formula Seoul skincare built around pure Houttuynia Cordata (Heartleaf) extracts for reactive and humid-climate complexions.',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'cosrx',
    name: 'COSRX',
    tagline: 'Snail Mucin Lab',
    specialty: 'High-Concentration Actives',
    description:
      'Dermatologist-loved functional formulations combining filtered snail secretion filtrate, BHA/AHA exfoliants, and minimalist hydration.',
    countryOrigin: 'Seongnam, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'beauty-of-joseon',
    name: 'Beauty of Joseon',
    tagline: 'Hanbang Relief',
    specialty: 'Modern Herbal Heritage',
    description:
      'Traditional Korean Hanbang botanical wisdom—ginseng, rice water, green tea, and propolis—reimagined for airy tropical wear.',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'skin1004',
    name: 'SKIN1004',
    tagline: 'Centella Soothing',
    specialty: 'Pure Centella Asiatica',
    description:
      'Ultra-lightweight calming ampoules and sun serums featuring hyper-pure Centella Asiatica harvested for barrier recovery.',
    countryOrigin: 'Seoul, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'torriden',
    name: 'Torriden',
    tagline: 'Hyaluronic Acid',
    specialty: '5D Multi-Molecular Hydration',
    description:
      'Low-molecular weight hyaluronic acid boosters designed for instant non-sticky plumping hydration in warm weather.',
    countryOrigin: 'Daejeon, South Korea',
    primaryCategory: 'k-beauty',
  },
  {
    slug: 'round-lab',
    name: 'Round Lab',
    tagline: 'Dokdo Mineral',
    specialty: 'Deep Sea Mineral Care',
    description:
      'Nutrient-dense Ulleungdo deep sea water and birch juice formulations restoring mineral balance to stressed skin barriers.',
    countryOrigin: 'Chuncheon, South Korea',
    primaryCategory: 'k-beauty',
  },
];

export const PRODUCTS: Product[] = [
  {
    id: 'medicube-zero-pore-one-day-cream',
    slug: 'medicube-zero-pore-one-day-cream-50ml',
    sku: 'MED-ZPC-050',
    name: 'Zero Pore One Day Cream 50ml',
    brand: 'Medicube',
    brandSlug: 'medicube',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty & Derma',
    subcategory: 'Moisturizers & Treatments',
    shortDescription:
      'Refines skin texture & tightens enlarged pore walls with Panthenol 5% + BHA.',
    description:
      'Premium Korean clinical pore-refining and elasticity-firming moisturizing cream. Clinically formulated with Panthenol 5% and micro-dosed Salicylic Acid (BHA 0.1%) to immediately tighten enlarged pores, dissolve stubborn sebum buildup, and fortify the delicate lipid moisture barrier.',
    benefits: [
      'Instant Cooling & Sebum Control: Sample Stitch clinical summary notes reduced visible pore volume and surface sebum appearance.',
      'Zero-Stickiness Moisture Barrier: Water-burst gel texture that absorbs cleanly in high-humidity climates like Sri Lanka.',
      'Dermatologist Tested Formula: Formulated for combination, blemish-prone, and pore-conscious skin routines.',
    ],
    usageSteps: [
      {
        step: 1,
        title: 'Cleanse & Tone',
        detail:
          'After morning or evening double cleansing, balance skin pH using a gentle Korean pore-refining toner pad.',
      },
      {
        step: 2,
        title: 'Apply Serum / Ampoule',
        detail:
          'Dispense your target hydrating or brightening serum and allow 60 seconds for full absorption.',
      },
      {
        step: 3,
        title: 'Seal with Zero Pore Cream',
        detail:
          'Take an almond-sized scoop. Smooth gently across cheeks, forehead, and T-zone, then pat lightly.',
      },
    ],
    keyIngredients: [
      {
        name: 'Panthenol (Pro-Vitamin B5) — 5.0%',
        role: 'Intensive biological humectant and barrier reconstructor that binds epidermal moisture while soothing redness without oiliness.',
      },
      {
        name: 'Salicylic Acid (BHA) — 0.1% Micro-Dose',
        role: 'Oil-soluble beta hydroxy acid calibrated for daily use to clear internal pore debris and excess sebum.',
      },
    ],
    inciFormula:
      'Water (Aqua), Butylene Glycol, Panthenol (50,000ppm), Cetyl Ethylhexanoate, Niacinamide, Glycerin, Caprylic/Capric Triglyceride, 1,2-Hexanediol, Salicylic Acid (0.1%), Centella Asiatica Extract, Camellia Sinensis Leaf Extract, Sodium Hyaluronate, Adenosine, Allantoin.',
    clinicalMetrics: [
      { label: 'Pore Depth Reduction (Sample Spec)', value: '-34.2%', percent: 82 },
      { label: 'Skin Elasticity Support (Sample Spec)', value: '+27.9%', percent: 76 },
      { label: 'Epidermal Hydration Lock (24hr)', value: '+96.4%', percent: 96 },
    ],
    clinicalNote:
      'Sample catalog clinical summary retained from Stitch design reference; replace with verified brand dossier prior to commercial launch.',
    priceLkr: 11800,
    originalPriceLkr: 14500,
    badge: '-18% OFF',
    originTag: 'K-Beauty Direct',
    stockQuantity: 18,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 142,
    soldCountLabel: '840+ Sample Orders',
    isFeatured: true,
    isBestSeller: true,
    isSpecialOffer: true,
    isSampleData: true,
    image: ASSETS.medicubeZeroPoreCream,
    gallery: [ASSETS.medicubeZeroPoreCream, ASSETS.medicubePdrnEyeCream],
    lotCode: 'HD-KR2026-09',
    packSummary: '50ml Clinical Jar',
    variants: [
      {
        id: 'med-zpc-50ml',
        label: '50ml Standard Jar',
        priceLkr: 11800,
        originalPriceLkr: 14500,
        stockQuantity: 18,
        badgeText: 'In Stock',
      },
      {
        id: 'med-zpc-100ml',
        label: '100ml Jumbo Tube',
        priceLkr: 19400,
        originalPriceLkr: 24200,
        stockQuantity: 8,
        badgeText: 'Value Pack',
      },
    ],
    companionProductId: 'medicube-pdrn-pink-peptide-eye-cream',
    sampleReviews: [
      {
        id: 'rev-zpc-1',
        author: 'Dilini S.',
        location: 'Colombo 07 • Sample Review',
        rating: 5,
        title: 'Instant pore tightening without looking greasy!',
        comment:
          'Lightweight gel-cream finish that sits comfortably even during humid Colombo afternoons.',
        purchasedVariant: '50ml Standard Jar',
        isSampleReview: true,
      },
      {
        id: 'rev-zpc-2',
        author: 'Kavinda M.',
        location: 'Kandy • Sample Review',
        rating: 5,
        title: 'Authentic packaging and smooth barrier feel',
        comment:
          'Checked the Korean batch code on delivery. Panthenol and BHA keep T-zone shine balanced without peeling.',
        purchasedVariant: '50ml Standard Jar',
        isSampleReview: true,
      },
    ],
  },
  {
    id: 'medicube-pdrn-pink-peptide-eye-cream',
    slug: 'medicube-pdrn-pink-peptide-eye-cream-30ml',
    sku: 'MED-PDRN-030',
    name: 'PDRN Pink Peptide Eye Cream 30ml',
    brand: 'Medicube',
    brandSlug: 'medicube',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty & Derma',
    subcategory: 'Eye Contours & Serums',
    shortDescription:
      'Niacinamide 5% + Salmon Sodium DNA PDRN complex for firming dark circles & fine lines.',
    description:
      'Targeted Korean clinical eye contour serum-cream enriched with Salmon Sodium DNA (PDRN), multi-peptides, and 5% Niacinamide to visibly brighten dull under-eyes and support delicate orbital elasticity.',
    benefits: [
      'Salmon DNA PDRN Complex: Supports overnight skin elasticity and smoother under-eye texture.',
      '5% Niacinamide Brightening: Helps visibly illuminate tired, shadowed orbital skin.',
      'Cooling Slender Applicator: Hygienic precision nozzle for morning de-puffing.',
    ],
    usageSteps: [
      {
        step: 1,
        title: 'Prep Under-Eye Area',
        detail: 'Apply after lightweight toner or essence while skin remains slightly damp.',
      },
      {
        step: 2,
        title: 'Dot Precision Amount',
        detail: 'Dispense a grain-of-rice amount under each eye and along crow’s feet.',
      },
      {
        step: 3,
        title: 'Tap Gently',
        detail: 'Use ring finger to pat softly from inner to outer corner without tugging.',
      },
    ],
    keyIngredients: [
      {
        name: 'Sodium DNA (Salmon PDRN)',
        role: 'Bio-regenerative nucleotide complex known for supporting firm, resilient skin texture.',
      },
      {
        name: 'Niacinamide 5% & Peptide Complex',
        role: 'Visibly brightens uneven under-eye tone while reinforcing moisture barrier softness.',
      },
    ],
    clinicalMetrics: [
      { label: 'Under-Eye Radiance (Sample Spec)', value: '+31.4%', percent: 79 },
      { label: 'Moisture Retention (12hr)', value: '+92.0%', percent: 92 },
    ],
    clinicalNote: 'Sample catalog specifications retained from Stitch design reference.',
    priceLkr: 13900,
    originalPriceLkr: 16800,
    badge: '-17% OFF',
    originTag: 'Salmon PDRN',
    stockQuantity: 14,
    availabilityStatus: 'in_stock',
    rating: 5.0,
    reviewCount: 89,
    soldCountLabel: '510+ Sample Orders',
    isFeatured: true,
    isBestSeller: true,
    isSpecialOffer: true,
    isNewArrival: true,
    isSampleData: true,
    image: ASSETS.medicubePdrnEyeCream,
    gallery: [ASSETS.medicubePdrnEyeCream, ASSETS.medicubeZeroPoreCream],
    lotCode: 'HD-KR2026-11',
    packSummary: '30ml Precision Tube',
    variants: [
      {
        id: 'med-pdrn-30ml',
        label: '30ml Precision Tube',
        priceLkr: 13900,
        originalPriceLkr: 16800,
        stockQuantity: 14,
        badgeText: 'In Stock',
      },
    ],
    companionProductId: 'medicube-zero-pore-one-day-cream',
    sampleReviews: [
      {
        id: 'rev-pdrn-1',
        author: 'Nethmi R.',
        location: 'Dehiwala • Sample Review',
        rating: 5,
        title: 'Brightens without milia',
        comment:
          'Silky pink gel-cream that absorbs quickly under sunscreen and concealer.',
        purchasedVariant: '30ml Precision Tube',
        isSampleReview: true,
      },
    ],
  },
  {
    id: 'hotdak-carbo-creamy-stir-fry',
    slug: 'hotdak-carbo-creamy-stir-fry-ramen-140g',
    sku: 'HTD-CRB-140',
    name: 'Hotdak Carbo Creamy Stir-Fry Spicy Ramen 140g',
    brand: 'Migawon Korea',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Spicy Stir-Fry Ramyun',
    shortDescription:
      'Rich Italian creamy carbonara blended with fiery Korean chili sauce and chewy noodles.',
    description:
      'A cult-favourite Korean stir-fry ramyun pairing thick, springy wheat noodles with velvety creamy cheese powder and a signature Korean red chili kick.',
    benefits: [
      'Authentic South Korean Manufacture: Directly imported in temperature-shielded cartons.',
      'Balanced Heat & Creaminess: Rich carbonara sauce softens bold Korean chili warmth.',
      'Quick 5-Minute Preparation: Ideal gourmet pantry staple for late-night cravings.',
    ],
    usageSteps: [
      {
        step: 1,
        title: 'Boil Noodles',
        detail: 'Cook noodles in 600ml boiling water for 5 minutes until springy.',
      },
      {
        step: 2,
        title: 'Drain & Reserve Water',
        detail: 'Pour off most water, leaving roughly 5–8 tablespoons in the pot.',
      },
      {
        step: 3,
        title: 'Stir-Fry with Sauces',
        detail: 'Add liquid spicy sauce and creamy carbo powder, toss on low heat for 30 seconds.',
      },
    ],
    keyIngredients: [
      {
        name: 'Korean Chili & Garlic Paste',
        role: 'Delivers authentic umami heat balanced against savory aromatics.',
      },
      {
        name: 'Creamy Cheese Seasoning Powder',
        role: 'Coats wide noodles in a silky carbonara-style glaze.',
      },
    ],
    priceLkr: 980,
    originalPriceLkr: 1250,
    badge: 'SAVE 22%',
    originTag: 'Ramyun Bar',
    stockQuantity: 85,
    availabilityStatus: 'in_stock',
    rating: 4.8,
    reviewCount: 64,
    soldCountLabel: '1,200+ Packs',
    isFeatured: true,
    isBestSeller: true,
    isSpecialOffer: true,
    isSampleData: true,
    image: ASSETS.hotdakCarbo,
    gallery: [ASSETS.hotdakCarbo, ASSETS.hotdakCheese],
    lotCode: 'KF-KR2026-04',
    packSummary: '140g Single Pack',
    variants: [
      {
        id: 'htd-crb-single',
        label: 'Single Pack (140g)',
        priceLkr: 980,
        originalPriceLkr: 1250,
        stockQuantity: 85,
        badgeText: 'Popular',
      },
      {
        id: 'htd-crb-5pack',
        label: 'Bundle Pack of 5 (700g)',
        priceLkr: 4800,
        originalPriceLkr: 6250,
        stockQuantity: 22,
        badgeText: 'Pantry Bundle',
      },
    ],
    companionProductId: 'shin-ramyun-stir-fry-cheese',
    sampleReviews: [
      {
        id: 'rev-carbo-1',
        author: 'Sashika P.',
        location: 'Nugegoda • Sample Review',
        rating: 5,
        title: 'Best carbo noodle texture',
        comment: 'Super chewy noodles and authentic Korean chili spice balanced with creamy sauce.',
        purchasedVariant: 'Bundle Pack of 5 (700g)',
        isSampleReview: true,
      },
    ],
  },
  {
    id: 'hotdak-original-spicy-chicken',
    slug: 'hotdak-original-stir-fry-spicy-chicken-ramen-140g',
    sku: 'HTD-ORG-140',
    name: 'Hotdak Original Stir-Fry Spicy Chicken Ramen 140g',
    brand: 'Hotdak Korea',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Spicy Stir-Fry Ramyun',
    shortDescription:
      'Signature roasted sesame seeds and grilled seaweed flakes with bold spicy chicken glaze.',
    description:
      'Classic extra-spicy Korean stir-fry ramyun finished with fragrant toasted sesame seeds and crispy Korean nori flakes for serious spice enthusiasts.',
    benefits: [
      'Bold Wok-Style Heat: Authentic fiery Korean stir-fry chicken seasoning.',
      'Signature Garnish Sachet: Roasted sesame and crisp laver flakes included.',
      'Direct Seoul Freight: Preserved noodle freshness without warehouse heat damage.',
    ],
    usageSteps: [
      { step: 1, title: 'Boil', detail: 'Boil noodles in 600ml water for 4–5 minutes.' },
      { step: 2, title: 'Drain', detail: 'Reserve 6 tablespoons of cooking water.' },
      { step: 3, title: 'Toss & Garnish', detail: 'Stir-fry with spicy sauce, top with sesame & seaweed.' },
    ],
    keyIngredients: [
      { name: 'Capsaicin Chili Oil & Soy Glaze', role: 'Rich roasted umami spice.' },
      { name: 'Toasted Sesame & Seaweed', role: 'Nutty crunch topping.' },
    ],
    priceLkr: 980,
    badge: 'HOT SELLER',
    originTag: 'Spicy Level 3/5',
    stockQuantity: 64,
    availabilityStatus: 'in_stock',
    rating: 4.7,
    reviewCount: 210,
    isFeatured: true,
    isSampleData: true,
    image: ASSETS.hotdakOriginal,
    gallery: [ASSETS.hotdakOriginal],
    lotCode: 'KF-KR2026-05',
    packSummary: '140g Single Pack',
    variants: [
      {
        id: 'htd-org-single',
        label: 'Single Pack (140g)',
        priceLkr: 980,
        stockQuantity: 64,
      },
      {
        id: 'htd-org-5pack',
        label: 'Bundle Pack of 5',
        priceLkr: 4750,
        originalPriceLkr: 4900,
        stockQuantity: 15,
      },
    ],
    companionProductId: 'neoguri-spicy-seafood-120g',
    sampleReviews: [],
  },
  {
    id: 'hotdak-cheese-stir-fry-150g',
    slug: 'cheese-hotdak-stir-fry-ramen-150g',
    sku: 'HTD-CHS-150',
    name: 'Cheese Hotdak Stir-Fry Ramen (Golden Mozzarella) 150g',
    brand: 'Hotdak Korea',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Spicy Stir-Fry Ramyun',
    shortDescription:
      'Balanced fire and mild creamy cheddar-mozzarella cheese powder packet included.',
    description:
      'A crowd-pleasing fusion of fiery Korean stir-fry noodles smoothed by a generous golden mozzarella and cheddar seasoning sachet.',
    benefits: [
      'Generous 150g Serving: Extra noodle body for a satisfying meal.',
      'Golden Cheese Sachet: Melts evenly into a glossy savory coat.',
    ],
    usageSteps: [
      { step: 1, title: 'Boil', detail: 'Simmer noodles for 5 minutes.' },
      { step: 2, title: 'Drain', detail: 'Keep a splash of hot broth for emulsifying cheese.' },
      { step: 3, title: 'Mix', detail: 'Fold in spicy base and mozzarella cheese powder.' },
    ],
    keyIngredients: [
      { name: 'Mozzarella & Cheddar Blend', role: 'Adds mellow richness to spicy chili oil.' },
    ],
    priceLkr: 1050,
    badge: 'SPECIAL EDITION',
    originTag: 'Rich Cheddar',
    stockQuantity: 50,
    availabilityStatus: 'in_stock',
    rating: 4.8,
    reviewCount: 153,
    isFeatured: true,
    isSampleData: true,
    image: ASSETS.hotdakCheese,
    gallery: [ASSETS.hotdakCheese],
    lotCode: 'KF-KR2026-06',
    packSummary: '150g Single Pack',
    variants: [
      {
        id: 'htd-chs-single',
        label: 'Single Pack (150g)',
        priceLkr: 1050,
        stockQuantity: 50,
      },
    ],
    companionProductId: 'hotdak-carbo-creamy-stir-fry',
    sampleReviews: [],
  },
  {
    id: 'shin-ramyun-stir-fry-cheese',
    slug: 'nongshim-shin-ramyun-stir-fry-with-melted-cheese',
    sku: 'NSH-SHC-130',
    name: 'Shin Ramyun Stir Fry with Melted Cheese 130g',
    brand: 'Nongshim',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Nongshim Classics',
    shortDescription:
      'Thick springy noodles with iconic Shin spice & velvety melted cheddar seasoning.',
    description:
      'Nongshim’s iconic Shin Ramyun flavor reimagined as a brothless stir-fry paired with velvety melted cheddar seasoning and signature Shin fishcakes.',
    benefits: [
      'Iconic Shin Spice: Deep beef-mushroom chili kick now in stir-fry form.',
      'Velvety Cheese Finish: Rounds out the spice with rich cheddar aroma.',
    ],
    usageSteps: [
      { step: 1, title: 'Boil', detail: 'Cook noodles and flakes in boiling water for 3 minutes.' },
      { step: 2, title: 'Drain', detail: 'Leave 4 tablespoons of water.' },
      { step: 3, title: 'Toss', detail: 'Blend Shin stir-fry seasoning oil and cheese sachet.' },
    ],
    keyIngredients: [
      { name: 'Nongshim Shin Seasoning', role: 'Signature mushroom, garlic & red pepper umami.' },
    ],
    priceLkr: 1150,
    originalPriceLkr: 1400,
    badge: 'AUTHENTIC NONGSHIM',
    originTag: 'Hot Seller',
    stockQuantity: 72,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 342,
    isFeatured: true,
    isSpecialOffer: true,
    isSampleData: true,
    image: ASSETS.shinRamyunCheese,
    gallery: [ASSETS.shinRamyunCheese],
    lotCode: 'KF-KR2026-07',
    packSummary: '130g Pack',
    variants: [
      {
        id: 'nsh-shc-single',
        label: 'Single Pack (130g)',
        priceLkr: 1150,
        originalPriceLkr: 1400,
        stockQuantity: 72,
      },
    ],
    companionProductId: 'neoguri-spicy-seafood-120g',
    sampleReviews: [],
  },
  {
    id: 'neoguri-spicy-seafood-120g',
    slug: 'nongshim-neoguri-spicy-seafood-noodles-120g',
    sku: 'NSH-NEO-120',
    name: 'Neoguri Spicy Seafood Noodles (Ramyun Udon) 120g',
    brand: 'Nongshim',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Seafood & Udon Soups',
    shortDescription:
      'Deep broth infused with genuine Korean kelp and thick udon-style bouncy noodles.',
    description:
      'Beloved across South Korea for its plump udon-thickness noodles and ocean-rich broth anchored by a real square of dried Wando sea kelp.',
    benefits: [
      'Real Korean Sea Kelp: Infuses every bowl with savory coastal depth.',
      'Plump Udon Noodles: Holds bounce cleanly in simmering broth.',
    ],
    usageSteps: [
      { step: 1, title: 'Simmer Broth', detail: 'Add kelp piece, flakes, and soup base to 550ml boiling water.' },
      { step: 2, title: 'Cook 5 Mins', detail: 'Simmer noodles until plump and glossy.' },
    ],
    keyIngredients: [
      { name: 'Wando Sea Kelp & Seafood Stock', role: 'Natural savory umami foundation.' },
    ],
    priceLkr: 1100,
    originTag: 'Kelp Udon',
    stockQuantity: 48,
    availabilityStatus: 'in_stock',
    rating: 4.8,
    reviewCount: 188,
    isFeatured: true,
    isSampleData: true,
    image: ASSETS.neoguriSeafood,
    gallery: [ASSETS.neoguriSeafood],
    lotCode: 'KF-KR2026-08',
    packSummary: '120g Soup Pack',
    variants: [
      {
        id: 'nsh-neo-single',
        label: 'Single Pack (120g)',
        priceLkr: 1100,
        stockQuantity: 48,
      },
    ],
    companionProductId: 'ansung-noodle-soup-125g',
    sampleReviews: [],
  },
  {
    id: 'ansung-noodle-soup-125g',
    slug: 'nongshim-ansungtangmyun-noodle-soup-125g',
    sku: 'NSH-ANS-125',
    name: 'Ansungtangmyun Rich Miso & Beef Noodle Soup 125g',
    brand: 'Nongshim',
    brandSlug: 'nongshim',
    mainCategory: 'k-food',
    mainCategoryLabel: 'K-Food & Ramyun',
    subcategory: 'Savory Soup Ramyun',
    shortDescription:
      'Traditional savory broth infused with fermented soybean paste (doenjang) and garlic.',
    description:
      'A gentler, deeply comforting Korean household classic combining roasted fermented soybean paste, beef essence, and rice-enriched noodles.',
    benefits: [
      'Gentle Everyday Spice: Rich savory doenjang warmth suitable for the whole family.',
      'Rice-Enriched Noodles: Smooth, comforting texture that soaks up broth flavors.',
    ],
    usageSteps: [
      { step: 1, title: 'Boil', detail: 'Bring 550ml water to a rolling boil.' },
      { step: 2, title: 'Simmer', detail: 'Add noodles and soup base for 4 minutes 30 seconds.' },
    ],
    keyIngredients: [
      { name: 'Korean Doenjang Soybean Paste', role: 'Deep earthy fermented umami.' },
    ],
    priceLkr: 950,
    originTag: 'Mild Broth',
    stockQuantity: 54,
    availabilityStatus: 'in_stock',
    rating: 4.7,
    reviewCount: 92,
    isFeatured: true,
    isSampleData: true,
    image: ASSETS.ansungSoup,
    gallery: [ASSETS.ansungSoup],
    lotCode: 'KF-KR2026-03',
    packSummary: '125g Classic Pack',
    variants: [
      {
        id: 'nsh-ans-single',
        label: 'Single Pack (125g)',
        priceLkr: 950,
        stockQuantity: 54,
      },
    ],
    companionProductId: 'neoguri-spicy-seafood-120g',
    sampleReviews: [],
  },
  // Additional Korean Skincare & Lifestyle Sample Entries matching Stitch Catalog References
  {
    id: 'medicube-zero-pore-pad-2',
    slug: 'medicube-zero-pore-pad-2-70-pads',
    sku: 'MED-ZPP-070',
    name: 'Zero Pore Pad 2.0 (70 Pads)',
    brand: 'Medicube',
    brandSlug: 'medicube',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty & Derma',
    subcategory: 'Exfoliating Toner Pads',
    shortDescription:
      'Dual-textured AHA + BHA toning pads for daily pore clearing and smooth prep.',
    description:
      'Sample catalog entry from the Stitch Medicube showcase: pre-soaked dual-sided cotton pads formulated with gentle AHA/BHA and soothing botanical extracts to sweep away excess sebum and dead skin cells.',
    benefits: [
      'Dual-Textured Pad: Embossed side gently exfoliates; silky side hydrates and calms.',
      'Prepares Skin for Serums: Improves absorption of panthenol and peptide creams.',
    ],
    usageSteps: [
      { step: 1, title: 'Exfoliate', detail: 'Swipe gently across T-zone using the embossed side.' },
      { step: 2, title: 'Soothe', detail: 'Flip to the smooth side to pat essence across cheeks.' },
    ],
    keyIngredients: [
      { name: 'AHA + BHA Botanical Complex', role: 'Refines dull surface buildup and pore congestion.' },
    ],
    priceLkr: 8900,
    originalPriceLkr: 10200,
    badge: 'DUAL TEXTURED',
    originTag: 'K-Beauty Direct',
    stockQuantity: 11,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 210,
    isNewArrival: true,
    isSampleData: true,
    image: ASSETS.medicubeZeroPoreCream,
    lotCode: 'HD-KR2026-10',
    packSummary: '70 Toner Pads',
    variants: [
      {
        id: 'med-zpp-70',
        label: '70 Pads Tub',
        priceLkr: 8900,
        originalPriceLkr: 10200,
        stockQuantity: 11,
      },
    ],
    companionProductId: 'medicube-zero-pore-one-day-cream',
    sampleReviews: [],
  },
  {
    id: 'medicube-red-succinic-acid-serum',
    slug: 'medicube-red-succinic-acid-serum-40ml',
    sku: 'MED-RSA-040',
    name: 'Red Succinic Acid Serum 40ml',
    brand: 'Medicube',
    brandSlug: 'medicube',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty & Derma',
    subcategory: 'Blemish & Clarifying Serums',
    shortDescription:
      'Clarifying blemish care serum with succinic acid and soothing niacinamide.',
    description:
      'Sample catalog entry from Stitch Medicube Clinical Labs: lightweight non-comedogenic serum targeting congested pores and uneven post-blemish texture.',
    benefits: [
      'Gentle Daily Exfoliation: Succinic acid balances excess oil without harsh stinging.',
      'Lightweight Absorption: Ideal layering step under sunscreen or cream.',
    ],
    usageSteps: [
      { step: 1, title: 'Dispense', detail: 'Apply 2–3 drops after toner on clean skin.' },
      { step: 2, title: 'Press', detail: 'Pat lightly until absorbed before moisturizer.' },
    ],
    keyIngredients: [
      { name: 'Succinic Acid & Niacinamide', role: 'Clarifies congested pores and refines tone.' },
    ],
    priceLkr: 10500,
    originalPriceLkr: 12800,
    badge: 'ACNE SOLUTION',
    originTag: 'Clinical Derma',
    stockQuantity: 9,
    availabilityStatus: 'low_stock',
    rating: 4.8,
    reviewCount: 190,
    isSampleData: true,
    image: ASSETS.medicubePdrnEyeCream,
    lotCode: 'HD-KR2026-12',
    packSummary: '40ml Dropper Bottle',
    variants: [
      {
        id: 'med-rsa-40ml',
        label: '40ml Standard',
        priceLkr: 10500,
        originalPriceLkr: 12800,
        stockQuantity: 9,
      },
    ],
    companionProductId: 'medicube-zero-pore-one-day-cream',
    sampleReviews: [],
  },
  {
    id: 'cosrx-advanced-snail-96-mucin',
    slug: 'cosrx-advanced-snail-96-mucin-100ml',
    sku: 'CRX-SNL-100',
    name: 'Advanced Snail 96 Mucin Power Essence 100ml',
    brand: 'COSRX',
    brandSlug: 'cosrx',
    mainCategory: 'k-beauty',
    mainCategoryLabel: 'K-Beauty & Derma',
    subcategory: 'Hydrating Essences',
    shortDescription:
      '96% snail secretion filtrate for deep barrier recovery and dewy Korean glass-skin glow.',
    description:
      'Sample catalog entry from the Stitch COSRX spotlight: lightweight essence restoring hydration bounce and soothing compromised skin barriers.',
    benefits: [
      'Deep Moisture Barrier Support: Replenishes dehydrated skin without heavy oils.',
      'Soothing Recovery: Helps calm sensitivity after exfoliation or sun exposure.',
    ],
    usageSteps: [
      { step: 1, title: 'Cleanse & Tone', detail: 'Prep face with hydrating toner.' },
      { step: 2, title: 'Pat Essence', detail: 'Warm 2 pumps between palms and press gently into skin.' },
    ],
    keyIngredients: [
      { name: '96.3% Snail Secretion Filtrate', role: 'Rich in natural glycoproteins and humectants.' },
    ],
    priceLkr: 7450,
    originalPriceLkr: 8600,
    badge: 'ECO IMPORT',
    originTag: 'Glass Skin Classic',
    stockQuantity: 22,
    availabilityStatus: 'in_stock',
    rating: 5.0,
    reviewCount: 420,
    isSampleData: true,
    lotCode: 'HD-KR2026-14',
    packSummary: '100ml Pump Bottle',
    variants: [
      {
        id: 'crx-snl-100',
        label: '100ml Bottle',
        priceLkr: 7450,
        originalPriceLkr: 8600,
        stockQuantity: 22,
      },
    ],
    companionProductId: 'medicube-zero-pore-one-day-cream',
    sampleReviews: [],
  },
  {
    id: 'seoul-aroma-boricha-tea-set',
    slug: 'seoul-aroma-roasted-barley-tea-wellness-set',
    sku: 'KLF-TEA-001',
    name: 'Seoul Aroma & Roasted Barley Tea (Boricha) Wellness Set',
    brand: 'Hanguk Lifestyle Edit',
    brandSlug: 'round-lab',
    mainCategory: 'k-lifestyle',
    mainCategoryLabel: 'K-Lifestyle & Wellness',
    subcategory: 'Tea & Calming Rituals',
    shortDescription:
      'Organic roasted Korean barley tea (Boricha) sachets for refreshing caffeine-free daily hydration.',
    description:
      'Sample K-Lifestyle curation from the Stitch storefront: traditional Korean toasted barley infusion served warm or chilled for nutty, comforting hydration.',
    benefits: [
      'Caffeine-Free Korean Staple: Enjoy hot in the evening or iced during Colombo afternoons.',
      'Toasted Grain Aroma: Clean roasted flavor with zero artificial sweeteners.',
    ],
    usageSteps: [
      { step: 1, title: 'Steep', detail: 'Infuse one sachet in 500ml hot water for 5 minutes or cold-brew in fridge.' },
    ],
    keyIngredients: [
      { name: '100% Korean Roasted Barley', role: 'Traditional mineral-rich Korean herbal infusion.' },
    ],
    priceLkr: 2400,
    originTag: 'K-Lifestyle Edit',
    stockQuantity: 16,
    availabilityStatus: 'in_stock',
    rating: 4.8,
    reviewCount: 38,
    isNewArrival: true,
    isSampleData: true,
    lotCode: 'KL-KR2026-02',
    packSummary: '20 Tea Sachets',
    variants: [
      {
        id: 'klf-tea-20',
        label: '20 Sachet Box',
        priceLkr: 2400,
        stockQuantity: 16,
      },
    ],
    sampleReviews: [],
  },
  {
    id: 'korean-golden-ramyun-pot',
    slug: 'traditional-korean-golden-ramyun-pot-18cm',
    sku: 'KLF-POT-018',
    name: 'Traditional Korean Golden Ramyun Pot (18cm)',
    brand: 'Seoul Kitchen Edit',
    brandSlug: 'nongshim',
    mainCategory: 'k-lifestyle',
    mainCategoryLabel: 'K-Lifestyle & Kitchen',
    subcategory: 'Seoul Cookware',
    shortDescription:
      'Authentic lightweight anodized Korean single-serving ramyun pot with double handles & lid.',
    description:
      'Sample K-Lifestyle cookware item featured on the Stitch storefront: fast-heating golden aluminum Korean ramen pot designed to boil broths rapidly and double as a serving bowl.',
    benefits: [
      'Rapid Heat Conduction: Boils water in minutes for springy ramyun noodles.',
      'Authentic Seoul Dining Aesthetic: Classic lidded pot seen in Korean kitchens and cafés.',
    ],
    usageSteps: [
      { step: 1, title: 'Boil & Serve', detail: 'Use over medium gas flame and rest cooked noodles in the lid while dining.' },
    ],
    keyIngredients: [
      { name: 'Lightweight Anodized Aluminum', role: 'Quick thermal transfer for authentic ramyun texture.' },
    ],
    priceLkr: 3200,
    originTag: 'Seoul Kitchen',
    stockQuantity: 12,
    availabilityStatus: 'in_stock',
    rating: 4.9,
    reviewCount: 57,
    isSampleData: true,
    lotCode: 'KL-KR2026-09',
    packSummary: '18cm Single-Serve Pot',
    variants: [
      {
        id: 'klf-pot-18',
        label: '18cm Single Serve',
        priceLkr: 3200,
        stockQuantity: 12,
      },
    ],
    companionProductId: 'neoguri-spicy-seafood-120g',
    sampleReviews: [],
  },
  {
    id: 'seoul-daily-care-hygiene-kit',
    slug: 'korean-botanical-hand-hygiene-daily-care-kit',
    sku: 'KGD-HYG-001',
    name: 'Korean Botanical Hand Care & Fine Bamboo Oral Kit',
    brand: 'Seoul Daily Goods',
    brandSlug: 'torriden',
    mainCategory: 'k-goods',
    mainCategoryLabel: 'K-Goods & Daily Care',
    subcategory: 'Personal Hygiene & FMCG',
    shortDescription:
      'Hospital-grade Korean sanitizing mist, fine-bristle bamboo toothbrush & botanical hand elixir.',
    description:
      'Sample K-Goods FMCG selection from the Stitch storefront: everyday personal care essentials crafted with gentle botanical moisturizers.',
    benefits: [
      'Travel-Ready Korean Hygiene: Compact mist and ultra-soft toothbrush bristles.',
      'Non-Drying Formula: Enriched with glycerin and calming centella.',
    ],
    usageSteps: [
      { step: 1, title: 'Daily Carry', detail: 'Keep sanitizing mist and hand elixir in your handbag or work tote.' },
    ],
    keyIngredients: [
      { name: 'Centella & Glycerin Elixir', role: 'Keeps hands soft alongside frequent sanitizing.' },
    ],
    priceLkr: 850,
    originTag: 'K-Goods Direct',
    stockQuantity: 40,
    availabilityStatus: 'in_stock',
    rating: 4.7,
    reviewCount: 44,
    isSampleData: true,
    lotCode: 'KG-KR2026-03',
    packSummary: 'Daily Hygiene Pack',
    variants: [
      {
        id: 'kgd-hyg-1',
        label: 'Essential Pack',
        priceLkr: 850,
        stockQuantity: 40,
      },
      {
        id: 'kgd-hyg-3',
        label: 'Family Value 3-Pack',
        priceLkr: 2400,
        originalPriceLkr: 2550,
        stockQuantity: 18,
      },
    ],
    sampleReviews: [],
  },
];

export function getProductById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function getProductBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug || p.id === slug);
}

export function getBrandBySlug(slug: string): BrandMeta | undefined {
  return BRANDS.find((b) => b.slug === slug);
}

export function getCategoryBySlug(slug: string): CategoryMeta | undefined {
  return CATEGORIES.find((c) => c.slug === (slug as MainCategorySlug));
}
