'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Check,
  Film,
  FolderTree,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Landmark,
  Layers,
  LayoutTemplate,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useCms } from '@/components/CmsContext';
import { formatLkr } from '@/lib/catalog';
import {
  DEFAULT_WEBSITE_SETTINGS,
  HERO_DEFAULT_VIDEO_URL,
} from '@/lib/cms-defaults';
import { normalizeExternalImageUrl } from '@/lib/image-utils';
import { toSafeUserMessage } from '@/lib/security';
import {
  applyActiveOffersToProduct,
  deleteBrand,
  deleteCategory,
  deleteCollection,
  deleteHomepageSection,
  deleteOffer,
  deleteProduct,
  ensureStorefrontSynced,
  getResolvedContactNumbers,
  normalizePhoneDigits,
  saveBrand,
  saveCategory,
  saveCollection,
  saveContactSettings,
  saveHomepageSection,
  saveOffer,
  saveProduct,
  saveWebsiteSettings,
} from '@/lib/cms-service';
import {
  AvailabilityStatus,
  BrandMeta,
  CategoryMeta,
  CmsCollection,
  CmsOffer,
  CmsStatus,
  ContactNumberEntry,
  ContactSettings,
  HomepageSection,
  MediaItem,
  Product,
  WebsiteSettings,
} from '@/lib/types';

type ManagerTab = 'products' | 'homepage' | 'catalog' | 'branding';
type CatalogSubFilter = 'all' | 'offers' | 'categories' | 'brands' | 'collections';

interface OverviewContentManagerProps {
  actor?: { uid: string; email: string };
  firestoreProducts: Product[];
  firestoreCategories: CategoryMeta[];
  firestoreBrands: BrandMeta[];
  firestoreCollections: CmsCollection[];
  firestoreOffers: CmsOffer[];
  firestoreSections: HomepageSection[];
  onNotify: (msg: string) => void;
}

type EditModalState =
  | { kind: 'product'; data: Product }
  | { kind: 'section'; data: HomepageSection }
  | { kind: 'offer'; data: CmsOffer }
  | { kind: 'category'; data: CategoryMeta }
  | { kind: 'brand'; data: BrandMeta }
  | { kind: 'collection'; data: CmsCollection }
  | { kind: 'website'; data: WebsiteSettings }
  | { kind: 'contact'; data: ContactSettings }
  | null;

type QuickMediaTarget =
  | { kind: 'product'; product: Product }
  | { kind: 'section-video'; section: HomepageSection }
  | { kind: 'section-image'; section: HomepageSection }
  | { kind: 'offer'; offer: CmsOffer }
  | { kind: 'category'; category: CategoryMeta }
  | { kind: 'brand'; brand: BrandMeta; field: 'logoImage' | 'coverImage' }
  | { kind: 'collection'; collection: CmsCollection }
  | { kind: 'website'; field: 'logoUrl' | 'hetlLogoUrl' | 'faviconUrl' }
  | { kind: 'modal-product' }
  | { kind: 'modal-section-video' }
  | { kind: 'modal-section-image' }
  | { kind: 'modal-offer' }
  | { kind: 'modal-category' }
  | { kind: 'modal-brand'; field: 'logoImage' | 'coverImage' }
  | { kind: 'modal-collection' }
  | { kind: 'modal-website'; field: 'logoUrl' | 'hetlLogoUrl' | 'faviconUrl' }
  | null;

export function OverviewContentManager({
  actor,
  firestoreProducts,
  firestoreCategories,
  firestoreBrands,
  firestoreCollections,
  firestoreOffers,
  firestoreSections,
  onNotify,
}: OverviewContentManagerProps) {
  const {
    rawProducts,
    categories: liveCategories,
    brands: liveBrands,
    collections: liveCollections,
    offers: liveOffers,
    activeOffers,
    homepageSections: liveSections,
    websiteSettings,
    contactSettings,
    resolvedContactNumbers,
  } = useCms();

  const [activeTab, setActiveTab] = useState<ManagerTab>('products');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [onlyTemporary, setOnlyTemporary] = useState(false);
  const [catalogSubFilter, setCatalogSubFilter] = useState<CatalogSubFilter>('all');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editModal, setEditModal] = useState<EditModalState>(null);
  const [quickMediaTarget, setQuickMediaTarget] = useState<QuickMediaTarget>(null);
  const [savingModal, setSavingModal] = useState(false);

  const catalogInitialized = Boolean(websiteSettings.catalogInitialized);

  const displayProducts = useMemo(
    () =>
      firestoreProducts.length > 0 || catalogInitialized
        ? [...firestoreProducts].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : rawProducts,
    [catalogInitialized, firestoreProducts, rawProducts]
  );

  const displaySections = useMemo(
    () =>
      firestoreSections.length > 0 || catalogInitialized
        ? [...firestoreSections].sort((a, b) => a.order - b.order)
        : liveSections,
    [catalogInitialized, firestoreSections, liveSections]
  );

  const displayOffers = useMemo(
    () => (firestoreOffers.length > 0 || catalogInitialized ? firestoreOffers : liveOffers),
    [catalogInitialized, firestoreOffers, liveOffers]
  );

  const displayCategories = useMemo(
    () =>
      firestoreCategories.length > 0 || catalogInitialized
        ? [...firestoreCategories].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : liveCategories,
    [catalogInitialized, firestoreCategories, liveCategories]
  );

  const displayBrands = useMemo(
    () =>
      firestoreBrands.length > 0 || catalogInitialized
        ? [...firestoreBrands].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : liveBrands,
    [catalogInitialized, firestoreBrands, liveBrands]
  );

  const displayCollections = useMemo(
    () =>
      firestoreCollections.length > 0 || catalogInitialized
        ? [...firestoreCollections].sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : liveCollections,
    [catalogInitialized, firestoreCollections, liveCollections]
  );

  const firestoreProductIds = useMemo(
    () => new Set(firestoreProducts.map((p) => p.id)),
    [firestoreProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return displayProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.mainCategory !== categoryFilter) return false;
      const isTemporary = p.isSampleData || !firestoreProductIds.has(p.id);
      if (onlyTemporary && !isTemporary) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, displayProducts, firestoreProductIds, onlyTemporary, searchQuery]);

  const ensureSyncedBeforeWrite = async () => {
    if (!actor) {
      throw new Error('Owner session required to save storefront changes.');
    }
    await ensureStorefrontSynced(actor);
  };

  const handleDeleteRecord = async (
    key: string,
    label: string,
    actionFn: () => Promise<void>
  ) => {
    if (!actor || busyKey) return;
    setBusyKey(key);
    try {
      await ensureSyncedBeforeWrite();
      await actionFn();
      setConfirmDeleteKey(null);
      onNotify(`Removed "${label}" from the HI OPPA website.`);
    } catch (err) {
      onNotify(toSafeUserMessage(err, `Unable to remove "${label}".`));
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickImageApply = async (url: string, item?: MediaItem) => {
    if (!quickMediaTarget || !actor) return;
    const isVideo =
      item?.mediaType === 'video' ||
      Boolean(item?.contentType?.startsWith('video/')) ||
      url.endsWith('.mp4');

    // Modal edits don't write immediately; they update the modal draft
    if (quickMediaTarget.kind === 'modal-product' && editModal?.kind === 'product') {
      const prevGallery = (editModal.data.gallery || []).filter((g) => g && g !== editModal.data.image);
      const nextMeta = [
        { url, altText: editModal.data.name, isMain: true },
        ...prevGallery.map((g) => ({ url: g, altText: editModal.data.name, isMain: false })),
      ];
      setEditModal({
        kind: 'product',
        data: {
          ...editModal.data,
          image: url,
          gallery: [url, ...prevGallery],
          galleryMeta: nextMeta,
        },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-section-video' && editModal?.kind === 'section') {
      setEditModal({
        kind: 'section',
        data: {
          ...editModal.data,
          config: { ...editModal.data.config, videoUrl: url },
        },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-section-image' && editModal?.kind === 'section') {
      setEditModal({
        kind: 'section',
        data: {
          ...editModal.data,
          config: { ...editModal.data.config, heroImageUrl: url },
        },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-offer' && editModal?.kind === 'offer') {
      setEditModal({
        kind: 'offer',
        data: { ...editModal.data, bannerImage: url },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-category' && editModal?.kind === 'category') {
      setEditModal({
        kind: 'category',
        data: { ...editModal.data, image: url },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-brand' && editModal?.kind === 'brand') {
      setEditModal({
        kind: 'brand',
        data: { ...editModal.data, [quickMediaTarget.field]: url },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-collection' && editModal?.kind === 'collection') {
      setEditModal({
        kind: 'collection',
        data: { ...editModal.data, image: url, coverImage: url },
      });
      return;
    }
    if (quickMediaTarget.kind === 'modal-website' && editModal?.kind === 'website') {
      setEditModal({
        kind: 'website',
        data: { ...editModal.data, [quickMediaTarget.field]: url },
      });
      return;
    }

    // Direct inline replace from list card -> save immediately
    setBusyKey('media-replace');
    try {
      await ensureSyncedBeforeWrite();

      if (quickMediaTarget.kind === 'product') {
        const p = quickMediaTarget.product;
        const otherGallery = (p.gallery || []).filter((g) => g && g !== p.image);
        await saveProduct(
          {
            ...p,
            image: url,
            gallery: [url, ...otherGallery],
            galleryMeta: [
              { url, altText: p.name, isMain: true },
              ...otherGallery.map((g) => ({ url: g, altText: p.name, isMain: false })),
            ],
            isSampleData: false,
          },
          {
            ...actor,
            action: 'update',
            summary: `Replaced product image for "${p.name}" from Overview`,
          }
        );
        onNotify(`Replaced image for "${p.name}".`);
      } else if (quickMediaTarget.kind === 'section-video') {
        const sec = quickMediaTarget.section;
        const nextSlides = (sec.config.slides || []).map((s, idx) =>
          idx === 0 ? { ...s, mediaType: isVideo ? ('video' as const) : ('image' as const), mediaUrl: url } : s
        );
        await saveHomepageSection(
          {
            ...sec,
            config: {
              ...sec.config,
              videoUrl: isVideo ? url : sec.config.videoUrl,
              heroImageUrl: !isVideo ? url : sec.config.heroImageUrl,
              slides: nextSlides,
            },
          },
          {
            ...actor,
            action: 'update',
            summary: `Replaced media for homepage section "${sec.title}"`,
          }
        );
        onNotify(`Updated media for "${sec.title}".`);
      } else if (quickMediaTarget.kind === 'section-image') {
        const sec = quickMediaTarget.section;
        await saveHomepageSection(
          {
            ...sec,
            config: { ...sec.config, heroImageUrl: url },
          },
          {
            ...actor,
            action: 'update',
            summary: `Replaced banner image for "${sec.title}"`,
          }
        );
        onNotify(`Updated image for "${sec.title}".`);
      } else if (quickMediaTarget.kind === 'offer') {
        const o = quickMediaTarget.offer;
        await saveOffer(
          { ...o, bannerImage: url },
          {
            ...actor,
            action: 'update',
            summary: `Replaced offer banner image for "${o.title}"`,
          }
        );
        onNotify(`Replaced banner image for "${o.title}".`);
      } else if (quickMediaTarget.kind === 'category') {
        const c = quickMediaTarget.category;
        await saveCategory(
          { ...c, image: url },
          {
            ...actor,
            action: 'update',
            summary: `Replaced category image for "${c.name}"`,
          }
        );
        onNotify(`Replaced image for category "${c.name}".`);
      } else if (quickMediaTarget.kind === 'brand') {
        const b = quickMediaTarget.brand;
        await saveBrand(
          { ...b, [quickMediaTarget.field]: url },
          {
            ...actor,
            action: 'update',
            summary: `Replaced ${quickMediaTarget.field} for brand "${b.name}"`,
          }
        );
        onNotify(`Updated image for brand "${b.name}".`);
      } else if (quickMediaTarget.kind === 'collection') {
        const col = quickMediaTarget.collection;
        await saveCollection(
          { ...col, image: url, coverImage: url },
          {
            ...actor,
            action: 'update',
            summary: `Replaced cover image for collection "${col.title}"`,
          }
        );
        onNotify(`Replaced cover image for "${col.title}".`);
      } else if (quickMediaTarget.kind === 'website') {
        await saveWebsiteSettings(
          {
            ...websiteSettings,
            catalogInitialized: true,
            [quickMediaTarget.field]: url,
          },
          actor
        );
        onNotify('Updated storefront branding image.');
      }
    } catch (err) {
      onNotify(toSafeUserMessage(err, 'Unable to replace image.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal || !actor || savingModal) return;
    setSavingModal(true);
    try {
      await ensureSyncedBeforeWrite();

      if (editModal.kind === 'product') {
        const p = editModal.data;
        const cleanName = p.name.trim() || 'Untitled Product';
        const cleanShort = p.shortDescription.trim() || cleanName;
        const cleanFull = p.description.trim() || cleanShort;
        const price = Math.max(0, Number(p.priceLkr) || 0);
        const origPrice =
          p.originalPriceLkr && Number(p.originalPriceLkr) > 0
            ? Number(p.originalPriceLkr)
            : undefined;
        const mainImg = normalizeExternalImageUrl(p.image?.trim() || '');
        const otherGallery = (p.gallery || []).filter((g) => g && g !== mainImg);
        const gallery = mainImg ? [mainImg, ...otherGallery] : otherGallery;
        const variants =
          p.variants && p.variants.length > 0
            ? p.variants.map((v, idx) =>
                idx === 0
                  ? { ...v, priceLkr: price, originalPriceLkr: origPrice }
                  : v
              )
            : [
                {
                  id: 'default-pack',
                  label: p.packSummary || 'Standard',
                  priceLkr: price,
                  originalPriceLkr: origPrice,
                  stockQuantity: Math.max(0, Number(p.stockQuantity) || 10),
                },
              ];

        await saveProduct(
          {
            ...p,
            name: cleanName,
            shortDescription: cleanShort.slice(0, 500),
            description: cleanFull.slice(0, 6000),
            priceLkr: price,
            originalPriceLkr: origPrice,
            image: mainImg,
            gallery,
            galleryMeta: gallery.map((url, idx) => ({
              url,
              altText: cleanName,
              isMain: idx === 0,
            })),
            variants,
            isSampleData: false,
            status: p.status || 'published',
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated "${cleanName}" (price, description, or image) from Overview`,
          }
        );
        onNotify(`Saved changes to "${cleanName}".`);
      } else if (editModal.kind === 'section') {
        const s = editModal.data;
        await saveHomepageSection(
          {
            ...s,
            title: s.title.trim() || s.sectionKey,
            subtitle: s.subtitle?.trim() || '',
            description: s.description?.trim() || '',
            status: s.status || 'published',
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated homepage section "${s.title}" from Overview`,
          }
        );
        onNotify(`Saved homepage section "${s.title}".`);
      } else if (editModal.kind === 'offer') {
        const o = editModal.data;
        await saveOffer(
          {
            ...o,
            title: o.title.trim() || 'Promotional Offer',
            description: o.description?.trim() || '',
            discountValue: Math.max(0, Number(o.discountValue) || 0),
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated offer "${o.title}" from Overview`,
          }
        );
        onNotify(`Saved offer "${o.title}".`);
      } else if (editModal.kind === 'category') {
        const c = editModal.data;
        await saveCategory(
          {
            ...c,
            name: c.name.trim() || c.slug,
            subtitle: c.subtitle.trim() || 'Korean Imports',
            description: c.description.trim() || `${c.name} imports`,
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated category "${c.name}" from Overview`,
          }
        );
        onNotify(`Saved category "${c.name}".`);
      } else if (editModal.kind === 'brand') {
        const b = editModal.data;
        await saveBrand(
          {
            ...b,
            name: b.name.trim() || b.slug,
            tagline: b.tagline.trim() || 'Korean Brand',
            description: b.description.trim() || `${b.name} South Korean brand`,
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated brand "${b.name}" from Overview`,
          }
        );
        onNotify(`Saved brand "${b.name}".`);
      } else if (editModal.kind === 'collection') {
        const col = editModal.data;
        await saveCollection(
          {
            ...col,
            title: col.title.trim() || col.slug,
            description: col.description.trim() || `${col.title} collection`,
          },
          {
            ...actor,
            action: 'update',
            summary: `Updated collection "${col.title}" from Overview`,
          }
        );
        onNotify(`Saved collection "${col.title}".`);
      } else if (editModal.kind === 'website') {
        const w = editModal.data;
        await saveWebsiteSettings(
          {
            ...w,
            id: 'main',
            websiteName: w.websiteName.trim() || 'HI OPPA',
            logoUrl: w.logoUrl.trim() || DEFAULT_WEBSITE_SETTINGS.logoUrl,
            standardShippingFeeLkr: Math.max(0, Number(w.standardShippingFeeLkr ?? 450)),
            outstationShippingFeeLkr: Math.max(0, Number(w.outstationShippingFeeLkr ?? 600)),
            catalogInitialized: true,
          },
          actor
        );
        onNotify('Saved storefront branding, announcement, and delivery pricing.');
      } else if (editModal.kind === 'contact') {
        const ct = editModal.data;
        const numbers = getResolvedContactNumbers(ct);
        const hotlineEntry = numbers.find((n) => n.id === 'company-hotline') || numbers[0];
        const ownerEntry = numbers.find((n) => n.id === 'korean-owner') || numbers[1];
        const waEntry = numbers.find((n) => n.id === 'whatsapp-line') || numbers[2];
        const waDisplay =
          waEntry?.number || ct.whatsappDisplay.trim() || contactSettings.whatsappDisplay;
        await saveContactSettings(
          {
            ...ct,
            id: 'main',
            contactNumbers: numbers,
            companyHotline: hotlineEntry?.number || ct.companyHotline || '+94 77 084 7071',
            koreanOwnerPhone: ownerEntry?.number || ct.koreanOwnerPhone || '+94 77 084 7071',
            primaryPhone: hotlineEntry?.number || ct.companyHotline || '+94 77 084 7071',
            secondaryPhone: ownerEntry?.number || ct.koreanOwnerPhone || '+94 77 084 7071',
            whatsappDisplay: waDisplay,
            whatsappNumber:
              normalizePhoneDigits(ct.whatsappNumber || waDisplay) ||
              normalizePhoneDigits(waDisplay) ||
              contactSettings.whatsappNumber,
            email: ct.email.trim() || contactSettings.email,
            supportEmail: ct.supportEmail.trim() || contactSettings.supportEmail,
            officeAddress: ct.officeAddress.trim() || contactSettings.officeAddress,
          },
          actor
        );
        onNotify('Saved Company Hotline, Korean Owner, WhatsApp, and bank transfer details.');
      }

      setEditModal(null);
    } catch (err) {
      onNotify(toSafeUserMessage(err, 'Unable to save changes.'));
    } finally {
      setSavingModal(false);
    }
  };

  const handleToggleSectionVisible = async (sec: HomepageSection) => {
    if (!actor || busyKey) return;
    setBusyKey(`sec-${sec.id}`);
    try {
      await ensureSyncedBeforeWrite();
      await saveHomepageSection(
        { ...sec, enabled: !sec.enabled },
        {
          ...actor,
          action: 'update',
          summary: `${!sec.enabled ? 'Enabled' : 'Hidden'} homepage section "${sec.title}"`,
        }
      );
      onNotify(`"${sec.title}" is now ${!sec.enabled ? 'visible' : 'hidden'} on the homepage.`);
    } catch (err) {
      onNotify(toSafeUserMessage(err, 'Unable to toggle section.'));
    } finally {
      setBusyKey(null);
    }
  };

  const renderDeleteControls = (
    key: string,
    label: string,
    onConfirmDelete: () => Promise<void>
  ) => {
    if (confirmDeleteKey === key) {
      return (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={busyKey === key}
            onClick={() => void handleDeleteRecord(key, label, onConfirmDelete)}
            className="px-2.5 py-1.5 rounded-lg bg-[#ba1a1a] text-white text-[11px] font-bold hover:opacity-90 disabled:opacity-60"
          >
            {busyKey === key ? 'Removing...' : 'Confirm Remove'}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteKey(null)}
            className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white text-[#4a554a] text-[11px] font-bold"
          >
            Cancel
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setConfirmDeleteKey(key)}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#ba1a1a] text-[#ba1a1a] text-[11px] font-bold transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Remove</span>
      </button>
    );
  };

  return (
    <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5">
      {/* Header & Segmented Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#e6ebe6]">
        <div>
          <h2 className="text-base font-extrabold text-[#171c18]">
            Storefront Content &amp; Temporary Items Manager
          </h2>
          <p className="text-xs text-[#4a554a] mt-0.5">
            Inspect every changeable product image, description, price, banner, category, brand, and
            contact detail currently live on the website—edit, replace, or remove any item directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f5f7f5] rounded-xl border border-[#e6ebe6]">
          {[
            { id: 'products' as const, label: `Products (${displayProducts.length})` },
            { id: 'homepage' as const, label: `Homepage & Banners (${displaySections.length})` },
            {
              id: 'catalog' as const,
              label: `Offers, Categories & Brands (${
                displayOffers.length +
                displayCategories.length +
                displayBrands.length +
                displayCollections.length
              })`,
            },
            { id: 'branding' as const, label: 'Logos, Shipping & Contact' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfirmDeleteKey(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1b5e20] text-white shadow-xs'
                    : 'text-[#4a554a] hover:text-[#171c18]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: PRODUCTS */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by name, brand, description, or SKU..."
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
              >
                <option value="all">All Categories</option>
                {displayCategories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOnlyTemporary((prev) => !prev)}
                className={`px-3 py-2 rounded-lg border text-xs font-bold transition-colors ${
                  onlyTemporary
                    ? 'bg-[#e8f5e9] border-[#1b5e20] text-[#1b5e20]'
                    : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#4a554a]'
                }`}
              >
                {onlyTemporary ? 'Showing Temporary / Sample Only' : 'Filter: Temporary / Sample'}
              </button>
            </div>

            <Link
              href="/admin/products"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add / Replace Full Catalog</span>
            </Link>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="py-12 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] space-y-2">
              <Package className="w-8 h-8 text-[#81c784] mx-auto" />
              <p className="text-xs font-bold text-[#171c18]">No matching products found</p>
              <p className="text-xs text-[#4a554a]">
                Adjust your search or add new Korean products via Manage Products.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#e6ebe6] border border-[#e6ebe6] rounded-xl overflow-hidden">
              {filteredProducts.map((p) => {
                const isSample = p.isSampleData || !firestoreProductIds.has(p.id);
                const deleteKey = `prod:${p.id}`;
                return (
                  <div
                    key={p.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-16 h-16 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                        {p.image ? (
                          <StoreImage
                            src={p.image}
                            alt={p.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-[#717a6d]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#4a554a]">
                          <span className="font-bold text-[#388e3c]">{p.brand}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{p.mainCategoryLabel}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span className="font-mono">{p.sku}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span className={isSample ? 'text-amber-700 font-semibold' : 'text-[#1b5e20] font-semibold'}>
                            {isSample ? 'Temporary / Sample Item' : 'Custom Storefront Item'}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span className="capitalize">{p.status || 'published'}</span>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-3">
                          <h3 className="text-sm font-extrabold text-[#171c18]">{p.name}</h3>
                          <div className="text-sm font-extrabold text-[#1b5e20] tabular-nums">
                            {formatLkr(p.priceLkr)}
                            {p.originalPriceLkr && p.originalPriceLkr > p.priceLkr && (
                              <span className="text-xs text-[#717a6d] line-through ml-2 font-normal">
                                {formatLkr(p.originalPriceLkr)}
                              </span>
                            )}
                          </div>
                          {(() => {
                            const effective = applyActiveOffersToProduct(p, activeOffers);
                            if (effective.priceLkr === p.priceLkr) return null;
                            return (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                                Active Offer Live: {formatLkr(effective.priceLkr)}
                              </span>
                            );
                          })()}
                        </div>

                        <p className="text-xs text-[#4a554a] line-clamp-2 leading-relaxed">
                          {p.shortDescription || p.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'product', product: p })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold transition-colors"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Image</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setEditModal({
                            kind: 'product',
                            data: JSON.parse(JSON.stringify(p)) as Product,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {renderDeleteControls(deleteKey, p.name, async () => {
                        await deleteProduct(p.id, {
                          ...actor!,
                          summary: `Removed product "${p.name}" from Overview`,
                        });
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HOMEPAGE SECTIONS, HERO & BANNERS */}
      {activeTab === 'homepage' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#4a554a]">
            <span>
              Edit Hero video/banner media, headlines, lifestyle card prices, or remove/hide any
              homepage section.
            </span>
            <Link
              href="/admin/homepage"
              className="font-bold text-[#1b5e20] hover:underline shrink-0"
            >
              Open Full Homepage Reorder Builder &rarr;
            </Link>
          </div>

          <div className="divide-y divide-[#e6ebe6] border border-[#e6ebe6] rounded-xl overflow-hidden">
            {displaySections.map((sec) => {
              const deleteKey = `sec:${sec.id}`;
              const slideCount = sec.config.slides?.length || 0;
              const lifestyleCount = sec.config.lifestyleCards?.length || 0;
              const mediaPreview = sec.config.heroImageUrl || sec.config.videoUrl || '';
              return (
                <div
                  key={sec.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div className="w-16 h-16 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-center justify-center shrink-0 overflow-hidden">
                      {sec.config.heroImageUrl ? (
                        <StoreImage
                          src={sec.config.heroImageUrl}
                          alt={sec.title}
                          className="w-full h-full object-cover"
                        />
                      ) : sec.config.videoUrl ? (
                        <Film className="w-6 h-6 text-[#1b5e20]" />
                      ) : (
                        <LayoutTemplate className="w-6 h-6 text-[#388e3c]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#4a554a]">
                        <span className="font-bold text-[#1b5e20]">
                          #{sec.order} {sec.sectionKey}
                        </span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{sec.enabled ? 'Visible on Homepage' : 'Hidden'}</span>
                        {slideCount > 0 && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>{slideCount} hero tabs</span>
                          </>
                        )}
                        {lifestyleCount > 0 && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>{lifestyleCount} price highlight cards</span>
                          </>
                        )}
                        {mediaPreview && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span className="truncate max-w-[200px] font-mono">{mediaPreview}</span>
                          </>
                        )}
                      </div>

                      <h3 className="text-sm font-extrabold text-[#171c18]">{sec.title}</h3>
                      {sec.subtitle && (
                        <div className="text-xs font-semibold text-[#388e3c]">{sec.subtitle}</div>
                      )}
                      {sec.description && (
                        <p className="text-xs text-[#4a554a] line-clamp-2">{sec.description}</p>
                      )}
                      {sec.config.lifestyleCards && sec.config.lifestyleCards.length > 0 && (
                        <div className="text-[11px] text-[#171c18] pt-1">
                          Highlight cards:{' '}
                          {sec.config.lifestyleCards
                            .map((c) => `${c.title} (${c.priceLabel})`)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {sec.sectionKey === 'hero' && (
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'section-video', section: sec })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                      >
                        <Film className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Media</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyKey === `sec-${sec.id}`}
                      onClick={() => void handleToggleSectionVisible(sec)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#4a554a] text-[11px] font-bold"
                    >
                      {sec.enabled ? 'Hide' : 'Show'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setEditModal({
                          kind: 'section',
                          data: JSON.parse(JSON.stringify(sec)) as HomepageSection,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    {renderDeleteControls(deleteKey, sec.title, async () => {
                      await deleteHomepageSection(sec.id, {
                        ...actor!,
                        summary: `Removed homepage section "${sec.title}" from Overview`,
                      });
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: OFFERS, CATEGORIES, BRANDS & COLLECTIONS */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f5f7f5] rounded-lg border border-[#e6ebe6]">
              {[
                { id: 'all' as const, label: 'All' },
                { id: 'offers' as const, label: `Offers (${displayOffers.length})` },
                { id: 'categories' as const, label: `Categories (${displayCategories.length})` },
                { id: 'brands' as const, label: `Brands (${displayBrands.length})` },
                { id: 'collections' as const, label: `Collections (${displayCollections.length})` },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setCatalogSubFilter(sub.id)}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    catalogSubFilter === sub.id
                      ? 'bg-white text-[#1b5e20] shadow-xs'
                      : 'text-[#4a554a] hover:text-[#171c18]'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#e6ebe6] border border-[#e6ebe6] rounded-xl overflow-hidden">
            {/* Offers */}
            {(catalogSubFilter === 'all' || catalogSubFilter === 'offers') &&
              displayOffers.map((offer) => {
                const deleteKey = `offer:${offer.id}`;
                return (
                  <div
                    key={offer.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center shrink-0 overflow-hidden">
                        {offer.bannerImage ? (
                          <StoreImage
                            src={offer.bannerImage}
                            alt={offer.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Tag className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4a554a]">
                          <span className="font-bold text-[#1b5e20]">Promotional Offer</span>
                          <span>&middot;</span>
                          <span className="font-bold text-[#388e3c]">
                            {offer.discountType === 'percentage'
                              ? `${offer.discountValue}% Off`
                              : `Rs. ${offer.discountValue} Off`}
                          </span>
                          <span>&middot;</span>
                          <span>{offer.active ? 'Active' : 'Paused'}</span>
                          <span>&middot;</span>
                          <span>
                            {offer.startDate} to {offer.endDate}
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#171c18]">{offer.title}</h3>
                        {offer.description && (
                          <p className="text-xs text-[#4a554a] line-clamp-2">{offer.description}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'offer', offer })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModal({ kind: 'offer', data: { ...offer } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {renderDeleteControls(deleteKey, offer.title, async () => {
                        await deleteOffer(offer.id, {
                          ...actor!,
                          summary: `Removed offer "${offer.title}" from Overview`,
                        });
                      })}
                    </div>
                  </div>
                );
              })}

            {/* Categories */}
            {(catalogSubFilter === 'all' || catalogSubFilter === 'categories') &&
              displayCategories.map((cat) => {
                const catId = cat.id || cat.slug;
                const deleteKey = `cat:${catId}`;
                return (
                  <div
                    key={catId}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] flex items-center justify-center shrink-0 overflow-hidden">
                        {cat.image ? (
                          <StoreImage
                            src={cat.image}
                            alt={cat.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FolderTree className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4a554a]">
                          <span className="font-bold text-[#1b5e20]">Category</span>
                          <span>&middot;</span>
                          <span>/{cat.slug}</span>
                          <span>&middot;</span>
                          <span>{cat.subtitle}</span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#171c18]">{cat.name}</h3>
                        <p className="text-xs text-[#4a554a] line-clamp-2">{cat.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'category', category: cat })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModal({ kind: 'category', data: { ...cat } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {renderDeleteControls(deleteKey, cat.name, async () => {
                        await deleteCategory(catId, {
                          ...actor!,
                          summary: `Removed category "${cat.name}" from Overview`,
                        });
                      })}
                    </div>
                  </div>
                );
              })}

            {/* Brands */}
            {(catalogSubFilter === 'all' || catalogSubFilter === 'brands') &&
              displayBrands.map((brand) => {
                const brandId = brand.id || brand.slug;
                const deleteKey = `brand:${brandId}`;
                return (
                  <div
                    key={brandId}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] flex items-center justify-center shrink-0 overflow-hidden p-1">
                        {brand.logoImage ? (
                          <StoreImage
                            src={brand.logoImage}
                            alt={brand.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <Award className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4a554a]">
                          <span className="font-bold text-[#1b5e20]">Korean Brand</span>
                          <span>&middot;</span>
                          <span>{brand.tagline}</span>
                          <span>&middot;</span>
                          <span>{brand.countryOrigin}</span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#171c18]">{brand.name}</h3>
                        <p className="text-xs text-[#4a554a] line-clamp-2">{brand.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setQuickMediaTarget({ kind: 'brand', brand, field: 'logoImage' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Logo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModal({ kind: 'brand', data: { ...brand } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {renderDeleteControls(deleteKey, brand.name, async () => {
                        await deleteBrand(brandId, {
                          ...actor!,
                          summary: `Removed brand "${brand.name}" from Overview`,
                        });
                      })}
                    </div>
                  </div>
                );
              })}

            {/* Collections */}
            {(catalogSubFilter === 'all' || catalogSubFilter === 'collections') &&
              displayCollections.map((col) => {
                const deleteKey = `col:${col.id}`;
                return (
                  <div
                    key={col.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/60"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] flex items-center justify-center shrink-0 overflow-hidden">
                        {col.image ? (
                          <StoreImage
                            src={col.image}
                            alt={col.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Layers className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4a554a]">
                          <span className="font-bold text-[#1b5e20]">Collection</span>
                          <span>&middot;</span>
                          <span>{col.productIds.length} products</span>
                          <span>&middot;</span>
                          <span>{col.status}</span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#171c18]">{col.title}</h3>
                        <p className="text-xs text-[#4a554a] line-clamp-2">{col.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'collection', collection: col })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#388e3c]" />
                        <span>Replace Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModal({ kind: 'collection', data: { ...col } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {renderDeleteControls(deleteKey, col.title, async () => {
                        await deleteCollection(col.id, {
                          ...actor!,
                          summary: `Removed collection "${col.title}" from Overview`,
                        });
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* TAB 4: BRANDING LOGOS, SHIPPING PRICES & CONTACT */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Logos & Storefront Copy */}
          <div className="rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#1b5e20]" />
                <h3 className="text-sm font-extrabold text-[#171c18]">
                  Storefront Logos, Copy &amp; Delivery Rates
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditModal({ kind: 'website', data: { ...websiteSettings } })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Details</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'logoUrl' as const, label: 'Primary Logo', val: websiteSettings.logoUrl },
                {
                  key: 'hetlLogoUrl' as const,
                  label: 'HETL Logo',
                  val: websiteSettings.hetlLogoUrl || '',
                },
                {
                  key: 'faviconUrl' as const,
                  label: 'Favicon',
                  val: websiteSettings.faviconUrl || '',
                },
              ].map((logoItem) => (
                <div
                  key={logoItem.key}
                  className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex flex-col gap-2"
                >
                  <div className="h-14 bg-white rounded-lg border border-[#e6ebe6] flex items-center justify-center p-2">
                    {logoItem.val ? (
                      <StoreImage
                        src={logoItem.val}
                        alt={logoItem.label}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#717a6d]" />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-[#171c18] truncate">
                      {logoItem.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setQuickMediaTarget({ kind: 'website', field: logoItem.key })
                      }
                      className="text-[11px] font-bold text-[#1b5e20] hover:underline"
                    >
                      Replace
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs pt-1">
              <div className="flex items-center justify-between gap-2 py-1 border-b border-[#e6ebe6]">
                <span className="text-[#4a554a] font-semibold">Announcement Banner</span>
                <span className="text-[#171c18] font-bold text-right truncate max-w-[260px]">
                  {websiteSettings.announcementEnabled
                    ? websiteSettings.announcementText
                    : 'Disabled'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-[#e6ebe6]">
                <span className="text-[#4a554a] font-semibold">Colombo / Western Shipping</span>
                <span className="text-[#1b5e20] font-extrabold tabular-nums">
                  {formatLkr(websiteSettings.standardShippingFeeLkr ?? 450)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-[#4a554a] font-semibold">Outstation Delivery Fee</span>
                <span className="text-[#1b5e20] font-extrabold tabular-nums">
                  {formatLkr(websiteSettings.outstationShippingFeeLkr ?? 600)}
                </span>
              </div>
            </div>
          </div>

          {/* Contact & Bank Details */}
          <div className="rounded-xl border border-[#e6ebe6] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e6ebe6]">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#1b5e20]" />
                <h3 className="text-sm font-extrabold text-[#171c18]">
                  Contact Numbers &amp; Bank Details
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/admin/contact"
                  className="px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:border-[#1b5e20] text-[#171c18] text-[11px] font-bold"
                >
                  Full Manager
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setEditModal({
                      kind: 'contact',
                      data: JSON.parse(
                        JSON.stringify({
                          ...contactSettings,
                          contactNumbers: resolvedContactNumbers,
                        })
                      ) as ContactSettings,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Details</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="py-1.5 border-b border-[#e6ebe6] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#4a554a] font-semibold">
                    Official Phone &amp; WhatsApp Lines ({resolvedContactNumbers.length})
                  </span>
                  <span className="font-mono font-bold text-[#1b5e20] text-[11px]">
                    WA Checkout: {contactSettings.whatsappDisplay}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {resolvedContactNumbers.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#f0f5ee] text-[#1b5e20] text-[11px]"
                    >
                      <span className="font-semibold">{entry.label}</span>
                      <span className="font-mono font-bold text-[#171c18]">{entry.number}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-[#e6ebe6]">
                <span className="text-[#4a554a] font-semibold">Contact Email</span>
                <span className="font-bold text-[#171c18]">{contactSettings.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-[#e6ebe6]">
                <span className="text-[#4a554a] font-semibold">Headquarters</span>
                <span className="font-semibold text-[#171c18] text-right truncate max-w-[260px]">
                  {contactSettings.officeAddress}, {contactSettings.city}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-[#e6ebe6]">
                <span className="text-[#4a554a] font-semibold">Primary Bank Account</span>
                <span className="font-mono font-bold text-[#171c18] text-right">
                  {contactSettings.primaryBank.bankName} ({contactSettings.primaryBank.accountNumber})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-[#4a554a] font-semibold">Secondary Bank Account</span>
                <span className="font-mono font-bold text-[#171c18] text-right">
                  {contactSettings.secondaryBank.bankName} ({contactSettings.secondaryBank.accountNumber})
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED QUICK EDIT / REPLACE MODAL */}
      {editModal && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setEditModal(null)}
          />
          <form
            onSubmit={handleSaveEditModal}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editModal.kind === 'product'
                  ? `Edit Product: ${editModal.data.name}`
                  : editModal.kind === 'section'
                  ? `Edit Section: ${editModal.data.title}`
                  : editModal.kind === 'offer'
                  ? `Edit Offer: ${editModal.data.title}`
                  : editModal.kind === 'category'
                  ? `Edit Category: ${editModal.data.name}`
                  : editModal.kind === 'brand'
                  ? `Edit Brand: ${editModal.data.name}`
                  : editModal.kind === 'collection'
                  ? `Edit Collection: ${editModal.data.title}`
                  : editModal.kind === 'website'
                  ? 'Edit Storefront Branding, Announcement & Delivery Rates'
                  : 'Edit Contact & Checkout Bank Accounts'}
              </h3>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {/* Product Quick Edit */}
              {editModal.kind === 'product' && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-16 h-16 rounded-lg bg-white border border-[#e6ebe6] flex items-center justify-center p-1 shrink-0 overflow-hidden">
                        {editModal.data.image ? (
                          <StoreImage
                            src={editModal.data.image}
                            alt={editModal.data.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-[#717a6d]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <label className="font-bold text-[#171c18] block">
                          Main Product Image URL
                        </label>
                        <input
                          type="text"
                          value={editModal.data.image || ''}
                          onChange={(e) =>
                            setEditModal({
                              kind: 'product',
                              data: { ...editModal.data, image: e.target.value },
                            })
                          }
                          onBlur={(e) =>
                            setEditModal({
                              kind: 'product',
                              data: {
                                ...editModal.data,
                                image: normalizeExternalImageUrl(e.target.value.trim()),
                              },
                            })
                          }
                          placeholder="/assets/... or Google / Facebook / https:// URL"
                          className="w-full bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 font-mono"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQuickMediaTarget({ kind: 'modal-product' })}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#1b5e20] text-white font-bold"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Upload / Pick</span>
                      </button>
                      {editModal.data.image && (
                        <button
                          type="button"
                          onClick={() => {
                            const removedUrl = editModal.data.image;
                            const nextGallery = (editModal.data.gallery || []).filter(
                              (url) => url && url !== removedUrl
                            );
                            const nextMeta = (editModal.data.galleryMeta || []).filter(
                              (m) => m.url && m.url !== removedUrl
                            );
                            const nextMain = nextGallery[0] || nextMeta[0]?.url || '';
                            setEditModal({
                              kind: 'product',
                              data: {
                                ...editModal.data,
                                image: nextMain,
                                gallery: nextGallery,
                                galleryMeta: nextMeta.map((m, idx) => ({
                                  ...m,
                                  isMain: idx === 0,
                                })),
                              },
                            });
                          }}
                          className="px-2.5 py-2 rounded-lg border border-[#e6ebe6] bg-white text-[#ba1a1a] font-bold"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Product Name *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.name}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: { ...editModal.data, name: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Badge Label</label>
                      <input
                        type="text"
                        value={editModal.data.badge || ''}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: { ...editModal.data, badge: e.target.value },
                          })
                        }
                        placeholder="e.g. BEST SELLER, NEW"
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Selling Price (LKR) *</label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editModal.data.priceLkr}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: { ...editModal.data, priceLkr: Number(e.target.value) },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">
                        Original / Compare Price (LKR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editModal.data.originalPriceLkr || ''}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: {
                              ...editModal.data,
                              originalPriceLkr: e.target.value ? Number(e.target.value) : undefined,
                            },
                          })
                        }
                        placeholder="Optional compare price"
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Availability</label>
                      <select
                        value={editModal.data.availabilityStatus}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: {
                              ...editModal.data,
                              availabilityStatus: e.target.value as AvailabilityStatus,
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      >
                        <option value="in_stock">In Stock</option>
                        <option value="low_stock">Low Stock</option>
                        <option value="preorder">Pre-Order</option>
                        <option value="out_of_stock">Out of Stock</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Visibility Status</label>
                      <select
                        value={editModal.data.status || 'published'}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'product',
                            data: {
                              ...editModal.data,
                              status: e.target.value as CmsStatus,
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      >
                        <option value="published">Published (Live)</option>
                        <option value="draft">Draft (Hidden)</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold block mb-1">Short Description *</label>
                    <input
                      type="text"
                      required
                      value={editModal.data.shortDescription}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'product',
                          data: { ...editModal.data, shortDescription: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>

                  <div>
                    <label className="font-bold block mb-1">Full Description</label>
                    <textarea
                      rows={4}
                      value={editModal.data.description}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'product',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                </>
              )}

              {/* Homepage Section Quick Edit */}
              {editModal.kind === 'section' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Section Title *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.title}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'section',
                            data: { ...editModal.data, title: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Subtitle / Eyebrow</label>
                      <input
                        type="text"
                        value={editModal.data.subtitle || ''}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'section',
                            data: { ...editModal.data, subtitle: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Section Description</label>
                    <textarea
                      rows={3}
                      value={editModal.data.description || ''}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'section',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>

                  {editModal.data.sectionKey === 'hero' && (
                    <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#171c18]">Hero Media &amp; Slides</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setQuickMediaTarget({ kind: 'modal-section-video' })}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                          >
                            Replace Video URL
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickMediaTarget({ kind: 'modal-section-image' })}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                          >
                            Pick Hero Image
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={editModal.data.config.videoUrl || HERO_DEFAULT_VIDEO_URL}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'section',
                            data: {
                              ...editModal.data,
                              config: { ...editModal.data.config, videoUrl: e.target.value },
                            },
                          })
                        }
                        className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                      />
                      {(editModal.data.config.slides || []).map((slide, sIdx) => (
                        <div
                          key={slide.id}
                          className="p-3 bg-white rounded-lg border border-[#e6ebe6] space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#1b5e20]">
                              Slide #{sIdx + 1}: {slide.tabLabel}
                            </span>
                            {(editModal.data.config.slides || []).length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextSlides = (editModal.data.config.slides || []).filter(
                                    (_, i) => i !== sIdx
                                  );
                                  setEditModal({
                                    kind: 'section',
                                    data: {
                                      ...editModal.data,
                                      config: { ...editModal.data.config, slides: nextSlides },
                                    },
                                  });
                                }}
                                className="text-[#ba1a1a] font-bold"
                              >
                                Remove Slide
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={slide.headlineLine1}
                              onChange={(e) => {
                                const slides = [...(editModal.data.config.slides || [])];
                                slides[sIdx] = { ...slide, headlineLine1: e.target.value };
                                setEditModal({
                                  kind: 'section',
                                  data: {
                                    ...editModal.data,
                                    config: { ...editModal.data.config, slides },
                                  },
                                });
                              }}
                              placeholder="Headline Line 1"
                              className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                            />
                            <input
                              type="text"
                              value={slide.headlineHighlight}
                              onChange={(e) => {
                                const slides = [...(editModal.data.config.slides || [])];
                                slides[sIdx] = { ...slide, headlineHighlight: e.target.value };
                                setEditModal({
                                  kind: 'section',
                                  data: {
                                    ...editModal.data,
                                    config: { ...editModal.data.config, slides },
                                  },
                                });
                              }}
                              placeholder="Highlight Text"
                              className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={slide.copy}
                            onChange={(e) => {
                              const slides = [...(editModal.data.config.slides || [])];
                              slides[sIdx] = { ...slide, copy: e.target.value };
                              setEditModal({
                                kind: 'section',
                                data: {
                                  ...editModal.data,
                                  config: { ...editModal.data.config, slides },
                                },
                              });
                            }}
                            className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {editModal.data.config.lifestyleCards &&
                    editModal.data.config.lifestyleCards.length > 0 && (
                      <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                        <div className="font-bold text-[#171c18]">
                          Lifestyle Highlight Cards (Descriptions &amp; Prices)
                        </div>
                        {editModal.data.config.lifestyleCards.map((card, cIdx) => (
                          <div
                            key={card.id}
                            className="p-3 bg-white rounded-lg border border-[#e6ebe6] space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[#1b5e20]">{card.title}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (editModal.data.config.lifestyleCards || []).filter(
                                    (_, i) => i !== cIdx
                                  );
                                  setEditModal({
                                    kind: 'section',
                                    data: {
                                      ...editModal.data,
                                      config: { ...editModal.data.config, lifestyleCards: next },
                                    },
                                  });
                                }}
                                className="text-[#ba1a1a] font-bold"
                              >
                                Remove Card
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={card.title}
                                onChange={(e) => {
                                  const cards = [...(editModal.data.config.lifestyleCards || [])];
                                  cards[cIdx] = { ...card, title: e.target.value };
                                  setEditModal({
                                    kind: 'section',
                                    data: {
                                      ...editModal.data,
                                      config: { ...editModal.data.config, lifestyleCards: cards },
                                    },
                                  });
                                }}
                                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                              />
                              <input
                                type="text"
                                value={card.priceLabel}
                                onChange={(e) => {
                                  const cards = [...(editModal.data.config.lifestyleCards || [])];
                                  cards[cIdx] = { ...card, priceLabel: e.target.value };
                                  setEditModal({
                                    kind: 'section',
                                    data: {
                                      ...editModal.data,
                                      config: { ...editModal.data.config, lifestyleCards: cards },
                                    },
                                  });
                                }}
                                placeholder="e.g. From Rs. 2,400"
                                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 font-bold"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={card.description}
                              onChange={(e) => {
                                const cards = [...(editModal.data.config.lifestyleCards || [])];
                                cards[cIdx] = { ...card, description: e.target.value };
                                setEditModal({
                                  kind: 'section',
                                  data: {
                                    ...editModal.data,
                                    config: { ...editModal.data.config, lifestyleCards: cards },
                                  },
                                });
                              }}
                              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                </>
              )}

              {/* Offer Quick Edit */}
              {editModal.kind === 'offer' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Offer Title *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.title}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'offer',
                            data: { ...editModal.data, title: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Discount Value</label>
                      <input
                        type="number"
                        min={0}
                        value={editModal.data.discountValue}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'offer',
                            data: { ...editModal.data, discountValue: Number(e.target.value) },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-bold tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={editModal.data.description || ''}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'offer',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                    <label className="inline-flex items-center gap-2 font-bold">
                      <input
                        type="checkbox"
                        checked={editModal.data.active}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'offer',
                            data: { ...editModal.data, active: e.target.checked },
                          })
                        }
                        className="w-4 h-4 accent-[#1b5e20]"
                      />
                      <span>Offer Active</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setQuickMediaTarget({ kind: 'modal-offer' })}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace Banner Image
                    </button>
                  </div>
                </div>
              )}

              {/* Category Quick Edit */}
              {editModal.kind === 'category' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Category Name *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.name}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'category',
                            data: { ...editModal.data, name: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Subtitle</label>
                      <input
                        type="text"
                        value={editModal.data.subtitle}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'category',
                            data: { ...editModal.data, subtitle: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={editModal.data.description}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'category',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                    <span className="truncate font-semibold max-w-xs">
                      Image: {editModal.data.image || 'None selected'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickMediaTarget({ kind: 'modal-category' })}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace Category Image
                    </button>
                  </div>
                </div>
              )}

              {/* Brand Quick Edit */}
              {editModal.kind === 'brand' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Brand Name *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.name}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'brand',
                            data: { ...editModal.data, name: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Tagline</label>
                      <input
                        type="text"
                        value={editModal.data.tagline}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'brand',
                            data: { ...editModal.data, tagline: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={editModal.data.description}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'brand',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setQuickMediaTarget({ kind: 'modal-brand', field: 'logoImage' })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace Brand Logo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQuickMediaTarget({ kind: 'modal-brand', field: 'coverImage' })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace Brand Cover
                    </button>
                  </div>
                </div>
              )}

              {/* Collection Quick Edit */}
              {editModal.kind === 'collection' && (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold block mb-1">Collection Title *</label>
                    <input
                      type="text"
                      required
                      value={editModal.data.title}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'collection',
                          data: { ...editModal.data, title: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={editModal.data.description}
                      onChange={(e) =>
                        setEditModal({
                          kind: 'collection',
                          data: { ...editModal.data, description: e.target.value },
                        })
                      }
                      className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickMediaTarget({ kind: 'modal-collection' })}
                    className="px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] font-bold"
                  >
                    Replace Cover Image
                  </button>
                </div>
              )}

              {/* Website Branding & Delivery Pricing Edit */}
              {editModal.kind === 'website' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">Website Name *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.websiteName}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'website',
                            data: { ...editModal.data, websiteName: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Announcement Text</label>
                      <input
                        type="text"
                        value={editModal.data.announcementText}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'website',
                            data: { ...editModal.data, announcementText: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">
                        Colombo / Western Delivery Fee (LKR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editModal.data.standardShippingFeeLkr ?? 450}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'website',
                            data: {
                              ...editModal.data,
                              standardShippingFeeLkr: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">
                        Outstation Delivery Fee (LKR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editModal.data.outstationShippingFeeLkr ?? 600}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'website',
                            data: {
                              ...editModal.data,
                              outstationShippingFeeLkr: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setQuickMediaTarget({ kind: 'modal-website', field: 'logoUrl' })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace Primary Logo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQuickMediaTarget({ kind: 'modal-website', field: 'hetlLogoUrl' })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      Replace HETL Logo
                    </button>
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editModal.data.announcementEnabled}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'website',
                            data: { ...editModal.data, announcementEnabled: e.target.checked },
                          })
                        }
                        className="w-4 h-4 accent-[#1b5e20]"
                      />
                      <span className="font-bold">Show Announcement Bar</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Contact & Bank Quick Edit */}
              {editModal.kind === 'contact' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-[#f0f5ee] border border-[#a5d6a7]/60 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold uppercase text-[11px] text-[#1b5e20]">
                        3 Official Phone Numbers (Company Hotline, Korean Owner, WhatsApp)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const existingList = getResolvedContactNumbers(editModal.data);
                          const nextEntry: ContactNumberEntry = {
                            id: `line_${Date.now().toString(36).slice(-4)}`,
                            label: 'Additional Contact Line',
                            number: '+94 77 000 0000',
                            type: 'both',
                            isPrimary: false,
                          };
                          setEditModal({
                            kind: 'contact',
                            data: {
                              ...editModal.data,
                              contactNumbers: [...existingList, nextEntry],
                            },
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1b5e20] text-white text-[10px] font-bold uppercase"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Extra</span>
                      </button>
                    </div>
                    <div className="space-y-2">
                      {getResolvedContactNumbers(editModal.data).map((entry) => {
                        const isCoreLine =
                          entry.id === 'company-hotline' ||
                          entry.id === 'korean-owner' ||
                          entry.id === 'whatsapp-line';
                        return (
                          <div
                            key={entry.id}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-[#e6ebe6]"
                          >
                            <input
                              type="text"
                              value={entry.label}
                              readOnly={isCoreLine}
                              onChange={(e) => {
                                const nextList = getResolvedContactNumbers(editModal.data).map((item) =>
                                  item.id === entry.id ? { ...item, label: e.target.value } : item
                                );
                                setEditModal({
                                  kind: 'contact',
                                  data: { ...editModal.data, contactNumbers: nextList },
                                });
                              }}
                              placeholder="Label"
                              className={`sm:col-span-4 border border-[#e6ebe6] rounded px-2.5 py-1.5 font-semibold ${
                                isCoreLine ? 'bg-[#e8f5e9]/60 text-[#1b5e20]' : 'bg-[#f5f7f5]'
                              }`}
                            />
                            <input
                              type="text"
                              value={entry.number}
                              onChange={(e) => {
                                const val = e.target.value;
                                const nextList = getResolvedContactNumbers(editModal.data).map((item) =>
                                  item.id === entry.id ? { ...item, number: val } : item
                                );
                                const patched: ContactSettings = {
                                  ...editModal.data,
                                  contactNumbers: nextList,
                                };
                                if (entry.id === 'company-hotline') {
                                  patched.companyHotline = val;
                                  patched.primaryPhone = val;
                                } else if (entry.id === 'korean-owner') {
                                  patched.koreanOwnerPhone = val;
                                  patched.secondaryPhone = val;
                                } else if (entry.id === 'whatsapp-line') {
                                  patched.whatsappDisplay = val;
                                  const digits = normalizePhoneDigits(val);
                                  if (digits) patched.whatsappNumber = digits;
                                }
                                setEditModal({
                                  kind: 'contact',
                                  data: patched,
                                });
                              }}
                              placeholder="+94 77..."
                              className="sm:col-span-4 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 font-mono font-bold"
                            />
                            <select
                              value={entry.type}
                              disabled={entry.id === 'whatsapp-line'}
                              onChange={(e) => {
                                const nextList = getResolvedContactNumbers(editModal.data).map((item) =>
                                  item.id === entry.id
                                    ? {
                                        ...item,
                                        type: e.target.value as ContactNumberEntry['type'],
                                      }
                                    : item
                                );
                                setEditModal({
                                  kind: 'contact',
                                  data: { ...editModal.data, contactNumbers: nextList },
                                });
                              }}
                              className="sm:col-span-3 bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2 py-1.5"
                            >
                              <option value="both">Call &amp; WA</option>
                              <option value="phone">Voice Call</option>
                              <option value="whatsapp">WhatsApp</option>
                            </select>
                            <div className="sm:col-span-1 flex items-center justify-end">
                              {isCoreLine ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-[#e8f5e9] text-[#1b5e20]">
                                  Core
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const remaining = getResolvedContactNumbers(editModal.data).filter(
                                      (item) => item.id !== entry.id
                                    );
                                    setEditModal({
                                      kind: 'contact',
                                      data: { ...editModal.data, contactNumbers: remaining },
                                    });
                                  }}
                                  className="p-1 text-[#ba1a1a] hover:bg-[#ffdad6]/40 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold block mb-1">WhatsApp Order Digits (E.164) *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.whatsappNumber}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: { ...editModal.data, whatsappNumber: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">WhatsApp Button Label</label>
                      <input
                        type="text"
                        value={editModal.data.whatsappButtonLabel}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: { ...editModal.data, whatsappButtonLabel: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Contact Email *</label>
                      <input
                        type="email"
                        required
                        value={editModal.data.email}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: {
                              ...editModal.data,
                              email: e.target.value,
                              supportEmail: e.target.value,
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Headquarters Address *</label>
                      <input
                        type="text"
                        required
                        value={editModal.data.officeAddress}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: { ...editModal.data, officeAddress: e.target.value },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Primary Bank Account No.</label>
                      <input
                        type="text"
                        value={editModal.data.primaryBank.accountNumber}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: {
                              ...editModal.data,
                              primaryBank: {
                                ...editModal.data.primaryBank,
                                accountNumber: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Secondary Bank Account No.</label>
                      <input
                        type="text"
                        value={editModal.data.secondaryBank.accountNumber}
                        onChange={(e) =>
                          setEditModal({
                            kind: 'contact',
                            data: {
                              ...editModal.data,
                              secondaryBank: {
                                ...editModal.data.secondaryBank,
                                accountNumber: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] bg-white text-[#4a554a] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingModal ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MEDIA PICKER FOR IMAGE / VIDEO REPLACEMENT */}
      <MediaPickerModal
        open={quickMediaTarget !== null}
        onClose={() => setQuickMediaTarget(null)}
        defaultMediaType={
          quickMediaTarget?.kind === 'section-video' ||
          quickMediaTarget?.kind === 'modal-section-video'
            ? 'video'
            : quickMediaTarget?.kind === 'category' || quickMediaTarget?.kind === 'modal-category'
            ? 'category'
            : quickMediaTarget?.kind === 'brand' || quickMediaTarget?.kind === 'modal-brand'
            ? 'brand'
            : quickMediaTarget?.kind === 'collection' ||
              quickMediaTarget?.kind === 'modal-collection'
            ? 'collection'
            : quickMediaTarget?.kind === 'website' || quickMediaTarget?.kind === 'modal-website'
            ? 'logo'
            : 'product'
        }
        accept={
          quickMediaTarget?.kind === 'section-video' ||
          quickMediaTarget?.kind === 'modal-section-video'
            ? 'all'
            : 'image'
        }
        title="Replace Website Asset"
        onSelect={(url, item) => {
          void handleQuickImageApply(url, item);
        }}
      />
    </section>
  );
}
