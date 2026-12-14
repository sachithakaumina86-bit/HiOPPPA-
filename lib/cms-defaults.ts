import {
  ASSETS,
  BANK_TRANSFER_PLACEHOLDER,
  BRANDS,
  CATEGORIES,
  COMPANY_INFO,
  PRODUCTS,
  SHIPPING_CONFIG,
  SOCIAL_LINKS,
} from './catalog';
import {
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  ContactSettings,
  FooterSettings,
  HomepageSection,
  MediaItem,
  NavigationConfig,
  Product,
  SeoSettings,
  SocialLinkItem,
  WebsitePolicy,
  WebsiteSettings,
} from './types';

export const OWNER_FIREBASE_UID = 'ZQEOjsH02zPEHpF8YHozBbz0QlJ3';
export const OWNER_EMAIL = 'hioppa.lk@gmail.com';
export const DEFAULT_DIRECTOR_EMAIL = 'director@hioppa.lk';

export const HERO_DEFAULT_VIDEO_URL = '/assets/hero-korean-campaign.mp4';

export const DEFAULT_PRODUCTS: Product[] = PRODUCTS.map((p, index) => ({
  ...p,
  status: 'published',
  displayOrder: index + 1,
  collectionSlugs: [
    ...(p.isFeatured ? ['featured'] : []),
    ...(p.isBestSeller ? ['best-sellers'] : []),
    ...(p.isNewArrival ? ['new-arrivals'] : []),
    ...(p.isSpecialOffer ? ['special-offers'] : []),
  ],
  specifications: [
    { label: 'Pack Size', value: p.packSummary },
    { label: 'Origin Lot', value: p.lotCode },
    { label: 'Import Channel', value: p.originTag },
  ],
}));

export const DEFAULT_CATEGORIES: CategoryMeta[] = CATEGORIES.map((c, index) => ({
  ...c,
  id: c.slug,
  displayOrder: index + 1,
  enabled: true,
  showOnHomepage: true,
  status: 'published',
  subcategories: Array.from(
    new Set(PRODUCTS.filter((p) => p.mainCategory === c.slug).map((p) => p.subcategory))
  ),
}));

export const DEFAULT_BRANDS: BrandMeta[] = BRANDS.map((b, index) => ({
  ...b,
  id: b.slug,
  displayOrder: index + 1,
  featured: true,
  enabled: true,
  status: 'published',
}));

export const DEFAULT_COLLECTIONS: CmsCollection[] = [
  {
    id: 'featured-imports',
    slug: 'featured',
    title: 'Featured Korean Imports',
    subtitle: 'Handpicked Seoul Signatures',
    description: 'Signature Korean skincare serums and cult-favorite pantry imports curated by HI OPPA.',
    productIds: PRODUCTS.filter((p) => p.isFeatured).map((p) => p.id),
    featured: true,
    displayOrder: 1,
    status: 'published',
  },
  {
    id: 'best-sellers',
    slug: 'bestsellers',
    title: 'Best Sellers',
    subtitle: 'Most Ordered Across Sri Lanka',
    description: 'Our highest-rated Korean beauty staples and spicy ramyun favorites.',
    productIds: PRODUCTS.filter((p) => p.isBestSeller || p.isFeatured).map((p) => p.id),
    featured: true,
    displayOrder: 2,
    status: 'published',
  },
  {
    id: 'new-arrivals',
    slug: 'new',
    title: 'New Arrivals',
    subtitle: 'Fresh Incheon Inbound Lot',
    description: 'Latest Korean skincare launches and wellness lifestyle curations landed in Colombo.',
    productIds: PRODUCTS.filter((p) => p.isNewArrival).map((p) => p.id),
    featured: true,
    displayOrder: 3,
    status: 'published',
  },
  {
    id: 'special-offers',
    slug: 'offers',
    title: 'Special Offers',
    subtitle: 'Promotional Batch Allowances',
    description: 'Direct Korean shipments with limited promotional LKR savings.',
    productIds: PRODUCTS.filter((p) => p.isSpecialOffer || Boolean(p.originalPriceLkr)).map((p) => p.id),
    featured: true,
    displayOrder: 4,
    status: 'published',
  },
];

export const DEFAULT_OFFERS: CmsOffer[] = [
  {
    id: 'medicube-clinical-savings',
    slug: 'medicube-clinical-savings',
    title: 'Medicube Clinical Launch Offer',
    subtitle: 'Seoul Derma Allocation',
    description: 'Limited LKR promotional allowance on Zero Pore Cream & PDRN Pink Peptide Eye Cream.',
    badgeText: '-17% OFF',
    discountType: 'percentage',
    discountValue: 17,
    targetType: 'products',
    targetIds: ['medicube-zero-pore-one-day-cream', 'medicube-pdrn-pink-peptide-eye-cream'],
    startDate: '2026-01-01',
    endDate: '2027-12-31',
    showOnHomepage: true,
    active: false,
    status: 'published',
  },
  {
    id: 'ramyun-pantry-flash',
    slug: 'ramyun-pantry-flash',
    title: 'Korean Ramyun Flash Deal',
    subtitle: 'Seoul Gourmet Pantry',
    description: 'Introductory bundle savings on Hotdak Carbo and Shin Ramyun Stir Fry Cheese.',
    badgeText: 'FLASH DEAL',
    discountType: 'percentage',
    discountValue: 15,
    targetType: 'products',
    targetIds: ['hotdak-carbo-creamy-stir-fry', 'shin-ramyun-stir-fry-cheese'],
    startDate: '2026-01-01',
    endDate: '2027-12-31',
    showOnHomepage: true,
    active: false,
    status: 'published',
  },
];

export const DEFAULT_HOMEPAGE_SECTIONS: HomepageSection[] = [
  {
    id: 'hero',
    sectionKey: 'hero',
    title: 'DISCOVER THE BEST OF KOREA',
    subtitle: 'Direct Incheon Air Freight • Authentic Korean Imports',
    description:
      'Your favourite Korean beauty, authentic spicy ramyun, wholesome food, and curated Seoul lifestyle essentials — direct from licensed South Korean trade houses to Sri Lanka.',
    enabled: true,
    order: 1,
    status: 'published',
    config: {
      videoUrl: HERO_DEFAULT_VIDEO_URL,
      slides: [
        {
          id: 'k-beauty',
          tabLabel: '01. K-Beauty & Derma',
          badge: '100% Guaranteed Korean Imports',
          badgeSub: 'Seoul Direct',
          headlineLine1: 'DISCOVER THE',
          headlineHighlight: 'BEST OF KOREA',
          copy: 'Your favourite Korean beauty, authentic spicy ramyun, wholesome food, and curated Seoul lifestyle essentials — direct from licensed South Korean trade houses to Sri Lanka.',
          ctaLabel: 'SHOP KOREAN PRODUCTS',
          ctaHref: '/shop',
          secondaryLabel: 'EXPLORE COLLECTIONS',
          secondaryHref: '#collections',
          mediaType: 'video',
          mediaUrl: HERO_DEFAULT_VIDEO_URL,
        },
        {
          id: 'k-food',
          tabLabel: '02. K-Food & Ramyun',
          badge: 'Seoul Gourmet Pantry & Ramyun',
          badgeSub: 'Incheon Air Freight',
          headlineLine1: 'CRAVE BOLD',
          headlineHighlight: 'SEOUL FLAVOURS',
          copy: 'From creamy Carbo Hotdak stir-fry noodles to classic Nongshim kelp udon and fermented bean broths — fresh direct imports delivered islandwide.',
          ctaLabel: 'EXPLORE K-FOOD RAMYUN',
          ctaHref: '/category/k-food',
          secondaryLabel: 'EXPLORE COLLECTIONS',
          secondaryHref: '/shop?collection=bestsellers',
          mediaType: 'video',
          mediaUrl: HERO_DEFAULT_VIDEO_URL,
        },
        {
          id: 'k-lifestyle',
          tabLabel: '03. K-Lifestyle & Goods',
          badge: 'Modern Korean Daily Living',
          badgeSub: 'Hanguk Eco Trade',
          headlineLine1: 'ELEVATE YOUR',
          headlineHighlight: 'DAILY RITUALS',
          copy: 'Curated Korean wellness teas, iconic golden single-serve ramyun cookware, and botanical hand care crafted for modern daily living in Sri Lanka.',
          ctaLabel: 'SHOP LIFESTYLE & GOODS',
          ctaHref: '/category/k-lifestyle',
          secondaryLabel: 'EXPLORE COLLECTIONS',
          secondaryHref: '#collections',
          mediaType: 'video',
          mediaUrl: HERO_DEFAULT_VIDEO_URL,
        },
      ],
    },
  },
  {
    id: 'collections',
    sectionKey: 'collections',
    title: 'EXPLORE KOREAN COLLECTIONS',
    subtitle: 'The 4 Pillars of Korean Living',
    description:
      'Specialized direct trade curations focusing strictly on authenticated South Korean beauty labs, culinary heritage, and modern Seoul home daily care.',
    enabled: true,
    order: 2,
    status: 'published',
    config: {
      categorySlugs: ['k-beauty', 'k-food', 'k-lifestyle', 'k-goods'],
    },
  },
  {
    id: 'k-beauty',
    sectionKey: 'k-beauty',
    title: 'YOUR K-BEAUTY FAVOURITES',
    subtitle: 'Clinical Dermatological Regimes',
    description: 'Discover Korean skincare and beauty essentials from popular Korean brands.',
    enabled: true,
    order: 3,
    status: 'published',
    config: {
      ctaLabel: 'SHOP ALL K-BEAUTY',
      ctaHref: '/category/k-beauty',
      spotlightEyebrow: 'Seoul Clinical Partner',
      spotlightTitle: 'MEDICUBE CLINICAL LABS',
      spotlightDescription:
        "Direct authorized allocation of Korea's most viral pore-tightening panthenol and salmon PDRN DNA eye contour treatments.",
      spotlightBullets: [
        'Direct Temperature-Shielded Air Freight',
        '100% Genuine Seal Certification',
        'Dermatologist-Tested Daily Formulations',
      ],
      spotlightCtaLabel: 'Explore Medicube Regimes',
      spotlightCtaHref: '/brand/medicube',
      productIds: [
        'medicube-zero-pore-one-day-cream',
        'medicube-pdrn-pink-peptide-eye-cream',
        'medicube-zero-pore-pad-2',
        'medicube-red-succinic-acid-serum',
      ],
    },
  },
  {
    id: 'campaign-banner',
    sectionKey: 'campaign-banner',
    title: 'BEAUTY INSPIRED BY KOREA',
    subtitle: 'Direct Seoul-Colombo Supply Chain',
    description:
      'Every formula is directly air-freighted from verified manufacturers in Incheon and Seoul. Tested under strict customs standards to preserve formulation efficacy without heat exposure.',
    enabled: true,
    order: 4,
    status: 'published',
    config: {
      bannerBadge: '100% Genuine Seal',
      ctaLabel: 'Explore Authentic Skincare',
      ctaHref: '/category/k-beauty',
    },
  },
  {
    id: 'k-food',
    sectionKey: 'k-food',
    title: 'CRAVE SOMETHING KOREAN?',
    subtitle: 'Seoul Gourmet Pantry & Ramyun',
    description:
      'Explore authentic Korean flavours and popular favourites directly imported from South Korea.',
    enabled: true,
    order: 5,
    status: 'published',
    config: {
      ctaLabel: 'EXPLORE KOREAN FOOD',
      ctaHref: '/category/k-food',
      productIds: [
        'hotdak-carbo-creamy-stir-fry',
        'hotdak-original-spicy-chicken',
        'hotdak-cheese-stir-fry-150g',
        'ansung-noodle-soup-125g',
        'neoguri-spicy-seafood-120g',
        'shin-ramyun-stir-fry-cheese',
      ],
    },
  },
  {
    id: 'best-sellers',
    sectionKey: 'best-sellers',
    title: 'BEST-SELLING KOREAN PICKS',
    subtitle: 'Popular Authentic Korean Curations',
    description: 'Most popular authentic items across K-Beauty and K-Food in Sri Lanka.',
    enabled: true,
    order: 6,
    status: 'published',
    config: {
      productIds: [
        'medicube-zero-pore-one-day-cream',
        'medicube-pdrn-pink-peptide-eye-cream',
        'hotdak-carbo-creamy-stir-fry',
      ],
    },
  },
  {
    id: 'brands',
    sectionKey: 'brands',
    title: 'YOUR FAVOURITE KOREAN BRANDS',
    subtitle: 'Authorized Korean Trade Houses',
    description:
      'Curated direct from accredited Seoul laboratories and heritage Korean food creators to ensure guaranteed freshness.',
    enabled: true,
    order: 7,
    status: 'published',
    config: {
      brandSlugs: BRANDS.map((b) => b.slug),
    },
  },
  {
    id: 'k-lifestyle',
    sectionKey: 'k-lifestyle',
    title: 'BRING KOREAN STYLE INTO YOUR EVERYDAY',
    subtitle: 'K-Lifestyle & Daily Goods',
    description:
      'Curated Seoul home living, thermal drinkware, personal wellness, and daily fast-moving goods.',
    enabled: true,
    order: 8,
    status: 'published',
    config: {
      ctaLabel: 'BROWSE LIFESTYLE & GOODS',
      ctaHref: '/category/k-lifestyle',
      lifestyleCards: [
        {
          id: 'tea-rituals',
          eyebrow: 'Daily Wellness',
          title: 'Seoul Aroma & Calming Tea',
          description:
            'Organic roasted Korean barley teas (Boricha), botanical sleep mists, and calming home rituals.',
          priceLabel: 'From Rs. 2,400',
          ctaLabel: 'Explore Rituals',
          href: '/product/seoul-aroma-roasted-barley-tea-wellness-set',
          iconKey: 'leaf',
        },
        {
          id: 'daily-care',
          eyebrow: 'Korean FMCG Goods',
          title: 'Personal Hygiene & Daily Care',
          description:
            'Korean sanitizing gels, ultra-fine bamboo toothbrushes, and hydrating botanical hand elixirs.',
          priceLabel: 'From Rs. 850',
          ctaLabel: 'Explore Goods',
          href: '/product/korean-botanical-hand-hygiene-daily-care-kit',
          iconKey: 'handheart',
        },
        {
          id: 'ramyun-pot',
          eyebrow: 'Seoul Kitchen & Dining',
          title: 'Traditional Golden Ramyun Pots',
          description:
            'Direct imported authentic Korean lightweight single-serving pots with double handles.',
          priceLabel: 'From Rs. 3,200',
          ctaLabel: 'View Cookware',
          href: '/product/traditional-korean-golden-ramyun-pot-18cm',
          iconKey: 'flame',
        },
      ],
    },
  },
  {
    id: 'special-offers',
    sectionKey: 'special-offers',
    title: 'SPECIAL OFFERS & FLASH DEALS',
    subtitle: 'Limited Inbound Batch Allocation',
    description: 'Promotional allowances on authenticated direct Korean shipments.',
    enabled: true,
    order: 9,
    status: 'published',
    config: {
      countdownLabel: 'Deals Expire In:',
    },
  },
  {
    id: 'trust-benefits',
    sectionKey: 'trust-benefits',
    title: 'Brand Trust & Trade Benefits',
    subtitle: 'Hanguk Eco Trade Guarantee',
    description: 'Verified Korean import logistics and Matara Headquarters support.',
    enabled: true,
    order: 10,
    status: 'published',
    config: {
      trustCards: [
        {
          id: 'genuine',
          title: '100% Genuine Korean Products',
          description: 'Direct Incheon trade routes and verified customs documentation.',
          highlights: ['Korean Cosmetics', 'Korean Food Items', 'Korean Lifestyle Goods'],
          iconKey: 'shield',
        },
        {
          id: 'shielded',
          title: 'Temperature-Shielded',
          description: 'Protected air shipping preserving delicate skincare actives and ramyun noodles.',
          highlights: ['Packed 100% securely', 'No damage', 'Verified Quality Assurance'],
          iconKey: 'thermometer',
        },
        {
          id: 'delivery',
          title: 'Islandwide Delivery',
          description: 'Determined based on the weight of the products.',
          iconKey: 'truck',
        },
        {
          id: 'support',
          title: 'Matara Headquarters',
          description: `Direct care & dispatch team at Matara Headquarters on ${COMPANY_INFO.whatsappDisplay} & ${COMPANY_INFO.email}.`,
          iconKey: 'headphones',
        },
      ],
    },
  },
  {
    id: 'newsletter',
    sectionKey: 'newsletter',
    title: 'STAY IN THE LOOP',
    subtitle: 'Direct Inbound Bulletin',
    description:
      'Discover new Korean arrivals, spicy ramyun drops, seasonal restocks, and exclusive flash deals before anyone else in Sri Lanka.',
    enabled: true,
    order: 11,
    status: 'published',
    config: {},
  },
];

export const DEFAULT_NAVIGATION: NavigationConfig = {
  id: 'main',
  headerItems: [
    {
      id: 'k-beauty',
      label: 'K-Beauty',
      href: '/category/k-beauty',
      order: 1,
      visible: true,
      dropdownItems: [
        { id: 'kb-all', label: 'Shop All K-Beauty & Derma', href: '/category/k-beauty' },
        { id: 'kb-medicube', label: 'Medicube Clinical Series', href: '/brand/medicube' },
        { id: 'kb-cosrx', label: 'COSRX & Essence Lab', href: '/brand/cosrx' },
        { id: 'kb-anua', label: 'Anua Heartleaf Care', href: '/brand/anua' },
      ],
    },
    { id: 'k-food', label: 'K-Food', href: '/category/k-food', order: 2, visible: true },
    { id: 'k-lifestyle', label: 'K-Lifestyle', href: '/category/k-lifestyle', order: 3, visible: true },
    { id: 'k-goods', label: 'K-Goods', href: '/category/k-goods', order: 4, visible: true },
    { id: 'brands', label: 'Brands', href: '/#brands', order: 5, visible: true },
    { id: 'best-sellers', label: 'Best Sellers', href: '/shop?collection=bestsellers', order: 6, visible: true },
    { id: 'new-arrivals', label: 'New Arrivals', href: '/shop?collection=new', order: 7, visible: true },
    { id: 'special-offers', label: 'Special Offers', href: '/shop?collection=offers', order: 8, visible: true },
    { id: 'about', label: 'About Us', href: '/about', order: 9, visible: true },
    { id: 'contact', label: 'Contact', href: '/contact', order: 10, visible: true },
  ],
  footerGroups: [
    {
      id: 'categories',
      title: 'Categories',
      order: 1,
      visible: true,
      items: [
        { id: 'fc-beauty', label: 'K-Beauty & Skincare', href: '/category/k-beauty' },
        { id: 'fc-food', label: 'K-Food & Spicy Ramyun', href: '/category/k-food' },
        { id: 'fc-life', label: 'K-Lifestyle & Tea', href: '/category/k-lifestyle' },
        { id: 'fc-goods', label: 'K-Goods & Daily Care', href: '/category/k-goods' },
        { id: 'fc-medicube', label: 'Medicube Clinical Series', href: '/brand/medicube' },
        { id: 'fc-nongshim', label: 'Nongshim Classic Noodles', href: '/brand/nongshim' },
      ],
    },
    {
      id: 'customer-service',
      title: 'Customer Service',
      order: 2,
      visible: true,
      items: [
        { id: 'fcs-shop', label: 'Shop All Products', href: '/shop' },
        { id: 'fcs-about', label: 'About HI OPPA & HETL', href: '/about' },
        { id: 'fcs-shipping', label: 'Shipping & Delivery Guide', href: '/about#shipping-policy' },
        { id: 'fcs-returns', label: 'Returns & Authenticity Policy', href: '/about#return-policy' },
        { id: 'fcs-track', label: 'Track Your Order', href: '/track-order' },
        { id: 'fcs-contact', label: 'Contact Concierge Desk', href: '/contact' },
      ],
    },
  ],
};

export const DEFAULT_CONTACT_SETTINGS: ContactSettings = {
  id: 'main',
  whatsappNumber: COMPANY_INFO.whatsappNumber,
  whatsappDisplay: COMPANY_INFO.whatsappDisplay,
  companyHotline: COMPANY_INFO.companyHotline,
  koreanOwnerPhone: COMPANY_INFO.koreanOwnerPhone,
  primaryPhone: COMPANY_INFO.companyHotline,
  secondaryPhone: COMPANY_INFO.koreanOwnerPhone,
  contactNumbers: [
    {
      id: 'company-hotline',
      label: 'Company Hotline',
      number: COMPANY_INFO.companyHotline,
      type: 'phone',
      isPrimary: true,
    },
    {
      id: 'korean-owner',
      label: 'Korean Owner',
      number: COMPANY_INFO.koreanOwnerPhone,
      type: 'phone',
      isPrimary: false,
    },
    {
      id: 'whatsapp-line',
      label: 'WhatsApp',
      number: COMPANY_INFO.whatsappDisplay,
      type: 'whatsapp',
      isPrimary: false,
    },
  ],
  email: COMPANY_INFO.email,
  supportEmail: COMPANY_INFO.supportEmail,
  privacyEmail: COMPANY_INFO.privacyEmail,
  officeAddress: 'Matara Headquarters — Trade & Fulfillment Center',
  city: 'Matara',
  province: 'Southern Province',
  country: 'Sri Lanka',
  businessHours: COMPANY_INFO.hours,
  whatsappButtonLabel: 'Send Order via WhatsApp',
  contactButtonLabel: 'Send Inquiry',
  primaryBank: {
    bankName: BANK_TRANSFER_PLACEHOLDER.bankName,
    accountType: BANK_TRANSFER_PLACEHOLDER.accountType,
    accountName: BANK_TRANSFER_PLACEHOLDER.accountName,
    accountNumber: BANK_TRANSFER_PLACEHOLDER.accountNumber,
    branch: BANK_TRANSFER_PLACEHOLDER.branch,
  },
  secondaryBank: {
    bankName: BANK_TRANSFER_PLACEHOLDER.secondaryAccount.bankName,
    branch: BANK_TRANSFER_PLACEHOLDER.secondaryAccount.branch,
    accountHolder: BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountHolder,
    accountNumber: BANK_TRANSFER_PLACEHOLDER.secondaryAccount.accountNumber,
  },
  bankInstructions: BANK_TRANSFER_PLACEHOLDER.instructions,
};

export const DEFAULT_SOCIAL_LINKS: SocialLinkItem[] = SOCIAL_LINKS.map((s, idx) => ({
  id: s.id,
  platform: s.id,
  label: s.label,
  url: s.href,
  enabled: true,
  order: idx + 1,
}));

export const DEFAULT_POLICIES: WebsitePolicy[] = [
  {
    id: 'about-us',
    slug: 'about-us',
    title: 'About HI OPPA & Hanguk Eco Trade Lanka',
    summary: 'Connecting Sri Lanka directly to licensed Seoul laboratories and artisan Korean food producers.',
    content:
      'HI OPPA is the official Sri Lankan e-commerce destination operated by HANGUK ECO TRADE LANKA (PVT) LIMITED. Every K-Beauty formulation, spicy ramyun carton, and Seoul lifestyle curation is imported through licensed trade channels from Incheon and Seoul with batch seal traceability.',
    displayOrder: 1,
    status: 'published',
  },
  {
    id: 'shipping-policy',
    slug: 'shipping-policy',
    title: 'Shipping & Delivery Policy',
    summary: 'Islandwide express courier across all 25 Sri Lankan districts with weight-based pricing.',
    content:
      '- Islandwide Courier (All 25 Districts): Delivery fees are determined based on the weight of the products in your order.\n- Exact parcel weight is measured during dispatch packing, and the final delivery charge is confirmed via WhatsApp / order dispatch update.\n- Every parcel is packed in heat-insulated protective cartons for delicate clinical serums and authentic ramyun noodles.',
    displayOrder: 2,
    status: 'published',
  },
  {
    id: 'return-policy',
    slug: 'return-policy',
    title: 'Returns & Refund Policy',
    summary: '7-day unopened inspection & authenticity assurance.',
    content:
      '- Unopened, factory-sealed items may be inspected or returned within 7 days of delivery.\n- If any parcel arrives damaged in transit, please contact our Matara Headquarters support desk on WhatsApp (+94 77 084 7071) within 48 hours with photos for prompt resolution.',
    displayOrder: 3,
    status: 'published',
  },
  {
    id: 'privacy-policy',
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    summary: 'How Hanguk Eco Trade Lanka safeguards customer inquiry and order dispatch information.',
    content:
      'We collect only the delivery details you provide at checkout to dispatch orders via our official WhatsApp order desk and local Sri Lankan courier partners. For privacy requests, write to hioppa.lk@gmail.com.',
    displayOrder: 4,
    status: 'published',
  },
  {
    id: 'terms-and-conditions',
    slug: 'terms-and-conditions',
    title: 'Terms & Conditions',
    summary: 'Storefront ordering, LKR pricing, COD & bank transfer terms.',
    content:
      'All prices on HI OPPA are listed in Sri Lankan Rupees (LKR). Cash on Delivery (COD) and official HNB / BOC Bank Transfers are accepted for islandwide dispatch.',
    displayOrder: 5,
    status: 'published',
  },
  {
    id: 'authenticity-info',
    slug: 'authenticity-info',
    title: 'Authenticity & Batch Guarantee',
    summary: 'Verified Seoul factory seals & batch codes on every product.',
    content:
      'HANGUK ECO TRADE LANKA (PVT) LIMITED sources directly from authorized South Korean distributors and clinical skincare houses. Every skincare jar and tube retains original Korean lot codes.',
    displayOrder: 6,
    status: 'published',
  },
];

export const DEFAULT_FOOTER_SETTINGS: FooterSettings = {
  id: 'main',
  footerLogoUrl: ASSETS.hiOppaLogo,
  hetlLogoUrl: ASSETS.hetlLogo,
  companyDescription:
    "Sri Lanka's trusted destination for authentic Korean beauty, spicy ramyun, healthy food, and modern Seoul lifestyle essentials.",
  legalEntity: COMPANY_INFO.legalEntity,
  registrationNo: COMPANY_INFO.registrationNo,
  copyrightText: `© 2026 HI OPPA • ${COMPANY_INFO.legalEntity}. All rights reserved.`,
  paymentBadges: ['Cash on Delivery (COD)', 'Bank Transfer', '100% Authentic Seal'],
  showCompanySection: true,
  showSocialSection: true,
  showNewsletterPrompt: true,
};

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  id: 'main',
  websiteName: 'HI OPPA',
  logoUrl: ASSETS.hiOppaLogo,
  hetlLogoUrl: ASSETS.hetlLogo,
  faviconUrl: ASSETS.hiOppaLogo,
  announcementEnabled: true,
  announcementText: '• Direct Seoul-to-Colombo Air Freight • Authentic Korean K-Beauty & K-Food',
  currencyCode: 'LKR',
  currencySymbol: 'Rs.',
  sitePublished: true,
  maintenanceMessage:
    'HI OPPA storefront is temporarily paused for catalog maintenance. Message us on WhatsApp (+94 77 084 7071) for urgent orders.',
  newsletterHeading: 'STAY IN THE LOOP',
  newsletterDescription:
    'Discover new Korean arrivals, spicy ramyun drops, seasonal restocks, and exclusive flash deals before anyone else in Sri Lanka.',
  standardShippingFeeLkr: 0,
  outstationShippingFeeLkr: 0,
  weightBasedDeliveryNote:
    'Islandwide delivery fees are determined based on the weight of the products and confirmed upon parcel weighing & dispatch.',
  gaMeasurementId: '',
  holidaySnowEnabled: true,
  holidaySnowIntensity: 45,
  holidaySnowSpeed: 1,
};

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  id: 'main',
  defaultMetaTitle: 'HI OPPA | Authentic Korean Products, K-Beauty & K-Food in Sri Lanka',
  defaultMetaDescription:
    'Shop authentic Korean skincare, K-Beauty clinical serums, spicy ramyun, and Seoul lifestyle goods delivered across Sri Lanka by Hanguk Eco Trade Lanka (Pvt) Limited.',
  defaultOgImageUrl: ASSETS.hiOppaLogo,
  keywords: 'HI OPPA, Korean skincare Sri Lanka, K-Beauty Sri Lanka, Medicube, Nongshim, Hotdak, K-Food',
  pageOverrides: {
    home: {
      title: 'HI OPPA | Authentic Korean Products, K-Beauty & K-Food in Sri Lanka',
      description:
        'Direct Seoul-to-Colombo Korean skincare, spicy ramyun, and lifestyle essentials delivered islandwide.',
    },
    shop: {
      title: 'Shop All Korean Products | HI OPPA Sri Lanka',
      description:
        'Browse authentic Korean beauty, clinical serums, ramyun noodles, and Seoul lifestyle items in Sri Lanka.',
    },
    about: {
      title: 'About HI OPPA | HANGUK ECO TRADE LANKA (PVT) LIMITED',
      description:
        'Direct Korean-to-Sri Lankan trade standards, authenticity verification, shipping, and refund policies.',
    },
    contact: {
      title: 'Contact HI OPPA Matara Headquarters',
      description:
        'Reach HI OPPA Matara Headquarters on WhatsApp (+94 77 084 7071) or hioppa.lk@gmail.com for product inquiries and wholesale support.',
    },
  },
};

export const DEFAULT_MEDIA_ITEMS: MediaItem[] = [
  {
    id: 'asset-hi-oppa-logo',
    name: 'HI OPPA Main Logo',
    altText: 'HI OPPA Official Brand Logo',
    url: ASSETS.hiOppaLogo,
    mediaType: 'logo',
  },
  {
    id: 'asset-hetl-logo',
    name: 'Hanguk Eco Trade Lanka Gold Logo',
    altText: 'HANGUK ECO TRADE LANKA (PVT) LIMITED',
    url: ASSETS.hetlLogo,
    mediaType: 'logo',
  },
  {
    id: 'asset-medicube-zero-pore',
    name: 'Medicube Zero Pore One Day Cream 50ml',
    altText: 'Medicube Zero Pore One Day Cream',
    url: ASSETS.medicubeZeroPoreCream,
    mediaType: 'product',
  },
  {
    id: 'asset-medicube-pdrn-eye',
    name: 'Medicube PDRN Pink Peptide Eye Cream 30ml',
    altText: 'Medicube PDRN Pink Peptide Eye Cream',
    url: ASSETS.medicubePdrnEyeCream,
    mediaType: 'product',
  },
  {
    id: 'asset-hotdak-carbo',
    name: 'Hotdak Carbo Creamy Stir-Fry Ramen',
    altText: 'Hotdak Carbo Ramen',
    url: ASSETS.hotdakCarbo,
    mediaType: 'product',
  },
  {
    id: 'asset-hotdak-original',
    name: 'Hotdak Original Spicy Chicken Ramen',
    altText: 'Hotdak Original Ramen',
    url: ASSETS.hotdakOriginal,
    mediaType: 'product',
  },
  {
    id: 'asset-hotdak-cheese',
    name: 'Hotdak Cheese Stir-Fry Ramen',
    altText: 'Hotdak Cheese Ramen',
    url: ASSETS.hotdakCheese,
    mediaType: 'product',
  },
  {
    id: 'asset-shin-ramyun-cheese',
    name: 'Shin Ramyun Stir Fry Cheese',
    altText: 'Nongshim Shin Ramyun Stir Fry Cheese',
    url: ASSETS.shinRamyunCheese,
    mediaType: 'product',
  },
  {
    id: 'asset-neoguri-seafood',
    name: 'Neoguri Spicy Seafood Noodles',
    altText: 'Nongshim Neoguri Spicy Seafood',
    url: ASSETS.neoguriSeafood,
    mediaType: 'product',
  },
  {
    id: 'asset-ansung-soup',
    name: 'Ansungtangmyun Noodle Soup',
    altText: 'Nongshim Ansungtangmyun',
    url: ASSETS.ansungSoup,
    mediaType: 'product',
  },
  {
    id: 'asset-hero-video',
    name: 'HI OPPA Hero Campaign Video',
    altText: 'HI OPPA Seoul Direct Campaign Video',
    url: HERO_DEFAULT_VIDEO_URL,
    mediaType: 'video',
  },
];
