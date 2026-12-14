'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DEFAULT_BRANDS,
  DEFAULT_CATEGORIES,
  DEFAULT_COLLECTIONS,
  DEFAULT_CONTACT_SETTINGS,
  DEFAULT_FOOTER_SETTINGS,
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_NAVIGATION,
  DEFAULT_OFFERS,
  DEFAULT_POLICIES,
  DEFAULT_PRODUCTS,
  DEFAULT_SEO_SETTINGS,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_WEBSITE_SETTINGS,
} from '@/lib/cms-defaults';
import {
  applyActiveOffersToProduct,
  getResolvedContactNumbers,
  isOfferCurrentlyActive,
  normalizeContactSettings,
  normalizeDoc,
  resolveBrandLogoUrl,
  resolveHeroVideoUrl,
  timestampToIso,
} from '@/lib/cms-service';
import { db, testConnection } from '@/lib/firebase';
import {
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  ContactNumberEntry,
  ContactSettings,
  FooterSettings,
  HomepageSection,
  NavigationConfig,
  Product,
  PromotionalCampaign,
  SeoSettings,
  SocialLinkItem,
  WebsitePolicy,
  WebsiteSettings,
} from '@/lib/types';

interface CmsContextValue {
  loaded: boolean;
  hasFirestoreProducts: boolean;
  rawProducts: Product[];
  products: Product[];
  categories: CategoryMeta[];
  brands: BrandMeta[];
  collections: CmsCollection[];
  offers: CmsOffer[];
  activeOffers: CmsOffer[];
  promotionalCampaigns: PromotionalCampaign[];
  homepageSections: HomepageSection[];
  navigation: NavigationConfig;
  contactSettings: ContactSettings;
  resolvedContactNumbers: ContactNumberEntry[];
  socialLinks: SocialLinkItem[];
  policies: WebsitePolicy[];
  footerSettings: FooterSettings;
  websiteSettings: WebsiteSettings;
  seoSettings: SeoSettings;
  previewMode: boolean;
  getProductById: (id: string) => Product | undefined;
  getProductBySlug: (slug: string) => Product | undefined;
  getCategoryBySlug: (slug: string) => CategoryMeta | undefined;
  getBrandBySlug: (slug: string) => BrandMeta | undefined;
  getCollectionBySlug: (slug: string) => CmsCollection | undefined;
  getPolicyBySlug: (slug: string) => WebsitePolicy | undefined;
  buildWhatsAppUrl: (message: string) => string;
  calculateShipping: (subtotal: number, district: string) => number;
}

const CmsContext = createContext<CmsContextValue | undefined>(undefined);

const subscribePreviewParam = (cb: () => void) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', cb);
  return () => window.removeEventListener('popstate', cb);
};

const getPreviewSnapshot = () =>
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('preview') === '1';

const getPreviewServerSnapshot = () => false;

export function CmsProvider({ children }: { children: React.ReactNode }) {
  const { isAuthorizedOwner } = useAdminAuth();
  const previewRequested = useSyncExternalStore(
    subscribePreviewParam,
    getPreviewSnapshot,
    getPreviewServerSnapshot
  );

  const [fsProducts, setFsProducts] = useState<Product[] | null>(null);
  const [fsCategories, setFsCategories] = useState<CategoryMeta[] | null>(null);
  const [fsBrands, setFsBrands] = useState<BrandMeta[] | null>(null);
  const [fsCollections, setFsCollections] = useState<CmsCollection[] | null>(null);
  const [fsOffers, setFsOffers] = useState<CmsOffer[] | null>(null);
  const [fsPromotionalCampaigns, setFsPromotionalCampaigns] = useState<PromotionalCampaign[]>([]);
  const [fsHomepageSections, setFsHomepageSections] = useState<HomepageSection[] | null>(null);
  const [fsPolicies, setFsPolicies] = useState<WebsitePolicy[] | null>(null);
  const [fsNavigation, setFsNavigation] = useState<NavigationConfig | null>(null);
  const [fsContact, setFsContact] = useState<ContactSettings | null>(null);
  const [fsSocialLinks, setFsSocialLinks] = useState<SocialLinkItem[] | null>(null);
  const [fsFooter, setFsFooter] = useState<FooterSettings | null>(null);
  const [fsWebsite, setFsWebsite] = useState<WebsiteSettings | null>(null);
  const [fsSeo, setFsSeo] = useState<SeoSettings | null>(null);
  const [loaded, setLoaded] = useState(false);

  const previewMode = previewRequested && isAuthorizedOwner;

  useEffect(() => {
    void testConnection();
    const unsubs: Array<() => void> = [];

    const listenStatusCollection = <T extends object>(
      name: string,
      setter: (items: T[]) => void
    ) => {
      const target = previewMode
        ? collection(db, name)
        : query(collection(db, name), where('status', '==', 'published'));
      unsubs.push(
        onSnapshot(
          target,
          (snap) => {
            setter(snap.docs.map((d) => normalizeDoc<T>(d.data(), d.id)));
          },
          (err) => {
            console.warn(`CMS public listener (${name}):`, err);
          }
        )
      );
    };

    listenStatusCollection<Product>('products', (items) => {
      setFsProducts(items);
      setLoaded(true);
    });
    listenStatusCollection<CategoryMeta>('categories', setFsCategories);
    listenStatusCollection<BrandMeta>('brands', setFsBrands);
    listenStatusCollection<CmsCollection>('collections', setFsCollections);
    listenStatusCollection<CmsOffer>('offers', setFsOffers);
    listenStatusCollection<HomepageSection>('homepageSections', setFsHomepageSections);
    listenStatusCollection<WebsitePolicy>('websitePolicies', setFsPolicies);

    const socialQuery = previewMode
      ? collection(db, 'socialLinks')
      : query(collection(db, 'socialLinks'), where('enabled', '==', true));
    unsubs.push(
      onSnapshot(
        socialQuery,
        (snap) => {
          setFsSocialLinks(snap.docs.map((d) => normalizeDoc<SocialLinkItem>(d.data(), d.id)));
        },
        (err) => console.warn('CMS socialLinks listener:', err)
      )
    );

    const promoQuery = previewMode
      ? collection(db, 'promotionalCampaigns')
      : query(
          collection(db, 'promotionalCampaigns'),
          where('status', '==', 'active'),
          where('countdownEnabled', '==', true)
        );
    unsubs.push(
      onSnapshot(
        promoQuery,
        (snap) => {
          setFsPromotionalCampaigns(
            snap.docs.map((d) => {
              const raw = d.data() as Record<string, unknown>;
              const normalized = normalizeDoc<PromotionalCampaign>(raw, d.id);
              return {
                ...normalized,
                startAt: timestampToIso(raw.startAt) || normalized.startAt || '',
                endAt: timestampToIso(raw.endAt) || normalized.endAt || '',
              };
            })
          );
        },
        (err) => console.warn('CMS promotionalCampaigns listener:', err)
      )
    );

    const campaignQuery = previewMode
      ? collection(db, 'promotionalCampaigns')
      : query(
          collection(db, 'promotionalCampaigns'),
          where('status', '==', 'active'),
          where('countdownEnabled', '==', true)
        );
    unsubs.push(
      onSnapshot(
        campaignQuery,
        (snap) => {
          setFsPromotionalCampaigns(
            snap.docs.map((d) => {
              const raw = d.data() as Record<string, unknown>;
              const base = normalizeDoc<PromotionalCampaign>(raw, d.id);
              return {
                ...base,
                startAt: timestampToIso(raw.startAt) || '',
                endAt: timestampToIso(raw.endAt) || '',
                countdownEnabled: Boolean(raw.countdownEnabled),
                priority: Number(raw.priority) || 100,
              };
            })
          );
        },
        (err) => console.warn('CMS promotionalCampaigns listener:', err)
      )
    );

    const campaignQuery = previewMode
      ? collection(db, 'promotionalCampaigns')
      : query(
          collection(db, 'promotionalCampaigns'),
          where('status', '==', 'active'),
          where('countdownEnabled', '==', true)
        );
    unsubs.push(
      onSnapshot(
        campaignQuery,
        (snap) => {
          setFsPromotionalCampaigns(
            snap.docs.map((d) => {
              const raw = d.data() as Record<string, unknown>;
              const base = normalizeDoc<PromotionalCampaign>(raw, d.id);
              return {
                ...base,
                startAt: timestampToIso(raw.startAt) || '',
                endAt: timestampToIso(raw.endAt) || '',
                countdownEnabled: Boolean(raw.countdownEnabled),
                priority: Number(raw.priority) || 100,
              };
            })
          );
        },
        (err) => console.warn('CMS promotionalCampaigns listener:', err)
      )
    );

    const listenSingleton = <T extends object>(
      colName: string,
      setter: (item: T | null) => void
    ) => {
      unsubs.push(
        onSnapshot(
          doc(db, colName, 'main'),
          (snap) => {
            setter(snap.exists() ? normalizeDoc<T>(snap.data(), snap.id) : null);
          },
          (err) => console.warn(`CMS ${colName}/main listener:`, err)
        )
      );
    };

    listenSingleton<NavigationConfig>('navigation', setFsNavigation);
    listenSingleton<ContactSettings>('contactSettings', setFsContact);
    listenSingleton<FooterSettings>('footerSettings', setFsFooter);
    listenSingleton<WebsiteSettings>('websiteSettings', setFsWebsite);
    listenSingleton<SeoSettings>('seoSettings', setFsSeo);

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [previewMode]);

  const catalogInitialized = Boolean(fsWebsite?.catalogInitialized);

  const rawProducts = useMemo(() => {
    const source = catalogInitialized
      ? fsProducts ?? []
      : fsProducts && fsProducts.length > 0
      ? fsProducts
      : DEFAULT_PRODUCTS;
    return [...source].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [catalogInitialized, fsProducts]);

  const offers = useMemo(() => {
    const source = catalogInitialized
      ? fsOffers ?? []
      : fsOffers && fsOffers.length > 0
      ? fsOffers
      : DEFAULT_OFFERS;
    return source;
  }, [catalogInitialized, fsOffers]);

  const activeOffers = useMemo(
    () => offers.filter((offer) => isOfferCurrentlyActive(offer)),
    [offers]
  );

  const products = useMemo(
    () => rawProducts.map((p) => applyActiveOffersToProduct(p, activeOffers)),
    [rawProducts, activeOffers]
  );

  const categories = useMemo(() => {
    const source = catalogInitialized
      ? fsCategories ?? []
      : fsCategories && fsCategories.length > 0
      ? fsCategories
      : DEFAULT_CATEGORIES;
    return source
      .filter((c) => c.enabled !== false)
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [catalogInitialized, fsCategories]);

  const brands = useMemo(() => {
    const source = catalogInitialized
      ? fsBrands ?? []
      : fsBrands && fsBrands.length > 0
      ? fsBrands
      : DEFAULT_BRANDS;
    return source
      .filter((b) => b.enabled !== false)
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [catalogInitialized, fsBrands]);

  const collections = useMemo(() => {
    const source = catalogInitialized
      ? fsCollections ?? []
      : fsCollections && fsCollections.length > 0
      ? fsCollections
      : DEFAULT_COLLECTIONS;
    return [...source].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [catalogInitialized, fsCollections]);

  const contactSettings = useMemo(
    () => normalizeContactSettings(fsContact || DEFAULT_CONTACT_SETTINGS),
    [fsContact]
  );

  const resolvedContactNumbers = useMemo(
    () => getResolvedContactNumbers(contactSettings),
    [contactSettings]
  );

  const homepageSections = useMemo(() => {
    const source = catalogInitialized
      ? fsHomepageSections ?? []
      : fsHomepageSections && fsHomepageSections.length > 0
      ? fsHomepageSections
      : DEFAULT_HOMEPAGE_SECTIONS;

    return [...source]
      .map((sec) => {
        if (sec.sectionKey === 'hero') {
          const nextVideoUrl = resolveHeroVideoUrl(sec.config?.videoUrl);
          const nextSlides = sec.config?.slides?.map((slide) => ({
            ...slide,
            mediaUrl:
              slide.mediaType === 'image'
                ? slide.mediaUrl
                : resolveHeroVideoUrl(slide.mediaUrl || sec.config?.videoUrl),
          }));
          return {
            ...sec,
            config: {
              ...sec.config,
              videoUrl: nextVideoUrl,
              ...(nextSlides ? { slides: nextSlides } : {}),
            },
          };
        }
        if (sec.sectionKey === 'trust-benefits') {
          const nextTrustCards = sec.config?.trustCards?.map((card) => {
            const lowerTitle = card.title.trim().toLowerCase();
            if (card.id === 'support' || lowerTitle === 'colombo support') {
              const nextDesc =
                !card.description || card.description.includes('Local care team on WhatsApp')
                  ? `Direct care & dispatch desk at Matara Headquarters on ${contactSettings.whatsappDisplay} & ${contactSettings.email}.`
                  : card.description;
              return {
                ...card,
                title: lowerTitle === 'colombo support' ? 'Matara Headquarters' : card.title,
                description: nextDesc,
              };
            }
            if (
              card.id === 'genuine' ||
              lowerTitle === '100% genuine origin' ||
              lowerTitle === '100% genuine korion products'
            ) {
              const rawHighlights =
                card.highlights && card.highlights.length > 0
                  ? card.highlights
                  : ['Korean Cosmetics', 'Korean Food Items', 'Korean Lifestyle Goods'];
              const healedHighlights = rawHighlights.map((item) => {
                const lower = item.trim().toLowerCase();
                if (lower === 'korian cosmetics') return 'Korean Cosmetics';
                if (lower === 'food items') return 'Korean Food Items';
                if (lower === 'global products') return 'Korean Lifestyle Goods';
                return item;
              });
              return {
                ...card,
                title:
                  lowerTitle === '100% genuine origin' ||
                  lowerTitle === '100% genuine korion products'
                    ? '100% Genuine Korean Products'
                    : card.title,
                highlights: healedHighlights,
              };
            }
            if (card.id === 'shielded' || lowerTitle === 'temperature-shielded') {
              const rawHighlights =
                card.highlights && card.highlights.length > 0
                  ? card.highlights
                  : ['Packed 100% securely', 'No damage', 'Verified Quality Assurance'];
              const healedHighlights = rawHighlights.map((item) =>
                item.trim().toLowerCase() === 'possesses maximum quality'
                  ? 'Verified Quality Assurance'
                  : item
              );
              return {
                ...card,
                highlights: healedHighlights,
              };
            }
            if (card.id === 'delivery' || lowerTitle === 'islandwide delivery') {
              const hasLegacyFlatDeliveryCopy =
                !card.description ||
                card.description.includes('Fast 2–4 day tracked dispatch') ||
                card.description.includes('Rs. 450') ||
                card.description.includes('Rs. 600');
              return {
                ...card,
                description: hasLegacyFlatDeliveryCopy
                  ? 'Determined based on the weight of the products.'
                  : card.description,
              };
            }
            return card;
          });
          return {
            ...sec,
            description:
              sec.description === 'Verified Korean import logistics and local Colombo support.'
                ? 'Verified Korean import logistics and Matara Headquarters support.'
                : sec.description,
            config: {
              ...sec.config,
              ...(nextTrustCards ? { trustCards: nextTrustCards } : {}),
            },
          };
        }
        return sec;
      })
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  }, [
    catalogInitialized,
    contactSettings.email,
    contactSettings.whatsappDisplay,
    fsHomepageSections,
  ]);

  const navigation = useMemo(
    () => fsNavigation || DEFAULT_NAVIGATION,
    [fsNavigation]
  );

  const socialLinks = useMemo(() => {
    const source = fsSocialLinks && fsSocialLinks.length > 0 ? fsSocialLinks : DEFAULT_SOCIAL_LINKS;
    return source
      .filter((s) => s.enabled)
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  }, [fsSocialLinks]);

  const policies = useMemo(() => {
    const source = fsPolicies && fsPolicies.length > 0 ? fsPolicies : DEFAULT_POLICIES;
    return [...source]
      .map((pol) => {
        if (
          (pol.slug === 'shipping-policy' || pol.id === 'shipping-policy') &&
          (/Rs\.\s*450|Rs\.\s*600|Outstation/i.test(pol.content || '') ||
            /Rs\.\s*450|Rs\.\s*600/i.test(pol.summary || ''))
        ) {
          const defaultShippingPolicy = DEFAULT_POLICIES.find((d) => d.id === 'shipping-policy');
          return defaultShippingPolicy ? { ...pol, ...defaultShippingPolicy } : pol;
        }
        return pol;
      })
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [fsPolicies]);

  const footerSettings = useMemo(() => {
    const base = fsFooter || DEFAULT_FOOTER_SETTINGS;
    return {
      ...base,
      footerLogoUrl: resolveBrandLogoUrl(base.footerLogoUrl),
    };
  }, [fsFooter]);

  const websiteSettings = useMemo(() => {
    const base = fsWebsite || DEFAULT_WEBSITE_SETTINGS;
    return {
      ...base,
      logoUrl: resolveBrandLogoUrl(base.logoUrl),
      faviconUrl: resolveBrandLogoUrl(base.faviconUrl),
    };
  }, [fsWebsite]);

  const seoSettings = useMemo(
    () => fsSeo || DEFAULT_SEO_SETTINGS,
    [fsSeo]
  );

  const getProductById = useMemo(
    () => (id: string) => products.find((p) => p.id === id),
    [products]
  );

  const getProductBySlug = useMemo(
    () => (slug: string) => products.find((p) => p.slug === slug || p.id === slug),
    [products]
  );

  const getCategoryBySlug = useMemo(
    () => (slug: string) => categories.find((c) => c.slug === slug || c.id === slug),
    [categories]
  );

  const getBrandBySlug = useMemo(
    () => (slug: string) => brands.find((b) => b.slug === slug || b.id === slug),
    [brands]
  );

  const getCollectionBySlug = useMemo(
    () => (slug: string) => collections.find((col) => col.slug === slug || col.id === slug),
    [collections]
  );

  const getPolicyBySlug = useMemo(
    () => (slug: string) => policies.find((pol) => pol.slug === slug || pol.id === slug),
    [policies]
  );

  const buildWhatsAppUrl = useMemo(
    () => (message: string) => {
      const num = (contactSettings.whatsappNumber || '94770847071').replace(/[^\d]/g, '');
      return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
    },
    [contactSettings.whatsappNumber]
  );

  const calculateShipping = useMemo(
    () => (_subtotal: number, _district: string) => 0,
    []
  );

  return (
    <CmsContext.Provider
      value={{
        loaded,
        hasFirestoreProducts: Boolean(fsProducts && fsProducts.length > 0),
        rawProducts,
        products,
        categories,
        brands,
        collections,
        offers,
        activeOffers,
        promotionalCampaigns: fsPromotionalCampaigns,
        homepageSections,
        navigation,
        contactSettings,
        resolvedContactNumbers,
        socialLinks,
        policies,
        footerSettings,
        websiteSettings,
        seoSettings,
        previewMode,
        getProductById,
        getProductBySlug,
        getCategoryBySlug,
        getBrandBySlug,
        getCollectionBySlug,
        getPolicyBySlug,
        buildWhatsAppUrl,
        calculateShipping,
      }}
    >
      {children}
    </CmsContext.Provider>
  );
}

export function useCms(): CmsContextValue {
  const ctx = useContext(CmsContext);
  if (!ctx) {
    throw new Error('useCms must be used inside CmsProvider');
  }
  return ctx;
}
