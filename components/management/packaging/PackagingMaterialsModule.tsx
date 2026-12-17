'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  FolderTree,
  History,
  LayoutDashboard,
  PackageCheck,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { seedDefaultPackagingCategoriesApi } from '@/lib/packaging-service';
import { computePackagingDashboardMetrics } from '@/lib/packaging-validation';
import {
  PackagingCategoryRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  SupplierRecord,
} from '@/lib/types';
import { PackagingCataloguePanel } from './PackagingCataloguePanel';
import { PackagingCategoriesPanel } from './PackagingCategoriesPanel';
import { PackagingMovementsPanel } from './PackagingMovementsPanel';
import {
  PackagingStockAdjustmentPanel,
  PackagingStockReceivingPanel,
} from './PackagingOperationsPanels';
import { PackagingOverviewPanel } from './PackagingOverviewPanel';
import { MaterialDetailDrawer, MaterialFormModal } from './PackagingShared';

export type PackagingWorkspaceTab =
  | 'overview'
  | 'catalogue'
  | 'reorder'
  | 'categories'
  | 'receive'
  | 'adjust'
  | 'movements';

export function PackagingMaterialsModule({
  categories,
  categoriesLoaded,
  materials,
  movements,
  suppliers,
}: {
  categories: PackagingCategoryRecord[];
  categoriesLoaded: boolean;
  materials: PackagingMaterialRecord[];
  movements: PackagingMovementRecord[];
  suppliers: SupplierRecord[];
}) {
  const { role, hasPermission } = useAdminAuth();
  const { websiteSettings } = useCms();
  const currencySymbol = websiteSettings.currencySymbol || 'Rs.';

  const canCreate = role === 'owner' || hasPermission('packagingMaterials', 'create');
  const canEdit = role === 'owner' || hasPermission('packagingMaterials', 'edit');
  const canExport = role === 'owner' || hasPermission('packagingMaterials', 'export');

  const [activeTab, setActiveTab] = useState<PackagingWorkspaceTab>('overview');
  const [materialFormState, setMaterialFormState] = useState<{
    mode: 'create' | 'edit';
    material?: PackagingMaterialRecord;
  } | null>(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [operationMaterialId, setOperationMaterialId] = useState<string | undefined>(undefined);
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);

  const autoSeedAttempted = useRef(false);

  useEffect(() => {
    if (
      categoriesLoaded &&
      categories.length === 0 &&
      (canCreate || canEdit) &&
      !autoSeedAttempted.current
    ) {
      autoSeedAttempted.current = true;
      seedDefaultPackagingCategoriesApi().catch(() => {
        // Non-blocking auto-seed; manual button remains available in Categories tab
      });
    }
  }, [categoriesLoaded, categories.length, canCreate, canEdit]);

  const metrics = useMemo(
    () => computePackagingDashboardMetrics(materials, categories, movements),
    [materials, categories, movements]
  );

  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === selectedMaterialId) || null,
    [materials, selectedMaterialId]
  );

  const handleFeedback = (text: string, isError = false) => {
    setBanner({ text, isError });
  };

  const handleOpenReceive = (mat?: PackagingMaterialRecord) => {
    setOperationMaterialId(mat?.id);
    setSelectedMaterialId(null);
    setActiveTab('receive');
  };

  const handleOpenAdjust = (mat?: PackagingMaterialRecord) => {
    setOperationMaterialId(mat?.id);
    setSelectedMaterialId(null);
    setActiveTab('adjust');
  };

  const tabs: Array<{
    id: PackagingWorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    hidden?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'catalogue', label: 'Materials Catalogue', icon: Boxes, badge: materials.length },
    {
      id: 'reorder',
      label: 'Low Stock & Reorder',
      icon: ShieldAlert,
      badge: metrics.lowStockCount,
    },
    {
      id: 'receive',
      label: 'Receive Stock',
      icon: PackageCheck,
      hidden: !canCreate && !canEdit,
    },
    {
      id: 'adjust',
      label: 'Stock Adjustment',
      icon: SlidersHorizontal,
      hidden: !canEdit,
    },
    { id: 'movements', label: 'Movement History', icon: History, badge: movements.length },
    { id: 'categories', label: 'Categories', icon: FolderTree, badge: categories.length },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#e6ebe6] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs
            .filter((t) => !t.hidden)
            .map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1b5e20] text-white'
                      : 'text-[#4a564a] hover:bg-[#f5f7f5] hover:text-[#111811]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {t.badge !== undefined && t.badge > 0 && (
                    <span
                      className={`tabular-nums text-[10px] px-1.5 py-0.5 rounded ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : t.id === 'reorder'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-[#eef2ee] text-[#5c685c]'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setMaterialFormState({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-semibold hover:bg-[#144718]"
          >
            <Plus className="w-4 h-4" />
            New Packaging Material
          </button>
        )}
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            banner.isError
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-[#eef5ee] border-[#cfe0cf] text-[#1b5e20]'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {banner.isError ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTab === 'overview' && (
        <PackagingOverviewPanel
          metrics={metrics}
          recentMovements={movements}
          currencySymbol={currencySymbol}
          canCreate={canCreate}
          canEdit={canEdit}
          onSelectMaterial={(mat) => setSelectedMaterialId(mat.id)}
          onReceiveStock={handleOpenReceive}
          onOpenTab={setActiveTab}
          onOpenAddMaterial={() => setMaterialFormState({ mode: 'create' })}
        />
      )}

      {(activeTab === 'catalogue' || activeTab === 'reorder') && (
        <PackagingCataloguePanel
          materials={materials}
          categories={categories}
          currencySymbol={currencySymbol}
          mode={activeTab === 'reorder' ? 'reorder' : 'catalogue'}
          canCreate={canCreate}
          canEdit={canEdit}
          canExport={canExport}
          onSelectMaterial={(mat) => setSelectedMaterialId(mat.id)}
          onOpenAddMaterial={() => setMaterialFormState({ mode: 'create' })}
          onOpenEditMaterial={(mat) => setMaterialFormState({ mode: 'edit', material: mat })}
          onReceiveStock={handleOpenReceive}
          onAdjustStock={handleOpenAdjust}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'categories' && (
        <PackagingCategoriesPanel
          categories={categories}
          materials={materials}
          canCreate={canCreate}
          canEdit={canEdit}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'receive' && (canCreate || canEdit) && (
        <PackagingStockReceivingPanel
          key={`rcv_${operationMaterialId || 'default'}`}
          materials={materials}
          suppliers={suppliers}
          initialMaterialId={operationMaterialId}
          currencySymbol={currencySymbol}
          onCompleted={(msg, updatedMat) => {
            handleFeedback(msg);
            setSelectedMaterialId(updatedMat.id);
          }}
        />
      )}

      {activeTab === 'adjust' && canEdit && (
        <PackagingStockAdjustmentPanel
          key={`adj_${operationMaterialId || 'default'}`}
          materials={materials}
          initialMaterialId={operationMaterialId}
          currencySymbol={currencySymbol}
          onCompleted={(msg, updatedMat) => {
            handleFeedback(msg);
            setSelectedMaterialId(updatedMat.id);
          }}
        />
      )}

      {activeTab === 'movements' && (
        <PackagingMovementsPanel
          movements={movements}
          materials={materials}
          currencySymbol={currencySymbol}
          canExport={canExport}
        />
      )}

      {materialFormState && (
        <MaterialFormModal
          mode={materialFormState.mode}
          initialMaterial={materialFormState.material}
          categories={categories}
          suppliers={suppliers}
          onClose={() => setMaterialFormState(null)}
          onSaved={(msg, savedMat) => {
            setMaterialFormState(null);
            setSelectedMaterialId(savedMat.id);
            handleFeedback(msg);
          }}
        />
      )}

      {selectedMaterial && (
        <MaterialDetailDrawer
          material={selectedMaterial}
          movements={movements}
          canEdit={canEdit}
          canCreate={canCreate}
          currencySymbol={currencySymbol}
          onClose={() => setSelectedMaterialId(null)}
          onEdit={(mat) => {
            setSelectedMaterialId(null);
            setMaterialFormState({ mode: 'edit', material: mat });
          }}
          onReceive={handleOpenReceive}
          onAdjust={handleOpenAdjust}
        />
      )}
    </div>
  );
}
