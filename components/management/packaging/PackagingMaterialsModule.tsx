'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Calculator,
  CheckCircle2,
  FileText,
  FolderKanban,
  FolderTree,
  History,
  Layers,
  LayoutDashboard,
  Link2,
  PackageCheck,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { computeSmartPackagingAlerts } from '@/lib/packaging-phase4-reports';
import { seedDefaultPackagingCategoriesApi } from '@/lib/packaging-service';
import { computePackagingDashboardMetrics } from '@/lib/packaging-validation';
import {
  OrderRecord,
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingProfileRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  SupplierRecord,
  WalkInSaleRecord,
} from '@/lib/types';
import { PackagingAlertsPanel } from './PackagingAlertsPanel';
import { PackagingAssignmentsPanel } from './PackagingAssignmentsPanel';
import { PackagingCataloguePanel } from './PackagingCataloguePanel';
import { PackagingCategoriesPanel } from './PackagingCategoriesPanel';
import { PackagingConsumptionsPanel } from './PackagingConsumptionsPanel';
import { PackagingMovementsPanel } from './PackagingMovementsPanel';
import {
  PackagingStockAdjustmentPanel,
  PackagingStockReceivingPanel,
} from './PackagingOperationsPanels';
import { PackagingOverviewPanel } from './PackagingOverviewPanel';
import { PackagingPreviewPanel } from './PackagingPreviewPanel';
import { PackagingProfilesPanel } from './PackagingProfilesPanel';
import { PackagingReportsPanel } from './PackagingReportsPanel';
import { PackagingRulesPanel } from './PackagingRulesPanel';
import { MaterialDetailDrawer, MaterialFormModal } from './PackagingShared';

export type PackagingWorkspaceTab =
  | 'overview'
  | 'catalogue'
  | 'reorder'
  | 'categories'
  | 'receive'
  | 'adjust'
  | 'movements'
  | 'rules'
  | 'profiles'
  | 'assignments'
  | 'preview'
  | 'consumptions'
  | 'reports';

export function PackagingMaterialsModule({
  categories,
  categoriesLoaded,
  materials,
  movements,
  suppliers,
  profiles = [],
  rules = [],
  assignments = [],
  consumptions = [],
  reversals = [],
  orders = [],
  walkInSales = [],
  canReadOrders = false,
  canReadWalkInSales = false,
  phase2Loading = false,
  phase2Error = null,
}: {
  categories: PackagingCategoryRecord[];
  categoriesLoaded: boolean;
  materials: PackagingMaterialRecord[];
  movements: PackagingMovementRecord[];
  suppliers: SupplierRecord[];
  profiles?: PackagingProfileRecord[];
  rules?: ProductPackagingRuleRecord[];
  assignments?: ProductPackagingAssignmentRecord[];
  consumptions?: PackagingConsumptionRecord[];
  reversals?: PackagingConsumptionReversalRecord[];
  orders?: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  canReadOrders?: boolean;
  canReadWalkInSales?: boolean;
  phase2Loading?: boolean;
  phase2Error?: string | null;
}) {
  const { role, hasPermission } = useAdminAuth();
  const { websiteSettings, rawProducts } = useCms();
  const currencySymbol = websiteSettings.currencySymbol || 'Rs.';

  const canCreate = role === 'owner' || hasPermission('packagingMaterials', 'create');
  const canEdit = role === 'owner' || hasPermission('packagingMaterials', 'edit');
  const canDelete = role === 'owner' || hasPermission('packagingMaterials', 'delete');
  const canExport = role === 'owner' || hasPermission('packagingMaterials', 'export');

  const [activeTab, setActiveTab] = useState<PackagingWorkspaceTab>('overview');
  const [materialFormState, setMaterialFormState] = useState<{
    mode: 'create' | 'edit';
    material?: PackagingMaterialRecord;
  } | null>(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [operationMaterialId, setOperationMaterialId] = useState<string | undefined>(undefined);
  const [previewProductId, setPreviewProductId] = useState<string | undefined>(undefined);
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

  const smartAlerts = useMemo(
    () =>
      computeSmartPackagingAlerts({
        materials,
        orders: canReadOrders ? orders : [],
        walkInSales: canReadWalkInSales ? walkInSales : [],
        consumptions,
        profiles,
        rules,
        assignments,
      }),
    [assignments, canReadOrders, canReadWalkInSales, consumptions, materials, orders, profiles, rules, walkInSales]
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

  const handleOpenPreview = (productId: string) => {
    setPreviewProductId(productId);
    setActiveTab('preview');
  };

  const inventoryTabs: Array<{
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

  const rulesTabs: Array<{
    id: PackagingWorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'rules', label: 'Product Rules', icon: Layers, badge: rules.length },
    { id: 'profiles', label: 'Packaging Profiles', icon: FolderKanban, badge: profiles.length },
    {
      id: 'assignments',
      label: 'Product Assignments',
      icon: Link2,
      badge: assignments.length,
    },
    { id: 'preview', label: 'Requirement Preview', icon: Calculator },
    {
      id: 'consumptions',
      label: 'Consumption & Dispatch',
      icon: Truck,
      badge: consumptions.length,
    },
    {
      id: 'reports',
      label: 'Reports & Reconciliation',
      icon: FileText,
    },
  ];

  const renderTabButton = (t: {
    id: PackagingWorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }) => {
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
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#e6ebe6] bg-white px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {inventoryTabs.filter((t) => !t.hidden).map(renderTabButton)}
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

        <div className="pt-2.5 border-t border-[#eef2ee] flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738073] pr-2">
            Rules &amp; Profiles
          </span>
          {rulesTabs.map(renderTabButton)}
        </div>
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

      {phase2Error &&
        (activeTab === 'rules' ||
          activeTab === 'profiles' ||
          activeTab === 'assignments' ||
          activeTab === 'preview' ||
          activeTab === 'consumptions') && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{phase2Error}</span>
          </div>
        )}

      {phase2Loading &&
        (activeTab === 'rules' ||
          activeTab === 'profiles' ||
          activeTab === 'assignments' ||
          activeTab === 'preview' ||
          activeTab === 'consumptions') && (
          <div className="rounded-xl border border-[#e6ebe6] bg-[#fafcfa] px-4 py-2.5 text-xs text-[#5c685c]">
            Loading packaging rules, profiles, and product assignments...
          </div>
        )}

      {activeTab === 'overview' && (
        <PackagingOverviewPanel
          metrics={metrics}
          recentMovements={movements}
          consumptions={consumptions}
          reversals={reversals}
          pendingOrdersCount={smartAlerts.pendingOrdersCount}
          pendingSalesCount={smartAlerts.pendingSalesCount}
          pendingShortageCount={smartAlerts.pendingShortageCount}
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
        <div className="space-y-4">
          {activeTab === 'reorder' && (
            <PackagingAlertsPanel
              materials={materials}
              orders={canReadOrders ? orders : []}
              walkInSales={canReadWalkInSales ? walkInSales : []}
              consumptions={consumptions}
              profiles={profiles}
              rules={rules}
              assignments={assignments}
              canReceive={canCreate || canEdit}
              onReceiveStock={handleOpenReceive}
            />
          )}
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
        </div>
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

      {activeTab === 'rules' && (
        <PackagingRulesPanel
          products={rawProducts}
          materials={materials}
          rules={rules}
          profiles={profiles}
          assignments={assignments}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          onOpenPreview={handleOpenPreview}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'profiles' && (
        <PackagingProfilesPanel
          products={rawProducts}
          materials={materials}
          profiles={profiles}
          assignments={assignments}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'assignments' && (
        <PackagingAssignmentsPanel
          products={rawProducts}
          materials={materials}
          rules={rules}
          profiles={profiles}
          assignments={assignments}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          onOpenPreview={handleOpenPreview}
          onOpenRulesTab={() => setActiveTab('rules')}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'preview' && (
        <PackagingPreviewPanel
          key={`prev_${previewProductId || 'default'}`}
          products={rawProducts}
          materials={materials}
          rules={rules}
          profiles={profiles}
          assignments={assignments}
          initialProductId={previewProductId}
        />
      )}

      {activeTab === 'consumptions' && (
        <PackagingConsumptionsPanel
          orders={orders}
          walkInSales={walkInSales}
          materials={materials}
          profiles={profiles}
          rules={rules}
          assignments={assignments}
          consumptions={consumptions}
          reversals={reversals}
          canReadOrders={canReadOrders}
          canReadWalkInSales={canReadWalkInSales}
          canConsume={canEdit}
          canReverse={canDelete}
          currencySymbol={currencySymbol}
          onActionFeedback={handleFeedback}
        />
      )}

      {activeTab === 'reports' && (
        <PackagingReportsPanel
          materials={materials}
          categories={categories}
          movements={movements}
          consumptions={consumptions}
          reversals={reversals}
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
