'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  FilePlus2,
  LayoutTemplate,
  PenTool,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { ASSETS, COMPANY_INFO } from '@/lib/catalog';
import {
  deleteCompanyLetter,
  duplicateCompanyLetter,
  saveCompanyLetter,
  subscribeSavedLetters,
} from '@/lib/letterhead-service';
import {
  createBlankLetterheadDesign,
  createDefaultLetterDocument,
  createLetterheadDesignFromTemplate,
} from '@/lib/letterhead-templates';
import {
  CorporateLetterDocument,
  LetterheadCompanyInfo,
  LetterheadDesignConfig,
} from '@/lib/letterhead-types';
import { DEFAULT_BUSINESS_SETTINGS } from '@/lib/management-service';
import { BusinessSettings, CustomerRecord, SupplierRecord } from '@/lib/types';
import { LetterRichTextEditor } from './LetterRichTextEditor';
import { LetterheadDesignerWorkspace } from './LetterheadDesignerWorkspace';
import { LetterheadTemplateGallery } from './LetterheadTemplateGallery';
import { SavedLettersPanel } from './SavedLettersPanel';

type LetterheadModuleTab = 'templates' | 'designer' | 'compose' | 'saved';

interface LetterheadGeneratorModuleProps {
  customers: CustomerRecord[];
  suppliers: SupplierRecord[];
  businessSettings: BusinessSettings | null;
}

export function LetterheadGeneratorModule({
  customers,
  suppliers,
  businessSettings,
}: LetterheadGeneratorModuleProps) {
  const { user, role } = useAdminAuth();
  const { websiteSettings, contactSettings, socialLinks } = useCms();

  const companyDefaults = useMemo<Partial<LetterheadCompanyInfo>>(() => {
    const enabledSocials = (socialLinks || [])
      .filter((s) => s.enabled && s.label)
      .map((s) => `${s.platform}: ${s.label}`)
      .slice(0, 3)
      .join(' | ');

    const effectiveBiz = businessSettings || DEFAULT_BUSINESS_SETTINGS;

    return {
      brandName: websiteSettings?.websiteName?.trim() || COMPANY_INFO.brandName,
      legalName: effectiveBiz.companyName?.trim() || COMPANY_INFO.legalEntity,
      tagline: 'Authentic Korean Imports & Trade Distribution',
      registrationNo: effectiveBiz.registrationNumber?.trim() || COMPANY_INFO.registrationNo,
      address:
        effectiveBiz.headquartersAddress?.trim() ||
        contactSettings?.officeAddress?.trim() ||
        COMPANY_INFO.headquarters,
      phone:
        contactSettings?.companyHotline?.trim() ||
        contactSettings?.whatsappDisplay?.trim() ||
        contactSettings?.primaryPhone?.trim() ||
        COMPANY_INFO.whatsappDisplay,
      secondaryPhone: contactSettings?.secondaryPhone?.trim() || '',
      email:
        contactSettings?.email?.trim() ||
        contactSettings?.supportEmail?.trim() ||
        COMPANY_INFO.email,
      website: '',
      socialLinksText: enabledSocials || '@hioppa.lk',
    };
  }, [businessSettings, contactSettings, socialLinks, websiteSettings]);

  const defaultLogoUrl = useMemo(
    () => websiteSettings?.logoUrl?.trim() || ASSETS.hiOppaLogo,
    [websiteSettings?.logoUrl]
  );

  // Temporary letterhead design state (with Undo / Redo stack) — NEVER saved as a separate DB letterhead
  const [design, setDesign] = useState<LetterheadDesignConfig>(() =>
    createLetterheadDesignFromTemplate('modern-corporate', companyDefaults, defaultLogoUrl)
  );
  const [undoStack, setUndoStack] = useState<LetterheadDesignConfig[]>([]);
  const [redoStack, setRedoStack] = useState<LetterheadDesignConfig[]>([]);

  // Active letter composer state
  const [activeLetter, setActiveLetter] = useState<CorporateLetterDocument>(() =>
    createDefaultLetterDocument(design)
  );
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Saved Letters Firestore list
  const [savedLetters, setSavedLetters] = useState<CorporateLetterDocument[]>([]);
  const [lettersLoading, setLettersLoading] = useState<boolean>(true);
  const [savingLetter, setSavingLetter] = useState<boolean>(false);

  // Navigation & Notifications
  const [activeTab, setActiveTab] = useState<LetterheadModuleTab>('templates');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);
  const [pendingActionConfirm, setPendingActionConfirm] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeSavedLetters(
      (items) => {
        setSavedLetters(items);
        setLettersLoading(false);
      },
      (errMsg) => {
        setLettersLoading(false);
        setBanner({ kind: 'error', msg: errMsg });
      }
    );
    return () => unsub();
  }, []);

  const showNotice = (kind: 'success' | 'error', msg: string) => {
    setBanner({ kind, msg });
  };

  const applyDesignWithHistory = (next: LetterheadDesignConfig) => {
    setUndoStack((prev) => [...prev.slice(-24), design]);
    setRedoStack([]);
    setDesign(next);
    setActiveLetter((prev) => ({ ...prev, letterheadDesign: next }));
    setIsDirty(true);
  };

  const handleUndoDesign = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, design]);
    setDesign(prev);
    setActiveLetter((curr) => ({ ...curr, letterheadDesign: prev }));
  };

  const handleRedoDesign = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, design]);
    setDesign(next);
    setActiveLetter((curr) => ({ ...curr, letterheadDesign: next }));
  };

  const handleResetDesign = () => {
    const fresh =
      design.templateId === 'blank-custom'
        ? createBlankLetterheadDesign(companyDefaults, defaultLogoUrl)
        : createLetterheadDesignFromTemplate(
            design.templateId,
            companyDefaults,
            design.templateId === 'luxury-business' ? undefined : defaultLogoUrl
          );
    applyDesignWithHistory(fresh);
    showNotice('success', `Reset "${fresh.templateName}" to default layout.`);
  };

  const switchDesignFromGallery = (
    nextDesign: LetterheadDesignConfig,
    targetTab: LetterheadModuleTab
  ) => {
    setUndoStack((prev) => [...prev.slice(-24), design]);
    setRedoStack([]);
    setDesign(nextDesign);
    setActiveLetter((prev) => ({ ...prev, letterheadDesign: nextDesign }));
    setActiveTab(targetTab);
  };

  const guardUnsavedThen = (title: string, message: string, fn: () => void) => {
    if (!isDirty) {
      fn();
      return;
    }
    setPendingActionConfirm({
      title,
      message,
      onConfirm: () => {
        setPendingActionConfirm(null);
        fn();
      },
    });
  };

  const actor = useMemo(
    () => ({
      uid: user?.uid || '',
      email: user?.email || 'management@hioppa.lk',
      role: role || 'director',
    }),
    [role, user?.email, user?.uid]
  );

  const handleSaveLetter = async (status: 'draft' | 'final') => {
    if (!user?.uid) {
      showNotice('error', 'Authentication required to save letters.');
      return;
    }
    setSavingLetter(true);
    try {
      const saved = await saveCompanyLetter(
        {
          ...activeLetter,
          status,
          letterheadDesign: design,
        },
        actor
      );
      setActiveLetter(saved);
      setIsDirty(false);
      showNotice(
        'success',
        status === 'draft'
          ? `Draft saved (${saved.referenceNumber}).`
          : `Corporate letter saved (${saved.referenceNumber}).`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to save letter.');
    } finally {
      setSavingLetter(false);
    }
  };

  const handleOpenSavedLetter = (ltr: CorporateLetterDocument) => {
    guardUnsavedThen(
      'Open Saved Letter?',
      'Your current composer has unsaved edits. Replace the active workspace with this saved letter?',
      () => {
        const restoredDesign =
          ltr.letterheadDesign ||
          createLetterheadDesignFromTemplate('modern-corporate', companyDefaults, defaultLogoUrl);
        setDesign(restoredDesign);
        setUndoStack([]);
        setRedoStack([]);
        setActiveLetter({ ...ltr, letterheadDesign: restoredDesign });
        setIsDirty(false);
        setActiveTab('compose');
        showNotice('success', `Loaded letter "${ltr.subject}" (${ltr.referenceNumber}).`);
      }
    );
  };

  const handleStartNewBlankLetter = () => {
    guardUnsavedThen(
      'Start New Letter?',
      'You have unsaved changes on the current letter. Discard them and start a fresh letter using your current letterhead design?',
      () => {
        setActiveLetter(createDefaultLetterDocument(design));
        setIsDirty(false);
        showNotice('success', 'Started a fresh corporate letter on your current letterhead.');
      }
    );
  };

  const tabs: Array<{
    id: LetterheadModuleTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'templates', label: '1. Letterhead Templates', icon: LayoutTemplate },
    { id: 'designer', label: '2. Custom Designer', icon: PenTool },
    { id: 'compose', label: '3. Create New Letter', icon: FilePlus2 },
    { id: 'saved', label: '4. Saved Letters', icon: Archive, badge: savedLetters.length },
  ];

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      {banner && (
        <div
          className={`no-print rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-sm ${
            banner.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
            )}
            <span className="font-medium">{banner.msg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-Area Navigation Bar */}
      <div className="no-print rounded-2xl border border-[#E2E8E2] bg-white p-2 flex flex-wrap items-center gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                active
                  ? 'bg-[#1B5E20] text-white shadow-sm'
                  : 'text-[#4A554A] hover:bg-[#F5F7F5] hover:text-[#171C18]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-[#E8F5E9] text-[#1B5E20]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Area Views */}
      {activeTab === 'templates' && (
        <LetterheadTemplateGallery
          activeTemplateId={design.templateId}
          companyDefaults={companyDefaults}
          defaultLogoUrl={defaultLogoUrl}
          onUseTemplate={(d) => switchDesignFromGallery(d, 'compose')}
          onCustomizeTemplate={(d) => switchDesignFromGallery(d, 'designer')}
          onStartBlankCanvas={() =>
            switchDesignFromGallery(
              createBlankLetterheadDesign(companyDefaults, defaultLogoUrl),
              'designer'
            )
          }
        />
      )}

      {activeTab === 'designer' && (
        <LetterheadDesignerWorkspace
          design={design}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          onChangeDesign={applyDesignWithHistory}
          onUndo={handleUndoDesign}
          onRedo={handleRedoDesign}
          onResetDesign={handleResetDesign}
          onOpenInLetterEditor={() => setActiveTab('compose')}
          onNotify={showNotice}
        />
      )}

      {activeTab === 'compose' && (
        <LetterRichTextEditor
          letter={activeLetter}
          customers={customers}
          suppliers={suppliers}
          saving={savingLetter}
          isDirty={isDirty}
          onChangeLetter={(next) => {
            setActiveLetter(next);
            setIsDirty(true);
          }}
          onSaveLetter={handleSaveLetter}
          onStartNewLetter={handleStartNewBlankLetter}
          onOpenDesigner={() => setActiveTab('designer')}
          onNotify={showNotice}
        />
      )}

      {activeTab === 'saved' && (
        <SavedLettersPanel
          letters={savedLetters}
          loading={lettersLoading}
          onOpenLetter={handleOpenSavedLetter}
          onDuplicateLetter={async (ltr) => {
            try {
              const dup = await duplicateCompanyLetter(ltr, actor);
              showNotice('success', `Duplicated letter as "${dup.subject}".`);
            } catch (err) {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to duplicate letter.'
              );
            }
          }}
          onDeleteLetter={async (ltr) => {
            try {
              await deleteCompanyLetter(ltr, actor);
              showNotice('success', `Deleted letter "${ltr.subject}".`);
            } catch (err) {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to delete letter.'
              );
            }
          }}
          onNotify={showNotice}
        />
      )}

      {/* Unsaved Changes Confirmation Dialog */}
      {pendingActionConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E2] max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#171C18]">{pendingActionConfirm.title}</h3>
            <p className="text-xs text-[#4A554A] leading-relaxed">
              {pendingActionConfirm.message}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingActionConfirm(null)}
                className="rounded-xl border border-[#E2E8E2] px-4 py-2 text-xs font-semibold text-[#4A554A]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={pendingActionConfirm.onConfirm}
                className="rounded-xl bg-[#1B5E20] px-4 py-2 text-xs font-semibold text-white hover:bg-[#154A19]"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
