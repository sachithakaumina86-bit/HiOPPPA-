export type MainCategorySlug = 'k-beauty' | 'k-food' | 'k-lifestyle' | 'k-goods' | (string & {});

export type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'preorder';

export type CmsStatus = 'draft' | 'published' | 'archived';

export type PaymentMethod = 'cod' | 'bank_transfer';

export type PaymentStatus = 'pending' | 'cash_on_delivery' | 'awaiting_transfer';

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export interface ProductVariant {
  id: string;
  label: string;
  priceLkr: number;
  originalPriceLkr?: number;
  stockQuantity: number;
  badgeText?: string;
}

export interface ProductSpecification {
  label: string;
  value: string;
}

export interface GalleryImageMeta {
  url: string;
  altText?: string;
  isMain?: boolean;
}

export interface ClinicalMetric {
  label: string;
  value: string;
  percent: number;
}

export interface ProductReview {
  id: string;
  author: string;
  location: string;
  rating: number;
  title: string;
  comment: string;
  purchasedVariant: string;
  isSampleReview: boolean;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  brand: string;
  brandSlug: string;
  mainCategory: MainCategorySlug;
  mainCategoryLabel: string;
  subcategory: string;
  shortDescription: string;
  description: string;
  benefits: string[];
  specifications?: ProductSpecification[];
  usageSteps: { step: number; title: string; detail: string }[];
  keyIngredients: { name: string; role: string }[];
  inciFormula?: string;
  clinicalMetrics?: ClinicalMetric[];
  clinicalNote?: string;
  priceLkr: number;
  originalPriceLkr?: number;
  badge?: string;
  originTag: string;
  stockQuantity: number;
  availabilityStatus: AvailabilityStatus;
  rating: number;
  reviewCount: number;
  soldCountLabel?: string;
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isSpecialOffer?: boolean;
  isNewArrival?: boolean;
  isSampleData: boolean;
  image?: string;
  gallery?: string[];
  galleryMeta?: GalleryImageMeta[];
  lotCode: string;
  packSummary: string;
  collectionSlugs?: string[];
  variants: ProductVariant[];
  companionProductId?: string;
  sampleReviews: ProductReview[];
  seoTitle?: string;
  seoDescription?: string;
  status?: CmsStatus;
  displayOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CategoryMeta {
  id?: string;
  slug: MainCategorySlug;
  name: string;
  subtitle: string;
  description: string;
  itemCountLabel: string;
  ctaLabel: string;
  image?: string;
  parentSlug?: string;
  subcategories?: string[];
  displayOrder?: number;
  enabled?: boolean;
  showOnHomepage?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  status?: CmsStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface BrandMeta {
  id?: string;
  slug: string;
  name: string;
  tagline: string;
  specialty: string;
  description: string;
  countryOrigin: string;
  primaryCategory: MainCategorySlug;
  logoImage?: string;
  coverImage?: string;
  featured?: boolean;
  enabled?: boolean;
  displayOrder?: number;
  seoTitle?: string;
  seoDescription?: string;
  status?: CmsStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CmsCollection {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  description: string;
  image?: string;
  coverImage?: string;
  productIds: string[];
  featured: boolean;
  displayOrder: number;
  seoTitle?: string;
  seoDescription?: string;
  status: CmsStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CmsOffer {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  description?: string;
  badgeText?: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  targetType: 'products' | 'categories' | 'brands';
  targetIds: string[];
  startDate: string;
  endDate: string;
  bannerImage?: string;
  showOnHomepage: boolean;
  active: boolean;
  status: CmsStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface HeroSlideConfig {
  id: string;
  tabLabel: string;
  badge: string;
  badgeSub: string;
  headlineLine1: string;
  headlineHighlight: string;
  copy: string;
  ctaLabel: string;
  ctaHref: string;
  secondaryLabel?: string;
  secondaryHref: string;
  mediaType?: 'video' | 'image';
  mediaUrl?: string;
}

export interface LifestyleHighlightCard {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  priceLabel: string;
  ctaLabel: string;
  href: string;
  iconKey: 'leaf' | 'handheart' | 'flame' | 'sparkles';
}

export interface TrustBenefitCard {
  id: string;
  title: string;
  description: string;
  iconKey: 'shield' | 'thermometer' | 'truck' | 'headphones';
}

export type HomepageSectionKey =
  | 'hero'
  | 'collections'
  | 'k-beauty'
  | 'campaign-banner'
  | 'k-food'
  | 'best-sellers'
  | 'brands'
  | 'k-lifestyle'
  | 'special-offers'
  | 'trust-benefits'
  | 'newsletter';

export interface HomepageSection {
  id: string;
  sectionKey: HomepageSectionKey | string;
  title: string;
  subtitle?: string;
  description?: string;
  enabled: boolean;
  order: number;
  status: CmsStatus;
  config: {
    videoUrl?: string;
    heroImageUrl?: string;
    slides?: HeroSlideConfig[];
    ctaLabel?: string;
    ctaHref?: string;
    secondaryCtaLabel?: string;
    secondaryCtaHref?: string;
    spotlightEyebrow?: string;
    spotlightTitle?: string;
    spotlightDescription?: string;
    spotlightBullets?: string[];
    spotlightCtaLabel?: string;
    spotlightCtaHref?: string;
    bannerEyebrow?: string;
    bannerBadge?: string;
    productIds?: string[];
    categorySlugs?: string[];
    brandSlugs?: string[];
    collectionIds?: string[];
    lifestyleCards?: LifestyleHighlightCard[];
    trustCards?: TrustBenefitCard[];
    countdownLabel?: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface NavDropdownItem {
  id: string;
  label: string;
  href: string;
}

export interface HeaderNavItem {
  id: string;
  label: string;
  href: string;
  order: number;
  visible: boolean;
  dropdownItems?: NavDropdownItem[];
}

export interface FooterNavGroup {
  id: string;
  title: string;
  order: number;
  visible: boolean;
  items: NavDropdownItem[];
}

export interface NavigationConfig {
  id: string;
  headerItems: HeaderNavItem[];
  footerGroups: FooterNavGroup[];
  updatedAt?: string;
}

export interface BankAccountInfo {
  bankName: string;
  accountType?: string;
  accountName: string;
  accountNumber: string;
  branch: string;
}

export interface ContactNumberEntry {
  id: string;
  label: string;
  number: string;
  type: 'phone' | 'whatsapp' | 'both';
  isPrimary?: boolean;
}

export interface ContactSettings {
  id: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  companyHotline?: string;
  koreanOwnerPhone?: string;
  primaryPhone?: string;
  secondaryPhone?: string;
  contactNumbers?: ContactNumberEntry[];
  email: string;
  supportEmail: string;
  privacyEmail: string;
  officeAddress: string;
  city: string;
  province: string;
  country: string;
  businessHours: string;
  whatsappButtonLabel: string;
  contactButtonLabel: string;
  primaryBank: BankAccountInfo;
  secondaryBank: {
    bankName: string;
    branch: string;
    accountHolder: string;
    accountNumber: string;
  };
  bankInstructions: string;
  updatedAt?: string;
}

export interface SocialLinkItem {
  id: string;
  platform: 'facebook' | 'instagram' | 'tiktok' | 'youtube' | 'other';
  label: string;
  url: string;
  enabled: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebsitePolicy {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  content: string;
  displayOrder: number;
  status: CmsStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface FooterSettings {
  id: string;
  footerLogoUrl?: string;
  hetlLogoUrl?: string;
  companyDescription: string;
  legalEntity: string;
  registrationNo: string;
  copyrightText: string;
  paymentBadges: string[];
  showCompanySection: boolean;
  showSocialSection: boolean;
  showNewsletterPrompt: boolean;
  updatedAt?: string;
}

export interface MediaItem {
  id: string;
  name: string;
  altText: string;
  url: string;
  storagePath?: string;
  mediaType: 'product' | 'category' | 'brand' | 'collection' | 'banner' | 'logo' | 'video' | 'other';
  contentType?: string;
  sizeBytes?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebsiteSettings {
  id: string;
  websiteName: string;
  logoUrl: string;
  hetlLogoUrl?: string;
  faviconUrl?: string;
  announcementEnabled: boolean;
  announcementText: string;
  currencyCode: string;
  currencySymbol: string;
  sitePublished: boolean;
  maintenanceMessage?: string;
  newsletterHeading?: string;
  newsletterDescription?: string;
  standardShippingFeeLkr?: number;
  outstationShippingFeeLkr?: number;
  gaMeasurementId?: string;
  catalogInitialized?: boolean;
  holidaySnowEnabled?: boolean;
  holidaySnowIntensity?: number;
  holidaySnowSpeed?: number;
  updatedAt?: string;
}

export interface SeoPageOverride {
  title: string;
  description: string;
}

export interface SeoSettings {
  id: string;
  defaultMetaTitle: string;
  defaultMetaDescription: string;
  defaultOgImageUrl?: string;
  keywords?: string;
  pageOverrides?: Record<string, SeoPageOverride>;
  updatedAt?: string;
}

export type WorkspaceRole = 'owner' | 'director';

export interface WorkspaceAccessConfig {
  id: 'director';
  role: 'director';
  email: string;
  displayName: string;
  active: boolean;
  updatedAt?: string;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName?: string;
  role: WorkspaceRole;
  active: boolean;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ActivityLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: string;
}

export interface CartItem {
  id: string;
  productId: string;
  variantId: string;
  quantity: number;
  updatedAt?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  customerId: string;
  productId: string;
  productName: string;
  variantLabel: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderRecord {
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  district: string;
  city: string;
  addressLine: string;
  postalCode?: string;
  deliveryNotes?: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
}
