export type MainCategorySlug = 'k-beauty' | 'k-food' | 'k-lifestyle' | 'k-goods' | (string & {});

export type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'preorder';

export type CmsStatus = 'draft' | 'published' | 'archived';

export type PaymentMethod = 'cod' | 'bank_transfer';

export type PaymentStatus = 'pending' | 'cash_on_delivery' | 'awaiting_transfer';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'ready_for_dispatch'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface ProductVariantAttribute {
  name: string;
  value: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  sku?: string;
  priceLkr: number;
  originalPriceLkr?: number;
  stockQuantity: number;
  badgeText?: string;
  active?: boolean;
  attributes?: ProductVariantAttribute[];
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
  barcode?: string;
  name: string;
  brand: string;
  brandSlug: string;
  mainCategory: MainCategorySlug;
  mainCategoryLabel: string;
  subcategory: string;
  shortDescription: string;
  description: string;
  howToUse?: string;
  keyIngredientsText?: string;
  ingredientScience?: string;
  importedIngredients?: string;
  shippingInformation?: string;
  importantInformation?: string;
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
  skinTypes?: string[];
  skinConcerns?: string[];
  variationsEnabled?: boolean;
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
  highlights?: string[];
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
  weightBasedDeliveryNote?: string;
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

export type PricingType = 'retail' | 'wholesale' | 'bulk' | 'special' | 'special_quotation';

export type PricingRequestMode = 'auto' | PricingType;

export type CustomerClassification = 'retail' | 'wholesale';

export interface BulkPriceTier {
  id: string;
  label?: string;
  minQty: number;
  maxQty: number | null;
  unitPriceLkr: number;
}

export interface VariantPricingOverride {
  wholesaleEnabled?: boolean;
  wholesalePriceLkr?: number;
  wholesaleMinQty?: number;
  bulkEnabled?: boolean;
  bulkTiers?: BulkPriceTier[];
  specialPriceEnabled?: boolean;
  specialPriceLkr?: number;
  specialPriceStartDate?: string;
  specialPriceEndDate?: string;
  specialPriceLabel?: string;
  quotationEnabled?: boolean;
  quotationPriceLkr?: number;
  quotationNotes?: string;
}

export interface ProductPricingConfig {
  id: string; // matches Product.id
  productId: string;
  productSku: string;
  productName: string;
  wholesaleEnabled: boolean;
  wholesalePriceLkr: number;
  wholesaleMinQty: number;
  bulkEnabled: boolean;
  bulkTiers: BulkPriceTier[];
  specialPriceEnabled?: boolean;
  specialPriceLkr?: number;
  specialPriceStartDate?: string;
  specialPriceEndDate?: string;
  specialPriceLabel?: string;
  quotationEnabled?: boolean;
  quotationPriceLkr?: number;
  quotationNotes?: string;
  variantOverrides?: Record<string, VariantPricingOverride>;
  notes?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SpecialQuotationPrice {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  variantId?: string;
  variantLabel?: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  arrangementLabel: string;
  unitPriceLkr: number;
  minQty: number;
  validFrom?: string;
  validUntil?: string;
  active: boolean;
  notes?: string;
  createdByUid?: string;
  createdByEmail?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  customerId: string;
  productId: string;
  sku?: string;
  productName: string;
  variantId?: string;
  variantLabel: string;
  variantAttributes?: ProductVariantAttribute[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  pricingType?: PricingType;
  pricingTierLabel?: string;
  specialQuotationId?: string;
  eligibilityRef?: string;
  eligibilityReason?: string;
  customNegotiatedPrice?: boolean;
  listUnitPriceLkr?: number;
  discountAppliedLkr?: number;
}

export interface OrderRecord {
  id?: string;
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
  couponCode?: string;
  source?: 'website' | 'manual' | 'whatsapp';
  stockDeducted?: boolean;
  internalNotes?: string;
  assignedToUid?: string;
  assignedToName?: string;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
}

export type DirectorModuleKey =
  | 'dashboard'
  | 'orders'
  | 'inventory'
  | 'packagingMaterials'
  | 'suppliers'
  | 'purchaseOrders'
  | 'customers'
  | 'products'
  | 'pricing'
  | 'categories'
  | 'brands'
  | 'collections'
  | 'offers'
  | 'returns'
  | 'coupons'
  | 'reports'
  | 'notifications'
  | 'finance'
  | 'expenses'
  | 'walkInSales'
  | 'invoices'
  | 'promotionalCampaigns'
  | 'newsletterSubscribers'
  | 'users'
  | 'businessSettings'
  | 'auditLogs'
  | 'dataProtection'
  | 'landedCosts'
  | 'courierTracking';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

export interface ModulePermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve?: boolean;
  export?: boolean;
}

export type DirectorPermissions = Record<DirectorModuleKey, ModulePermissionSet>;

export interface DirectorProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'director';
  active: boolean;
  phone?: string;
  department?: string;
  notes?: string;
  permissions: DirectorPermissions;
  createdByUid: string;
  createdByEmail: string;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryItem {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brand?: string;
  category?: string;
  currentStock: number;
  reservedStock: number;
  reorderLevel: number;
  unitCostLkr: number;
  variantCosts?: Record<string, number>;
  sellingPriceLkr: number;
  warehouseLocation: string;
  batchCode?: string;
  expiryDate?: string;
  supplierId?: string;
  supplierName?: string;
  status: 'healthy' | 'low_stock' | 'out_of_stock';
  updatedAt?: string;
  createdAt?: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  movementType: 'stock_in' | 'stock_out' | 'adjustment' | 'order_deduction' | 'return_restock';
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceId?: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: string;
}

export interface SupplierRecord {
  id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  country: string;
  categorySpecialty: string;
  leadTimeDays: number;
  paymentTerms: string;
  status: 'active' | 'paused';
  notes?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archiveReason?: string;
  originalStatus?: string;
  lastUpdatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  sku: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitCostLkr: number;
  lineTotalLkr: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: 'draft' | 'ordered' | 'partially_received' | 'received' | 'cancelled';
  expectedArrivalDate?: string;
  actualArrivalDate?: string;
  freightMethod: 'air_freight' | 'sea_freight' | 'local';
  subtotalLkr: number;
  shippingCostLkr: number;
  totalLkr: number;
  notes?: string;
  items: PurchaseOrderItem[];
  createdByUid: string;
  createdByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  normalizedMobile?: string;
  district: string;
  city: string;
  addressLine?: string;
  totalOrders: number;
  totalSpentLkr: number;
  walkInOrders?: number;
  walkInSpentLkr?: number;
  outstandingBalanceLkr?: number;
  customerSource?: 'website' | 'walk_in' | 'omnichannel';
  customerClassification?: CustomerClassification;
  loyaltyTier: 'standard' | 'silver' | 'vip';
  notes?: string;
  lastOrderAt?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archiveReason?: string;
  originalStatus?: string;
  lastUpdatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type WalkInPaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'other';

export type WalkInPaymentStatus = 'paid' | 'partially_paid' | 'unpaid';

export interface WalkInSaleItem {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brand?: string;
  category?: string;
  image?: string;
  variantId?: string;
  variantLabel: string;
  variantAttributes?: ProductVariantAttribute[];
  unitPriceLkr: number;
  listUnitPriceLkr: number;
  quantity: number;
  lineTotalLkr: number;
  pricingType?: PricingType;
  pricingTierLabel?: string;
  specialQuotationId?: string;
  eligibilityReason?: string;
  customNegotiatedPrice?: boolean;
  discountAppliedLkr?: number;
}

export interface WalkInPaymentLogEntry {
  id: string;
  amountLkr: number;
  paymentMethod: WalkInPaymentMethod;
  referenceNumber?: string;
  notes?: string;
  recordedByEmail: string;
  recordedAt: string;
}

export interface WalkInSaleRecord {
  id?: string;
  saleId: string;
  channel: 'walk_in_office';
  customerType: 'registered' | 'guest';
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  subtotalLkr: number;
  discountLkr: number;
  finalPayableLkr: number;
  amountPaidLkr: number;
  cashTenderedLkr?: number;
  changeDueLkr?: number;
  outstandingBalanceLkr: number;
  paymentMethod: WalkInPaymentMethod;
  paymentStatus: WalkInPaymentStatus;
  paymentReference?: string;
  paymentNotes?: string;
  paymentHistory?: WalkInPaymentLogEntry[];
  saleStatus: 'completed' | 'voided';
  itemCount: number;
  stockDeducted: boolean;
  items: WalkInSaleItem[];
  recordedByUid: string;
  recordedByEmail: string;
  saleDate: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SalesTransaction {
  id: string;
  orderId: string;
  customerName: string;
  amountLkr: number;
  paymentMethod: PaymentMethod | 'card' | 'cash' | 'other';
  paymentStatus: 'paid' | 'partially_paid' | 'unpaid' | 'pending' | 'refunded';
  channel?: 'website' | 'manual' | 'whatsapp' | 'walk_in_office';
  transactionDate: string;
  referenceCode?: string;
  recordedByEmail?: string;
  createdAt?: string;
}

export type ExpensePaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'cheque' | 'other';

export type ExpensePaymentStatus = 'paid' | 'partially_paid' | 'unpaid';

export type ExpenseCostScope = 'operating_overhead' | 'landed_import';

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';

export interface ExpenseCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description?: string;
  active: boolean;
  isDefault: boolean;
  displayOrder: number;
  createdByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpensePaymentRecord {
  id: string;
  expenseId: string;
  expenseNumber?: string;
  expenseTitle: string;
  amountLkr: number;
  paymentMethod: ExpensePaymentMethod;
  paymentDate: string;
  referenceNumber?: string;
  notes?: string;
  idempotencyKey?: string;
  recordedByUid: string;
  recordedByEmail: string;
  createdAt?: string;
}

export interface ExpenseAttachmentRecord {
  id: string;
  expenseId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl?: string;
  uploadedByUid: string;
  uploadedByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RecurringExpenseConfig {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  vendor?: string;
  description?: string;
  baseAmountLkr: number;
  amountLkr: number;
  costScope?: ExpenseCostScope;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  lastGeneratedDate?: string;
  active: boolean;
  notes?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseRecord {
  id: string;
  expenseNumber?: string;
  title: string;
  category: string;
  categoryId?: string;
  categoryName?: string;
  description?: string;
  baseAmountLkr?: number;
  additionalChargesLkr?: number;
  taxLkr?: number;
  discountLkr?: number;
  finalAmountLkr?: number;
  amountLkr: number;
  vendor: string;
  referenceNumber?: string;
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod;
  paymentStatus?: ExpensePaymentStatus;
  amountPaidLkr?: number;
  outstandingBalanceLkr?: number;
  paymentDate?: string;
  paymentReference?: string;
  paymentNotes?: string;
  attachmentCount?: number;
  recurringConfigId?: string;
  recurringDueDate?: string;
  costScope?: ExpenseCostScope;
  notes?: string;
  recordedByUid: string;
  recordedByEmail: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaymentRecord {
  id: string;
  orderId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  receiptNumber?: string;
  customerId?: string;
  customerName?: string;
  direction: 'inbound' | 'outbound';
  method: PaymentMethod | 'card' | 'cash' | 'online_payment' | 'other';
  amountLkr: number;
  status: 'verified' | 'pending' | 'failed' | 'refunded';
  referenceNumber: string;
  paymentDate?: string;
  notes?: string;
  verifiedByEmail?: string;
  recordedByUid?: string;
  recordedByEmail?: string;
  idempotencyKey?: string;
  reversalReason?: string;
  reversedAt?: string;
  reversedByUid?: string;
  reversedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReturnRecord {
  id: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  productId: string;
  sku?: string;
  productName: string;
  variantId?: string;
  variantLabel?: string;
  quantity: number;
  refundAmountLkr: number;
  reason: string;
  restockInventory: boolean;
  status: 'requested' | 'approved' | 'rejected' | 'refunded';
  operationalRecommendation?: 'approve_return' | 'reject_return' | 'restock_only' | 'needs_inspection';
  operationalNotes?: string;
  resolutionNotes?: string;
  handledByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ContentChangeRequest {
  id: string;
  requestType: 'product_update' | 'new_product' | 'promotion_request' | 'website_content';
  targetEntityId?: string;
  title: string;
  summary: string;
  proposedChanges: string;
  status: 'pending_owner_approval' | 'approved' | 'rejected';
  ownerReviewNote?: string;
  requestedByUid: string;
  requestedByEmail: string;
  requestedByName: string;
  reviewedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CouponRecord {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderLkr: number;
  usageLimit: number;
  usedCount: number;
  validFrom: string;
  validUntil: string;
  active: boolean;
  archived?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  category: 'order' | 'stock' | 'return' | 'purchase' | 'payment' | 'security' | 'system';
  severity: 'info' | 'warning' | 'critical';
  targetRole: 'all' | 'owner' | 'director';
  read: boolean;
  linkHref?: string;
  createdAt?: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: WorkspaceRole;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  previousValues?: string;
  updatedValues?: string;
  createdAt?: string;
}

export interface BusinessSettings {
  id: 'main';
  companyName: string;
  registrationNumber: string;
  taxId?: string;
  headquartersAddress: string;
  warehouseAddress: string;
  defaultCurrency: string;
  lowStockThreshold: number;
  autoDeductStockOnOrder: boolean;
  requireReturnApproval: boolean;
  enableLowStockAlerts?: boolean;
  autoConfirmManualOrders?: boolean;
  defaultOrderDispatchSlaHours?: number;
  notifyOnNewOrder?: boolean;
  notifyOnLowStock?: boolean;
  notifyOnPendingPurchase?: boolean;
  notifyOnPendingPayment?: boolean;
  defaultDateRangePreset?: 'today' | 'last_7_days' | 'last_30_days' | 'this_month' | 'all';
  defaultChartGranularity?: 'daily' | 'weekly' | 'monthly';
  fiscalYearStartMonth: number;
  standardShippingLkr: number;
  outstationShippingLkr: number;
  invoicePrefix?: string;
  defaultTaxRatePercent?: number;
  defaultPaymentTerms?: string;
  defaultInvoiceNotes?: string;
  defaultInvoiceTerms?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'sent'
  | 'partially_paid'
  | 'paid'
  | 'cancelled';

export type InvoiceItemType = 'erp_product' | 'manual_item';

export type InvoiceCustomerSource =
  | 'Facebook'
  | 'Instagram'
  | 'YouTube'
  | 'WhatsApp'
  | 'OMS';

export interface InvoiceItemRecord {
  id: string;
  itemType: InvoiceItemType;
  productId?: string;
  sku?: string;
  title: string;
  description?: string;
  variantId?: string;
  variantLabel?: string;
  variantAttributes?: ProductVariantAttribute[];
  unitPriceLkr: number;
  quantity: number;
  lineDiscountLkr: number;
  lineTotalLkr: number;
  pricingType?: PricingType;
  pricingTierLabel?: string;
  specialQuotationId?: string;
  eligibilityReason?: string;
  customNegotiatedPrice?: boolean;
}

export interface InvoiceCustomerSnapshot {
  customerId?: string;
  customerType: 'registered' | 'manual';
  name: string;
  companyName?: string;
  phone: string;
  email?: string;
  addressLine?: string;
  city?: string;
  district?: string;
  taxId?: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  isDraftNumber: boolean;
  sequenceNumber?: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency: string;
  referenceCode?: string;
  linkedOrderId?: string;
  linkedWalkInSaleId?: string;
  customerSource?: InvoiceCustomerSource;
  customerId?: string;
  customerSnapshot: InvoiceCustomerSnapshot;
  items: InvoiceItemRecord[];
  itemCount: number;
  subtotalLkr: number;
  lineDiscountTotalLkr: number;
  invoiceDiscountType: 'fixed' | 'percentage';
  invoiceDiscountValue: number;
  invoiceDiscountAmountLkr: number;
  taxRatePercent: number;
  taxAmountLkr: number;
  additionalChargeLkr: number;
  grandTotalLkr: number;
  amountPaidLkr?: number;
  outstandingBalanceLkr?: number;
  paymentCount?: number;
  lastPaymentAt?: string;
  sentAt?: string;
  sentByUid?: string;
  sentByEmail?: string;
  cancelledAt?: string;
  cancelledByUid?: string;
  cancelledByEmail?: string;
  cancellationReason?: string;
  notes?: string;
  termsAndConditions?: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: WorkspaceRole;
  updatedByUid?: string;
  updatedByEmail?: string;
  issuedAt?: string;
  issuedByUid?: string;
  issuedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InvoiceSequenceCounter {
  id: 'main';
  prefix: string;
  lastSequence: number;
  lastInvoiceId: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt?: string;
}

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  source: string;
  subscribedAt?: string;
}

export type PromotionalCampaignStatus = 'draft' | 'active' | 'paused' | 'deactivated';

export interface PromotionalCampaign {
  id: string;
  title: string;
  description: string;
  status: PromotionalCampaignStatus;
  countdownEnabled: boolean;
  startAt: string;
  endAt: string;
  ctaLabel?: string;
  ctaHref?: string;
  priority: number;
  createdAt?: string;
  updatedAt?: string;
}

export type PackagingUnit =
  | 'pieces'
  | 'packs'
  | 'rolls'
  | 'boxes'
  | 'sets'
  | 'kg'
  | 'grams'
  | 'metres';

export type PackagingMaterialStatus = 'active' | 'inactive';

export type PackagingAdjustmentType =
  | 'increase_adjustment'
  | 'decrease_adjustment'
  | 'physical_count_correction'
  | 'damaged_material'
  | 'expired_unusable'
  | 'other_adjustment';

export type PackagingMovementType =
  | 'opening_stock'
  | 'stock_receive'
  | PackagingAdjustmentType
  | 'order_packaging_consumption'
  | 'pos_packaging_consumption'
  | 'packaging_consumption_reversal';

export type PackagingMovementSourceType =
  | 'material_opening'
  | 'stock_receiving'
  | 'stock_adjustment'
  | 'website_order'
  | 'manual_order'
  | 'walkin_pos_sale'
  | 'consumption_reversal';

export interface PackagingCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description?: string;
  active: boolean;
  isDefault: boolean;
  displayOrder: number;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PackagingMaterialRecord {
  id: string;
  sku: string;
  normalizedSku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  description?: string;
  unit: PackagingUnit;
  openingStock: number;
  currentStock: number;
  minimumStock: number;
  reorderLevel: number;
  targetMaxStock?: number;
  unitCostLkr: number;
  totalInventoryValueLkr: number;
  valuationMethod: 'weighted_average';
  supplierId?: string;
  supplierName?: string;
  storageLocation: string;
  notes?: string;
  status: PackagingMaterialStatus;
  lastReversalId?: string;
  lastReversalMovementId?: string;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PackagingMovementRecord {
  id: string;
  movementNumber: string;
  materialId: string;
  materialSkuSnapshot: string;
  materialNameSnapshot: string;
  unitSnapshot: PackagingUnit;
  categoryIdSnapshot: string;
  movementType: PackagingMovementType;
  quantityIn: number;
  quantityOut: number;
  previousBalance: number;
  newBalance: number;
  unitCostLkr: number;
  totalValueLkr: number;
  referenceNumber?: string;
  sourceType: PackagingMovementSourceType;
  sourceRecordId: string;
  supplierId?: string;
  supplierName?: string;
  storageLocation?: string;
  transactionDate: string;
  reason: string;
  notes?: string;
  idempotencyKey?: string;
  performedByUid: string;
  performedByEmail: string;
  performedByRole: WorkspaceRole;
  createdAt?: string;
}

export interface PackagingRuleItem {
  materialId: string;
  quantityPerUnit: number;
  unitSnapshot: PackagingUnit;
}

export interface PackagingProfileRecord {
  id: string;
  code: string;
  normalizedCode: string;
  name: string;
  normalizedName: string;
  description?: string;
  items: PackagingRuleItem[];
  itemCount: number;
  active: boolean;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductPackagingRuleRecord {
  id: string;
  productId: string;
  productSkuSnapshot: string;
  productNameSnapshot: string;
  items: PackagingRuleItem[];
  itemCount: number;
  active: boolean;
  notes?: string;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ProductPackagingAssignmentMode = 'individual_rule' | 'profile';

export interface ProductPackagingAssignmentRecord {
  id: string;
  productId: string;
  productSkuSnapshot: string;
  productNameSnapshot: string;
  assignmentMode: ProductPackagingAssignmentMode;
  profileId?: string;
  profileCodeSnapshot?: string;
  profileNameSnapshot?: string;
  ruleId?: string;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PackagingPrecedenceSourceType =
  | 'assigned_profile'
  | 'assigned_individual_rule'
  | 'fallback_individual_rule'
  | 'none';

export interface ResolvedProductPackagingConfig {
  productId: string;
  sourceType: PackagingPrecedenceSourceType;
  assignmentMode: ProductPackagingAssignmentMode | null;
  assignment: ProductPackagingAssignmentRecord | null;
  profile: PackagingProfileRecord | null;
  rule: ProductPackagingRuleRecord | null;
  effectiveItems: PackagingRuleItem[];
  isConfigured: boolean;
  hasConflictWarning: boolean;
  warnings: string[];
}

export type PackagingRequirementLineStatus =
  | 'sufficient'
  | 'shortage'
  | 'inactive_material'
  | 'missing_material';

export interface PackagingRequirementLine {
  materialId: string;
  materialSku: string;
  materialName: string;
  categoryName: string;
  unit: PackagingUnit;
  materialStatus: PackagingMaterialStatus | 'missing';
  quantityPerUnit: number;
  totalRequiredQty: number;
  availableStock: number;
  estimatedRemainingStock: number;
  shortageQty: number;
  status: PackagingRequirementLineStatus;
  warningMessage?: string;
}

export interface PackagingRequirementPreviewResult {
  productId: string;
  productSku: string;
  productName: string;
  productQuantity: number;
  resolved: ResolvedProductPackagingConfig;
  lines: PackagingRequirementLine[];
  hasShortage: boolean;
  hasInactiveOrMissingMaterial: boolean;
  overallStatus: 'ready' | 'shortage' | 'invalid_materials' | 'unconfigured' | 'inactive_source';
}

export type PackagingConsumptionSourceType =
  | 'website_order'
  | 'manual_order'
  | 'walkin_pos_sale';

export interface PackagingSourceItemInput {
  productId: string;
  productSku?: string;
  productName: string;
  variantLabel?: string;
  quantity: number;
}

export interface PackagingProductRequirementBreakdown {
  productId: string;
  productSku: string;
  productName: string;
  variantLabel?: string;
  quantity: number;
  resolvedSourceType: PackagingPrecedenceSourceType;
  profileId?: string;
  profileCode?: string;
  profileName?: string;
  isConfigured: boolean;
  isSourceInactive: boolean;
  warnings: string[];
  lines: Array<{
    materialId: string;
    materialSku: string;
    materialName: string;
    unit: PackagingUnit;
    quantityPerUnit: number;
    subtotalRequiredQty: number;
  }>;
}

export interface AggregatedPackagingRequirementLine {
  materialId: string;
  materialSku: string;
  materialName: string;
  categoryName: string;
  unit: PackagingUnit;
  materialStatus: PackagingMaterialStatus | 'missing';
  totalRequiredQty: number;
  availableStock: number;
  estimatedRemainingStock: number;
  shortageQty: number;
  unitCostLkr: number;
  estimatedTotalCostLkr: number;
  status: PackagingRequirementLineStatus;
  contributingProducts: Array<{
    productId: string;
    productName: string;
    productQuantity: number;
    quantityPerUnit: number;
    subtotalQty: number;
  }>;
  warningMessage?: string;
}

export interface AggregatedPackagingRequirementsResult {
  productBreakdowns: PackagingProductRequirementBreakdown[];
  aggregatedLines: AggregatedPackagingRequirementLine[];
  unconfiguredProducts: Array<{ productId: string; productName: string; productSku: string }>;
  inactiveSourceProducts: Array<{ productId: string; productName: string; reason: string }>;
  hasUnconfiguredProducts: boolean;
  hasInactiveSources: boolean;
  hasInactiveOrMissingMaterials: boolean;
  hasShortage: boolean;
  totalEstimatedCostLkr: number;
  totalProductUnits: number;
  canConfirmConsumption: boolean;
  blockingReasons: string[];
  warnings: string[];
  overallStatus: 'ready' | 'shortage' | 'invalid_materials' | 'inactive_source' | 'unconfigured' | 'empty';
}

export interface PackagingConsumptionSourceItemSnapshot {
  productId: string;
  productSku: string;
  productName: string;
  variantLabel?: string;
  quantity: number;
  resolvedSourceType: PackagingPrecedenceSourceType;
  profileId?: string;
  profileCode?: string;
  profileName?: string;
}

export interface PackagingConsumedMaterialLine {
  materialId: string;
  materialSkuSnapshot: string;
  materialNameSnapshot: string;
  categoryNameSnapshot: string;
  unitSnapshot: PackagingUnit;
  quantityConsumed: number;
  previousBalance: number;
  newBalance: number;
  unitCostLkr: number;
  totalValueLkr: number;
  movementId: string;
}

export interface PackagingConsumptionRecord {
  id: string;
  consumptionNumber: string;
  sourceType: PackagingConsumptionSourceType;
  sourceRecordId: string;
  sourceReference: string;
  sourceStatusSnapshot: string;
  customerNameSnapshot: string;
  sourceItems: PackagingConsumptionSourceItemSnapshot[];
  consumedMaterials: PackagingConsumedMaterialLine[];
  materialLineCount: number;
  totalProductUnits: number;
  totalCostLkr: number;
  movementIds: string[];
  transactionDate: string;
  notes?: string;
  idempotencyKey: string;
  confirmedByUid: string;
  confirmedByEmail: string;
  confirmedByRole: WorkspaceRole;
  createdAt?: string;
}

export interface PackagingRecoveredMaterialLine {
  materialId: string;
  materialSkuSnapshot: string;
  materialNameSnapshot: string;
  unitSnapshot: PackagingUnit;
  originalConsumedQty: number;
  recoveredQty: number;
  previousBalance: number;
  newBalance: number;
  unitCostLkr: number;
  totalValueLkr: number;
  movementId: string;
}

export interface PackagingConsumptionReversalRecord {
  id: string;
  reversalNumber: string;
  consumptionId: string;
  consumptionNumber: string;
  sourceType: PackagingConsumptionSourceType;
  sourceRecordId: string;
  sourceReference: string;
  reason: string;
  notes?: string;
  recoveredMaterials: PackagingRecoveredMaterialLine[];
  recoveredLineCount: number;
  totalRecoveredCostLkr: number;
  movementIds: string[];
  transactionDate: string;
  reversedByUid: string;
  reversedByEmail: string;
  reversedByRole: WorkspaceRole;
  createdAt?: string;
}

// ==========================================
// DATA PROTECTION & DELETION CONTROL TYPES
// ==========================================

export type DataProtectionModuleKey =
  | 'products'
  | 'categories'
  | 'brands'
  | 'collections'
  | 'offers'
  | 'customers'
  | 'suppliers'
  | 'purchaseOrders'
  | 'specialQuotations'
  | 'coupons'
  | 'orders'
  | 'invoices'
  | 'walkInSales'
  | 'expenses'
  | 'packagingMaterials'
  | 'packagingCategories'
  | 'packagingProfiles'
  | 'companyLetters';

export type DataProtectionRecordStatus =
  | 'active'
  | 'archived'
  | 'restored'
  | 'permanently_deleted';

export type DataProtectionTier =
  | 'eligible'
  | 'protected'
  | 'deletion_restricted';

export interface DataProtectionRecord {
  id: string; // `${collectionName}__${recordId}`
  moduleKey: DataProtectionModuleKey;
  moduleLabel: string;
  collectionName: string;
  recordId: string;
  displayName: string;
  recordCode?: string;
  status: DataProtectionRecordStatus;
  protectionTier: DataProtectionTier;
  archived: boolean;
  originalStatus: string;
  archiveReason: string;
  archivedAt?: string;
  archivedByUid: string;
  archivedByEmail: string;
  archivedByRole: WorkspaceRole;
  restoredAt?: string;
  restoredByUid?: string;
  restoredByEmail?: string;
  restoredByRole?: WorkspaceRole;
  restoreNotes?: string;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByEmail?: string;
  deletionReason?: string;
  backupExportVerified?: boolean;
  backupExportId?: string;
  recordCreatedAt?: string;
  recordSnapshotJson?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DataProtectionExportRecord {
  id: string;
  moduleKey: string;
  moduleLabel: string;
  format: 'json' | 'csv';
  includeArchived: boolean;
  recordCount: number;
  checksumSha256: string;
  purpose: 'scheduled_backup' | 'pre_deletion_safeguard';
  targetRecordKey?: string;
  exportedByUid: string;
  exportedByEmail: string;
  exportedByRole: WorkspaceRole;
  status: 'verified';
  createdAt?: string;
}

export interface DataProtectionDependencyItem {
  collection: string;
  label: string;
  count: number;
  sampleIds: string[];
  reason: string;
}

export interface DataProtectionDependencyCheckResult {
  moduleKey: DataProtectionModuleKey;
  recordId: string;
  eligibleForArchive: boolean;
  eligibleForPermanentDelete: boolean;
  protectionTier: DataProtectionTier;
  protectionReason?: string;
  safeAlternative?: string;
  dependencies: DataProtectionDependencyItem[];
}

// ---------------------------------------------------------------------------
// Landed Cost & Shipment Cost Calculator
// ---------------------------------------------------------------------------

export type LandedCostExpenseGroup = 'international' | 'import' | 'local' | 'custom';

export type LandedCostAllocationMethod = 'quantity' | 'value' | 'weight' | 'volume';

export type LandedCostShippingMethod = 'sea_freight' | 'air_freight' | 'courier' | 'local';

export type LandedCostShipmentStatus =
  | 'draft'
  | 'in_transit'
  | 'customs_clearance'
  | 'received'
  | 'finalized'
  | 'cancelled';

export interface LandedCostCustomCategory {
  id: string;
  group: LandedCostExpenseGroup;
  label: string;
  description?: string;
  defaultAllocationMethod: LandedCostAllocationMethod;
  active: boolean;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LandedCostDocumentRef {
  id: string;
  label: string;
  url: string;
}

export interface LandedCostShipmentItem {
  lineId: string;
  productId: string;
  productName: string;
  sku: string;
  variantId?: string;
  variantLabel?: string;
  quantity: number;
  unitPriceForeign: number;
  unitWeightKg?: number;
  unitVolumeCbm?: number;
}

export interface LandedCostExpenseLine {
  expenseId: string;
  group: LandedCostExpenseGroup;
  categoryId: string;
  categoryLabel: string;
  description: string;
  currency: string;
  exchangeRateToLkr: number;
  amountForeign: number;
  amountLkr: number;
  allocationMethod: LandedCostAllocationMethod;
  referenceNo?: string;
}

export interface LandedCostAllocationShare {
  lineId: string;
  productId: string;
  sku: string;
  productName: string;
  variantLabel?: string;
  basisValue: number;
  basisTotal: number;
  sharePercent: number;
  allocatedLkr: number;
}

export interface LandedCostExpenseAllocation {
  expenseId: string;
  group: LandedCostExpenseGroup;
  categoryId: string;
  categoryLabel: string;
  description: string;
  allocationMethod: LandedCostAllocationMethod;
  originalAmountLkr: number;
  allocatedTotalLkr: number;
  roundingAdjustmentLkr: number;
  shares: LandedCostAllocationShare[];
}

export interface LandedCostProductBreakdown {
  lineId: string;
  productId: string;
  productName: string;
  sku: string;
  variantId?: string;
  variantLabel?: string;
  quantity: number;
  unitPriceForeign: number;
  linePurchaseForeign: number;
  linePurchaseLkr: number;
  unitWeightKg?: number;
  lineWeightKg: number;
  unitVolumeCbm?: number;
  lineVolumeCbm: number;
  allocatedInternationalLkr: number;
  allocatedImportLkr: number;
  allocatedLocalLkr: number;
  allocatedCustomLkr: number;
  allocatedOverheadLkr: number;
  totalLandedCostLkr: number;
  landedCostPerUnitLkr: number;
  overheadPerUnitLkr: number;
  upliftPercent: number;
}

export interface LandedCostCalculationSnapshot {
  baseCurrency: string;
  exchangeRateToLkr: number;
  totalQuantity: number;
  totalWeightKg: number;
  totalVolumeCbm: number;
  totalProductPurchaseForeign: number;
  totalProductPurchaseLkr: number;
  totalInternationalLkr: number;
  totalImportLkr: number;
  totalLocalLkr: number;
  totalCustomLkr: number;
  totalShipmentExpensesLkr: number;
  totalLandedCostLkr: number;
  overheadRatioPercent: number;
  expenseAllocations: LandedCostExpenseAllocation[];
  productBreakdowns: LandedCostProductBreakdown[];
  calculatedAt: string;
}

export interface LandedCostShipment {
  id: string;
  shipmentReference: string;
  requestKey?: string;
  supplierId: string;
  supplierName: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  originCountry: string;
  destinationWarehouse: string;
  shippingMethod: LandedCostShippingMethod;
  currency: string;
  exchangeRateToLkr: number;
  shipmentDate: string;
  estimatedArrivalDate?: string;
  actualArrivalDate?: string;
  status: LandedCostShipmentStatus;
  notes?: string;
  documents: LandedCostDocumentRef[];
  items: LandedCostShipmentItem[];
  expenses: LandedCostExpenseLine[];
  calculationSnapshot: LandedCostCalculationSnapshot;
  revision: number;
  finalizedAt?: string;
  finalizedByUid?: string;
  finalizedByEmail?: string;
  cancelledAt?: string;
  cancelledByUid?: string;
  cancelledByEmail?: string;
  cancelReason?: string;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid: string;
  updatedByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Courier & Tracking Management
// ---------------------------------------------------------------------------

export type CourierShipmentStatus =
  | 'pending_dispatch'
  | 'ready_for_dispatch'
  | 'handed_over'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'delivery_failed'
  | 'returned'
  | 'cancelled';

export type CourierTrackingUrlSource = 'template' | 'manual' | 'none';

export type CourierNotificationTrigger =
  | 'dispatched'
  | 'tracking_available'
  | 'out_for_delivery'
  | 'delivered'
  | 'delivery_failed';

export interface CourierProvider {
  id: string;
  name: string;
  code: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  trackingUrlTemplate?: string;
  trackingUrlVerified: boolean;
  notes?: string;
  active: boolean;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid: string;
  updatedByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourierShipment {
  id: string;
  shipmentNumber: string;
  requestKey?: string;
  orderId: string;
  orderReference: string;
  parcelLabel: string;
  parcelKey: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryAddress: string;
  city: string;
  district: string;
  postalCode?: string;
  courierProviderId: string;
  courierProviderName: string;
  trackingNumber?: string;
  trackingUrl?: string;
  trackingUrlSource: CourierTrackingUrlSource;
  dispatchDate: string;
  expectedDeliveryDate?: string;
  actualDeliveryDate?: string;
  status: CourierShipmentStatus;
  notes?: string;
  lastEventSummary: string;
  lastEventAt?: string;
  eventCount: number;
  revision: number;
  createdByUid: string;
  createdByEmail: string;
  updatedByUid: string;
  updatedByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourierTrackingEvent {
  id: string;
  shipmentId: string;
  shipmentNumber: string;
  orderId: string;
  orderReference: string;
  status: CourierShipmentStatus;
  previousStatus?: CourierShipmentStatus;
  eventType: 'created' | 'details_updated' | 'status_changed';
  trackingNumber?: string;
  location?: string;
  notes?: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedByRole: WorkspaceRole;
  createdAt?: string;
}
