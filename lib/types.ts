export type MainCategorySlug = 'k-beauty' | 'k-food' | 'k-lifestyle' | 'k-goods';

export type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'preorder';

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
  lotCode: string;
  packSummary: string;
  variants: ProductVariant[];
  companionProductId?: string;
  sampleReviews: ProductReview[];
}

export interface CategoryMeta {
  slug: MainCategorySlug;
  name: string;
  subtitle: string;
  description: string;
  itemCountLabel: string;
  ctaLabel: string;
}

export interface BrandMeta {
  slug: string;
  name: string;
  tagline: string;
  specialty: string;
  description: string;
  countryOrigin: string;
  primaryCategory: MainCategorySlug;
}

export interface CartItem {
  id: string;
  productId: string;
  variantId: string;
  quantity: number;
  updatedAt?: string;
}

export interface CustomerProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  preferredDistrict?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  label: string;
  fullName: string;
  phone: string;
  addressLine: string;
  district: string;
  city: string;
  postalCode?: string;
  isDefault: boolean;
  createdAt?: string;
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
