'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  Film,
  GripVertical,
  ImagePlus,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaPickerModal } from '@/components/admin/MediaPickerModal';
import { useAdminAuth } from '@/lib/admin-auth';
import { DEFAULT_HOMEPAGE_SECTIONS } from '@/lib/cms-defaults';
import {
  reorderHomepageSections,
  resolveHeroVideoUrl,
  saveHomepageSection,
  subscribeAdminCollection,
} from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import {
  BrandMeta,
  CategoryMeta,
  CmsStatus,
  HeroSlideConfig,
  HomepageSection,
  Product,
} from '@/lib/types';

function HomepageBuilderContent() {
  const { user } = useAdminAuth();
  const [sections, setSections] = useState<HomepageSection[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [brands, setBrands] = useState<BrandMeta[]>([]);

  const [editing, setEditing] = useState<HomepageSection | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mediaPickerTarget, setMediaPickerTarget] = useState<
    { type: 'hero-video' | 'hero-image' } | { type: 'slide'; slideIdx: number; mediaType: 'video' | 'image' } | null
  >(null);

  useEffect(() => {
    const unsubs = [
      subscribeAdminCollection<HomepageSection>('homepageSections', (list) => {
        const base =
          list.length > 0
            ? [...list].sort((a, b) => a.order - b.order)
            : [...DEFAULT_HOMEPAGE_SECTIONS];
        setSections(
          base.map((sec) => {
            if (sec.sectionKey === 'hero') {
              return {
                ...sec,
                config: {
                  ...sec.config,
                  videoUrl: resolveHeroVideoUrl(sec.config?.videoUrl),
                },
              };
            }
            if (sec.sectionKey === 'trust-benefits' && sec.config?.trustCards) {
              return {
                ...sec,
                config: {
                  ...sec.config,
                  trustCards: sec.config.trustCards.map((card) => {
                    const lowerTitle = card.title.trim().toLowerCase();
                    if (card.id === 'support' || lowerTitle === 'colombo support') {
                      return {
                        ...card,
                        title: lowerTitle === 'colombo support' ? 'Matara Headquarters' : card.title,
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
                      return {
                        ...card,
                        title:
                          lowerTitle === '100% genuine origin' ||
                          lowerTitle === '100% genuine korion products'
                            ? '100% Genuine Korean Products'
                            : card.title,
                        highlights: rawHighlights.map((item) => {
                          const lower = item.trim().toLowerCase();
                          if (lower === 'korian cosmetics') return 'Korean Cosmetics';
                          if (lower === 'food items') return 'Korean Food Items';
                          if (lower === 'global products') return 'Korean Lifestyle Goods';
                          return item;
                        }),
                      };
                    }
                    if (card.id === 'shielded' || lowerTitle === 'temperature-shielded') {
                      const rawHighlights =
                        card.highlights && card.highlights.length > 0
                          ? card.highlights
                          : ['Packed 100% securely', 'No damage', 'Verified Quality Assurance'];
                      return {
                        ...card,
                        highlights: rawHighlights.map((item) =>
                          item.trim().toLowerCase() === 'possesses maximum quality'
                            ? 'Verified Quality Assurance'
                            : item
                        ),
                      };
                    }
                    if (card.id === 'delivery' || lowerTitle === 'islandwide delivery') {
                      const hasLegacyCopy =
                        !card.description ||
                        card.description.includes('Fast 2–4 day tracked dispatch') ||
                        card.description.includes('Rs. 450') ||
                        card.description.includes('Rs. 600');
                      return {
                        ...card,
                        description: hasLegacyCopy
                          ? 'Determined based on the weight of the products.'
                          : card.description,
                      };
                    }
                    return card;
                  }),
                },
              };
            }
            return sec;
          })
        );
      }),
      subscribeAdminCollection<Product>('products', setProducts),
      subscribeAdminCollection<CategoryMeta>('categories', setCategories),
      subscribeAdminCollection<BrandMeta>('brands', setBrands),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const orderedSections = useMemo(
    () => [...sections].sort((a, b) => a.order - b.order),
    [sections]
  );

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const persistOrder = async (nextList: HomepageSection[]) => {
    if (!actor) return;
    const prevSections = sections;
    const reindexed = nextList.map((s, idx) => ({ ...s, order: idx + 1 }));
    setError(null);
    setSections(reindexed);
    try {
      await reorderHomepageSections(reindexed, actor);
      setNotice('Homepage section order saved to Firestore.');
    } catch (err) {
      setSections(prevSections);
      setError(toSafeUserMessage(err, 'Unable to save homepage section order.'));
    }
  };

  const moveSection = async (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= orderedSections.length) return;
    const copy = [...orderedSections];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    await persistOrder(copy);
  };

  const toggleEnabled = async (sec: HomepageSection) => {
    if (!actor) return;
    setError(null);
    try {
      await saveHomepageSection(
        { ...sec, enabled: !sec.enabled },
        {
          ...actor,
          action: 'update',
          summary: `${!sec.enabled ? 'Enabled' : 'Disabled'} homepage section "${sec.title}"`,
        }
      );
      setNotice(`${sec.title} ${!sec.enabled ? 'enabled' : 'hidden'} on homepage.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update homepage section visibility.'));
    }
  };

  const handleSaveEditing = async (statusOverride?: CmsStatus) => {
    if (!editing || !actor) return;
    setSaving(true);
    setError(null);
    try {
      const payload: HomepageSection = {
        ...editing,
        title: editing.title.trim() || editing.sectionKey,
        status: statusOverride || editing.status || 'published',
      };
      await saveHomepageSection(payload, {
        ...actor,
        action: statusOverride === 'published' ? 'publish' : 'update',
        summary: `Updated homepage section "${payload.title}" (${payload.status})`,
      });
      setNotice(`Saved homepage section "${payload.title}" (${payload.status}).`);
      setEditing(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save homepage section.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Homepage Management & Builder"
      subtitle="Reorder homepage sections via drag-and-drop or arrows, edit Hero media, curated picks, and toggle section visibility."
      actions={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <span className="text-xs text-[#4a554a]">
            Drag any section card or click Edit to customize content
          </span>
          <Link
            href="/?preview=1"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Homepage</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#ba1a1a] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="space-y-3">
          {orderedSections.map((sec, idx) => (
            <div
              key={sec.id}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={async () => {
                if (dragIndex === null || dragIndex === idx) return;
                const copy = [...orderedSections];
                const [dragged] = copy.splice(dragIndex, 1);
                copy.splice(idx, 0, dragged);
                setDragIndex(null);
                await persistOrder(copy);
              }}
              className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                dragIndex === idx ? 'border-[#1b5e20] bg-[#e8f5e9]/30' : 'border-[#e6ebe6]'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-[#f5f7f5] text-[#4a554a] cursor-grab shrink-0">
                  <GripVertical className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#f0f5ee] text-[#1b5e20]">
                      #{idx + 1} &bull; {sec.sectionKey}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        sec.status === 'published'
                          ? 'bg-[#e8f5e9] text-[#1b5e20]'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {sec.status}
                    </span>
                    {!sec.enabled && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#ffdad6]/60 text-[#ba1a1a]">
                        Hidden
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[#171c18] truncate">
                    {sec.title}
                  </h3>
                  {sec.subtitle && (
                    <p className="text-xs text-[#4a554a] truncate">{sec.subtitle}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSection(idx, -1)}
                  title="Move Up"
                  className="p-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:border-[#1b5e20] disabled:opacity-30"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === orderedSections.length - 1}
                  onClick={() => moveSection(idx, 1)}
                  title="Move Down"
                  className="p-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:border-[#1b5e20] disabled:opacity-30"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleEnabled(sec)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase border transition-colors ${
                    sec.enabled
                      ? 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
                      : 'bg-white border-[#e6ebe6] text-[#4a554a]'
                  }`}
                >
                  {sec.enabled ? 'Visible' : 'Hidden'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(JSON.parse(JSON.stringify(sec)) as HomepageSection)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold uppercase"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Content</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LayoutTemplate className="w-5 h-5 text-[#1b5e20]" />
                <h2 className="text-base font-extrabold text-[#171c18]">
                  Edit Section: {editing.title}
                </h2>
              </div>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-[#4a554a]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold block mb-1">Section Title</label>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Eyebrow / Subtitle</label>
                  <input
                    type="text"
                    value={editing.subtitle || ''}
                    onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                    className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Section Description</label>
                <textarea
                  rows={2}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
                />
              </div>

              {/* Hero Section Controls */}
              {editing.sectionKey === 'hero' && (
                <div className="space-y-4 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold uppercase text-[11px] text-[#1b5e20]">
                      Hero Media &amp; Pillar Tabs
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMediaPickerTarget({ type: 'hero-video' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-white border border-[#e6ebe6] font-bold text-[#1b5e20]"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>Pick Background Video</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMediaPickerTarget({ type: 'hero-image' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-white border border-[#e6ebe6] font-bold text-[#1b5e20]"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Pick Fallback Image</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold block mb-1">Default Background Video URL</label>
                    <input
                      type="text"
                      value={editing.config.videoUrl || ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          config: { ...editing.config, videoUrl: e.target.value },
                        })
                      }
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>

                  <div className="space-y-3">
                    {(editing.config.slides || []).map((slide, sIdx) => (
                      <div
                        key={slide.id}
                        className="bg-white rounded-xl border border-[#e6ebe6] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-[#1b5e20]">
                            Hero Slide #{sIdx + 1}: {slide.tabLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSlides = (editing.config.slides || []).filter(
                                (_, i) => i !== sIdx
                              );
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            className="text-[#ba1a1a]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={slide.tabLabel}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, tabLabel: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="Tab Label"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            value={slide.headlineLine1}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, headlineLine1: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="Headline Line 1"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            value={slide.headlineHighlight}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, headlineHighlight: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="Highlight Headline"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={slide.copy}
                          onChange={(e) => {
                            const nextSlides = [...(editing.config.slides || [])];
                            nextSlides[sIdx] = { ...slide, copy: e.target.value };
                            setEditing({
                              ...editing,
                              config: { ...editing.config, slides: nextSlides },
                            });
                          }}
                          className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            value={slide.ctaLabel}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, ctaLabel: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="CTA Button Label"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            value={slide.ctaHref}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, ctaHref: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="CTA Link (/shop)"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            value={slide.badge}
                            onChange={(e) => {
                              const nextSlides = [...(editing.config.slides || [])];
                              nextSlides[sIdx] = { ...slide, badge: e.target.value };
                              setEditing({
                                ...editing,
                                config: { ...editing.config, slides: nextSlides },
                              });
                            }}
                            placeholder="Trust Badge"
                            className="bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setMediaPickerTarget({
                                type: 'slide',
                                slideIdx: sIdx,
                                mediaType: slide.mediaType === 'image' ? 'image' : 'video',
                              })
                            }
                            className="bg-[#e8f5e9] text-[#1b5e20] font-bold rounded px-2.5 py-1.5"
                          >
                            Slide Media ({slide.mediaType || 'video'})
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const newSlide: HeroSlideConfig = {
                          id: `slide-${Date.now().toString(36)}`,
                          tabLabel: '04. Featured Drop',
                          badge: '100% Guaranteed Korean Imports',
                          badgeSub: 'Seoul Direct',
                          headlineLine1: 'AUTHENTIC',
                          headlineHighlight: 'KOREAN DROPS',
                          copy: 'Direct Korean air freight imports curated for Sri Lanka.',
                          ctaLabel: 'SHOP NOW',
                          ctaHref: '/shop',
                          secondaryHref: '#collections',
                          mediaType: 'video',
                          mediaUrl: editing.config.videoUrl,
                        };
                        setEditing({
                          ...editing,
                          config: {
                            ...editing.config,
                            slides: [...(editing.config.slides || []), newSlide],
                          },
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#e6ebe6] text-[#1b5e20] font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Hero Slide Tab</span>
                    </button>
                  </div>
                </div>
              )}

              {/* CTA & Spotlight Config for Beauty / Banner / Food */}
              {(editing.sectionKey === 'k-beauty' ||
                editing.sectionKey === 'campaign-banner' ||
                editing.sectionKey === 'k-food' ||
                editing.sectionKey === 'k-lifestyle') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6]">
                  <div>
                    <label className="font-bold block mb-1">Section CTA Label</label>
                    <input
                      type="text"
                      value={editing.config.ctaLabel || ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          config: { ...editing.config, ctaLabel: e.target.value },
                        })
                      }
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Section CTA Href</label>
                    <input
                      type="text"
                      value={editing.config.ctaHref || ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          config: { ...editing.config, ctaHref: e.target.value },
                        })
                      }
                      className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                    />
                  </div>
                  {editing.sectionKey === 'k-beauty' && (
                    <>
                      <div>
                        <label className="font-bold block mb-1">Spotlight Title</label>
                        <input
                          type="text"
                          value={editing.config.spotlightTitle || ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              config: { ...editing.config, spotlightTitle: e.target.value },
                            })
                          }
                          className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="font-bold block mb-1">Spotlight CTA Label</label>
                        <input
                          type="text"
                          value={editing.config.spotlightCtaLabel || ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              config: { ...editing.config, spotlightCtaLabel: e.target.value },
                            })
                          }
                          className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Curated Product Picker */}
              {(editing.sectionKey === 'k-beauty' ||
                editing.sectionKey === 'k-food' ||
                editing.sectionKey === 'best-sellers') && (
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="font-bold uppercase text-[11px] text-[#171c18]">
                    Select Featured Products ({(editing.config.productIds || []).length} selected)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                    {products.map((p) => {
                      const picked = (editing.config.productIds || []).includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                            picked ? 'bg-[#e8f5e9] border-[#1b5e20]' : 'bg-white border-[#e6ebe6]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={() => {
                              const current = editing.config.productIds || [];
                              const next = picked
                                ? current.filter((id) => id !== p.id)
                                : [...current, p.id];
                              setEditing({
                                ...editing,
                                config: { ...editing.config, productIds: next },
                              });
                            }}
                            className="w-4 h-4 accent-[#1b5e20]"
                          />
                          <span className="truncate font-semibold">{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Category Picker for collections section */}
              {editing.sectionKey === 'collections' && (
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="font-bold uppercase text-[11px]">
                    Categories Displayed in Pillars
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {categories.map((c) => {
                      const picked = (editing.config.categorySlugs || []).includes(c.slug);
                      return (
                        <label
                          key={c.slug}
                          className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                            picked ? 'bg-[#e8f5e9] border-[#1b5e20]' : 'bg-white border-[#e6ebe6]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={() => {
                              const current = editing.config.categorySlugs || [];
                              const next = picked
                                ? current.filter((s) => s !== c.slug)
                                : [...current, c.slug];
                              setEditing({
                                ...editing,
                                config: { ...editing.config, categorySlugs: next },
                              });
                            }}
                            className="w-4 h-4 accent-[#1b5e20]"
                          />
                          <span className="font-semibold">{c.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Brand Picker for brands section */}
              {editing.sectionKey === 'brands' && (
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
                  <div className="font-bold uppercase text-[11px]">
                    Brands Displayed on Homepage
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {brands.map((b) => {
                      const picked = (editing.config.brandSlugs || []).includes(b.slug);
                      return (
                        <label
                          key={b.slug}
                          className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                            picked ? 'bg-[#e8f5e9] border-[#1b5e20]' : 'bg-white border-[#e6ebe6]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={() => {
                              const current = editing.config.brandSlugs || [];
                              const next = picked
                                ? current.filter((s) => s !== b.slug)
                                : [...current, b.slug];
                              setEditing({
                                ...editing,
                                config: { ...editing.config, brandSlugs: next },
                              });
                            }}
                            className="w-4 h-4 accent-[#1b5e20]"
                          />
                          <span className="font-semibold">{b.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Trust & Headquarters Cards Editor */}
              {editing.sectionKey === 'trust-benefits' && (
                <div className="p-4 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-3">
                  <div className="font-bold uppercase text-[11px] text-[#1b5e20]">
                    Trust &amp; Headquarters Benefit Cards
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(editing.config.trustCards || []).map((card, cIdx) => (
                      <div
                        key={card.id}
                        className="bg-white rounded-xl border border-[#e6ebe6] p-3 space-y-2"
                      >
                        <input
                          type="text"
                          value={card.title}
                          onChange={(e) => {
                            const nextCards = [...(editing.config.trustCards || [])];
                            nextCards[cIdx] = { ...card, title: e.target.value };
                            setEditing({
                              ...editing,
                              config: { ...editing.config, trustCards: nextCards },
                            });
                          }}
                          placeholder="Card Title"
                          className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 font-bold"
                        />
                        <textarea
                          rows={2}
                          value={card.description}
                          onChange={(e) => {
                            const nextCards = [...(editing.config.trustCards || [])];
                            nextCards[cIdx] = { ...card, description: e.target.value };
                            setEditing({
                              ...editing,
                              config: { ...editing.config, trustCards: nextCards },
                            });
                          }}
                          placeholder="Card description"
                          className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5"
                        />
                        {card.id !== 'support' && card.iconKey !== 'headphones' && (
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#1b5e20] mb-1">
                              Green Highlights (one per line)
                            </label>
                            <textarea
                              rows={3}
                              value={(card.highlights || []).join('\n')}
                              onChange={(e) => {
                                const nextCards = [...(editing.config.trustCards || [])];
                                const lines = e.target.value
                                  .split('\n')
                                  .map((item) => item.trim())
                                  .filter(Boolean);
                                nextCards[cIdx] = { ...card, highlights: lines };
                                setEditing({
                                  ...editing,
                                  config: { ...editing.config, trustCards: nextCards },
                                });
                              }}
                              placeholder="One green highlight per line"
                              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded px-2.5 py-1.5 text-[11px]"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#e6ebe6] bg-[#f5f7f5] flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveEditing('draft')}
                className="px-4 py-2 rounded-lg border border-[#1b5e20] bg-white text-[#1b5e20] text-xs font-bold uppercase"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveEditing('published')}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {saving ? 'Saving...' : 'Publish Section'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={mediaPickerTarget !== null}
        onClose={() => setMediaPickerTarget(null)}
        defaultMediaType={
          mediaPickerTarget?.type === 'hero-video' ? 'video' : 'banner'
        }
        accept={
          mediaPickerTarget?.type === 'hero-video'
            ? 'video'
            : mediaPickerTarget?.type === 'hero-image'
            ? 'image'
            : 'all'
        }
        onSelect={(url, item) => {
          if (!editing || !mediaPickerTarget) return;
          if (mediaPickerTarget.type === 'hero-video') {
            setEditing({
              ...editing,
              config: { ...editing.config, videoUrl: url },
            });
          } else if (mediaPickerTarget.type === 'hero-image') {
            setEditing({
              ...editing,
              config: { ...editing.config, heroImageUrl: url },
            });
          } else if (mediaPickerTarget.type === 'slide') {
            const isVideo =
              item?.mediaType === 'video' ||
              Boolean(item?.contentType?.startsWith('video/')) ||
              url.endsWith('.mp4');
            const slides = [...(editing.config.slides || [])];
            const target = slides[mediaPickerTarget.slideIdx];
            if (target) {
              slides[mediaPickerTarget.slideIdx] = {
                ...target,
                mediaType: isVideo ? 'video' : 'image',
                mediaUrl: url,
              };
              setEditing({
                ...editing,
                config: { ...editing.config, slides },
              });
            }
          }
        }}
      />
    </AdminShell>
  );
}

export default function AdminHomepagePage() {
  return (
    <AdminGuard>
      <HomepageBuilderContent />
    </AdminGuard>
  );
}
