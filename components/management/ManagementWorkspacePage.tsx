'use client';

import React, { useEffect, useState } from 'react';
import { PermissionGuard } from '@/components/admin/AdminGuard';
import { CatalogOperationsModule } from '@/components/management/CatalogOperationsModule';
import { ContentCoordinationModule } from '@/components/management/ContentCoordinationModule';
import { CourierTrackingModule } from '@/components/management/CourierTrackingModule';
import { CustomersModule } from '@/components/management/CustomersModule';
import { DataProtectionModule } from '@/components/management/DataProtectionModule';
import { DirectorActivityView } from '@/components/management/DirectorActivityView';
import { ExpenseManagementModule } from '@/components/management/ExpenseManagementModule';
import { InventoryModule } from '@/components/management/InventoryModule';
import { InvoicesModule } from '@/components/management/InvoicesModule';
import { LandedCostModule } from '@/components/management/LandedCostModule';
import { LetterheadGeneratorModule } from '@/components/management/letterhead/LetterheadGeneratorModule';
import { NewsletterSubscribersModule } from '@/components/management/NewsletterSubscribersModule';
import { OrdersModule } from '@/components/management/OrdersModule';
import { OverviewDashboardView } from '@/components/management/OverviewDashboardView';
import { PackagingMaterialsModule } from '@/components/management/packaging/PackagingMaterialsModule';
import { PackagingIntegrationBundle } from '@/components/management/packaging/PackagingRequirementsCard';
import { PricingManagementModule } from '@/components/management/PricingManagementModule';
import { PromotionalCampaignsModule } from '@/components/management/PromotionalCampaignsModule';
import {
  NotificationsCenterView,
  ReportsModule,
} from '@/components/management/ReportsNotificationsView';
import { ReturnsCouponsModule } from '@/components/management/ReturnsCouponsModule';
import {
  AuditLogsView,
  BusinessSettingsView,
} from '@/components/management/SettingsAuditModule';
import { SuppliersPurchasesModule } from '@/components/management/SuppliersPurchasesModule';
import { UsersManagementModule } from '@/components/management/UsersManagementModule';
import { WalkInPosModule } from '@/components/management/WalkInPosModule';
import { WalkInSalesHistoryModule } from '@/components/management/WalkInSalesHistoryModule';
import {
  WorkspaceSectionSlug,
  WorkspaceShell,
} from '@/components/management/WorkspaceShell';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  subscribeBusinessSettings,
  subscribeContentRequests,
  subscribeManagementCollection,
  subscribeOwnAuditLogs,
} from '@/lib/management-service';
import {
  subscribeProductPricingConfigs,
  subscribeSpecialQuotations,
} from '@/lib/pricing-service';
import {
  subscribeExpenseAttachments,
  subscribeExpenseCategories,
  subscribeExpensePayments,
  subscribeRecurringExpenses,
} from '@/lib/expense-service';
import { subscribeInvoicePayments, subscribeInvoices } from '@/lib/invoice-service';
import {
  subscribePackagingCategories,
  subscribePackagingConsumptionReversals,
  subscribePackagingConsumptions,
  subscribePackagingMaterials,
  subscribePackagingMovements,
  subscribePackagingProfiles,
  subscribeProductPackagingAssignments,
  subscribeProductPackagingRules,
} from '@/lib/packaging-service';
import { subscribeWalkInSales } from '@/lib/walkin-sales-service';
import {
  ActivityLogEntry,
  AuditLogRecord,
  BusinessSettings,
  ContentChangeRequest,
  CouponRecord,
  CourierShipment,
  CustomerRecord,
  DirectorModuleKey,
  ExpenseAttachmentRecord,
  ExpenseCategoryRecord,
  ExpensePaymentRecord,
  ExpenseRecord,
  InventoryItem,
  InvoiceRecord,
  NewsletterSubscriberRecord,
  NotificationRecord,
  OrderRecord,
  PackagingCategoryRecord,
  PackagingConsumptionRecord,
  PackagingConsumptionReversalRecord,
  PackagingMaterialRecord,
  PackagingMovementRecord,
  PackagingProfileRecord,
  PaymentRecord,
  ProductPackagingAssignmentRecord,
  ProductPackagingRuleRecord,
  ProductPricingConfig,
  PurchaseOrder,
  RecurringExpenseConfig,
  ReturnRecord,
  SalesTransaction,
  SpecialQuotationPrice,
  StockMovement,
  SupplierRecord,
  WalkInSaleRecord,
  WorkspaceRole,
} from '@/lib/types';

const SECTION_META: Record<
  WorkspaceSectionSlug,
  { moduleKey: DirectorModuleKey; title: string; subtitle: string }
> = {
  overview: {
    moduleKey: 'dashboard',
    title: 'Executive Operations Overview',
    subtitle: 'Live storefront orders, inventory levels, and team activity across HI OPPA.',
  },
  orders: {
    moduleKey: 'orders',
    title: 'Orders Management',
    subtitle: 'Process checkout & WhatsApp orders, update fulfillment, and sync stock.',
  },
  'courier-tracking': {
    moduleKey: 'courierTracking',
    title: 'Courier & Tracking Management',
    subtitle: 'Manage courier partners, prepare order-linked dispatches, record tracking updates, and export reports.',
  },
  'walk-in-sales': {
    moduleKey: 'walkInSales',
    title: 'Walk-in Office Sales (POS)',
    subtitle: 'Register walk-in customers, build counter sales, collect payments, and deduct warehouse stock.',
  },
  'walk-in-history': {
    moduleKey: 'walkInSales',
    title: 'Walk-in Sales History & Receipts',
    subtitle: 'Track direct office invoices, settle pending balances, and reprint thermal/PDF receipts.',
  },
  invoices: {
    moduleKey: 'invoices',
    title: 'Invoices',
    subtitle: 'Create, preview, save drafts, and issue sequentially numbered official customer invoices.',
  },
  inventory: {
    moduleKey: 'inventory',
    title: 'Inventory & Warehouse Stock Control',
    subtitle: 'Manage Matara warehouse levels, reorder thresholds, and stock movements.',
  },
  'packaging-materials': {
    moduleKey: 'packagingMaterials',
    title: 'Packaging Materials Inventory',
    subtitle: 'Manage packaging supplies, stock movements, product packaging rules, reusable profiles, and requirement previews.',
  },
  suppliers: {
    moduleKey: 'suppliers',
    title: 'Suppliers Directory',
    subtitle: 'Korean export partners, lead times, and wholesale payment terms.',
  },
  'purchase-orders': {
    moduleKey: 'purchaseOrders',
    title: 'Purchase Orders & Inbound Stock',
    subtitle: 'Create inbound shipments and receive inventory into shared SKUs.',
  },
  'landed-cost': {
    moduleKey: 'landedCosts',
    title: 'Landed Cost & Shipment Cost Calculator',
    subtitle: 'Calculate multi-product import costs, allocate freight/duty, preserve rate snapshots, and export reports.',
  },
  customers: {
    moduleKey: 'customers',
    title: 'Customers CRM',
    subtitle: 'Sri Lankan customer directory, order frequency, and loyalty tiers.',
  },
  products: {
    moduleKey: 'products',
    title: 'Products Catalog',
    subtitle: 'Live view & quick operational updates synced directly with storefront products.',
  },
  pricing: {
    moduleKey: 'pricing',
    title: 'Pricing & Tier Governance',
    subtitle: 'Configure private Wholesale rates, Bulk quantity tiers, and Special Quotations without altering public Retail prices.',
  },
  categories: {
    moduleKey: 'categories',
    title: 'Product Categories',
    subtitle: 'Shared storefront category hierarchy.',
  },
  brands: {
    moduleKey: 'brands',
    title: 'Authorized Korean Brands',
    subtitle: 'Shared storefront brand directory.',
  },
  collections: {
    moduleKey: 'collections',
    title: 'Merchandising Collections',
    subtitle: 'Curated collections displayed across HI OPPA.',
  },
  offers: {
    moduleKey: 'offers',
    title: 'Promotions & Flash Deals',
    subtitle: 'Shared promotional rules active on the public storefront.',
  },
  returns: {
    moduleKey: 'returns',
    title: 'Returns & Refunds',
    subtitle: 'Review customer return requests with optional warehouse restocking.',
  },
  coupons: {
    moduleKey: 'coupons',
    title: 'Coupons & Promo Codes',
    subtitle: 'Live checkout discount codes validated server-side during order placement.',
  },
  coordination: {
    moduleKey: 'dashboard',
    title: 'Website Content & Promotion Coordination',
    subtitle: 'Coordinate storefront catalog changes, promo campaigns, and Owner Website CMS approvals.',
  },
  letterhead: {
    moduleKey: 'dashboard',
    title: 'Letterhead Generator & Corporate Document Designer',
    subtitle: 'Design custom A4 company letterheads, compose multilingual letters, export vector PDFs, and manage saved letters.',
  },
  reports: {
    moduleKey: 'reports',
    title: 'Operational Reports & Analytics',
    subtitle: 'Daily/weekly/monthly order trends, low-stock lists, delivery districts, and customer metrics.',
  },
  notifications: {
    moduleKey: 'notifications',
    title: 'System Notifications Center',
    subtitle: 'Real-time order, low-stock, and operational workflow alerts.',
  },
  activity: {
    moduleKey: 'dashboard',
    title: 'My Operational Activity History',
    subtitle: 'Immutable audit trail of actions performed under your Director account.',
  },
  finance: {
    moduleKey: 'finance',
    title: 'Expense & Financial Management',
    subtitle: 'Unified expense tracking, P&L profit margins, sales ledger, and payment reconciliation.',
  },
  expenses: {
    moduleKey: 'expenses',
    title: 'Expense Management',
    subtitle: 'Company expenses, partial settlements, receipts, recurring bills, P&L margins, and payment ledger.',
  },
  'promotional-campaigns': {
    moduleKey: 'promotionalCampaigns',
    title: 'Promotional Campaigns & Countdown',
    subtitle: 'Owner-only homepage promotional banner scheduling and real-time UTC countdown control.',
  },
  'newsletter-subscribers': {
    moduleKey: 'newsletterSubscribers',
    title: 'Newsletter Subscribers',
    subtitle: 'Owner-only audience directory collected from storefront newsletter signups.',
  },
  users: {
    moduleKey: 'users',
    title: 'Director Users & Access Control',
    subtitle: 'Owner-only Director account creation, permission matrix, and deactivation.',
  },
  settings: {
    moduleKey: 'businessSettings',
    title: 'Corporate Business Settings',
    subtitle: 'Company registration, warehouse thresholds, and shipping defaults.',
  },
  'audit-logs': {
    moduleKey: 'auditLogs',
    title: 'Complete Cross-Workspace Audit Logs',
    subtitle: 'Immutable accountability trail of Owner and Director operations.',
  },
  'data-protection': {
    moduleKey: 'dataProtection',
    title: 'Data Protection & Deletion Control',
    subtitle: 'Archive, restore, verify backups, and execute Owner-only permanent deletion safely.',
  },
};

export function ManagementWorkspacePage({
  workspaceType,
  section,
}: {
  workspaceType: WorkspaceRole;
  section: WorkspaceSectionSlug;
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const meta = SECTION_META[section] || SECTION_META.overview;
  const backHref = workspaceType === 'owner' ? '/owner' : '/director';

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [returnsList, setReturnsList] = useState<ReturnRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategoryRecord[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [expensePayments, setExpensePayments] = useState<ExpensePaymentRecord[]>([]);
  const [expenseAttachments, setExpenseAttachments] = useState<ExpenseAttachmentRecord[]>([]);
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpenseConfig[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactions, setTransactions] = useState<SalesTransaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [contentRequests, setContentRequests] = useState<ContentChangeRequest[]>([]);
  const [productPricingConfigs, setProductPricingConfigs] = useState<ProductPricingConfig[]>([]);
  const [specialQuotations, setSpecialQuotations] = useState<SpecialQuotationPrice[]>([]);
  const [walkInSales, setWalkInSales] = useState<WalkInSaleRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invoicePayments, setInvoicePayments] = useState<PaymentRecord[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<NewsletterSubscriberRecord[]>([]);
  const [packagingCategories, setPackagingCategories] = useState<PackagingCategoryRecord[]>([]);
  const [packagingCategoriesLoaded, setPackagingCategoriesLoaded] = useState(false);
  const [packagingMaterials, setPackagingMaterials] = useState<PackagingMaterialRecord[]>([]);
  const [packagingMovements, setPackagingMovements] = useState<PackagingMovementRecord[]>([]);
  const [packagingProfiles, setPackagingProfiles] = useState<PackagingProfileRecord[]>([]);
  const [productPackagingRules, setProductPackagingRules] = useState<ProductPackagingRuleRecord[]>([]);
  const [productPackagingAssignments, setProductPackagingAssignments] = useState<ProductPackagingAssignmentRecord[]>([]);
  const [packagingProfilesLoaded, setPackagingProfilesLoaded] = useState(false);
  const [packagingRulesLoaded, setPackagingRulesLoaded] = useState(false);
  const [packagingAssignmentsLoaded, setPackagingAssignmentsLoaded] = useState(false);
  const [packagingPhase2Error, setPackagingPhase2Error] = useState<string | null>(null);
  const [packagingConsumptions, setPackagingConsumptions] = useState<PackagingConsumptionRecord[]>([]);
  const [packagingReversals, setPackagingReversals] = useState<PackagingConsumptionReversalRecord[]>([]);
  const [courierShipments, setCourierShipments] = useState<CourierShipment[]>([]);

  useEffect(() => {
    const unsubs: (() => void)[] = [];

    if (role === 'owner' || hasPermission('orders', 'view')) {
      unsubs.push(
        subscribeManagementCollection<OrderRecord>('orders', setOrders, {
          orderByField: 'createdAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('courierTracking', 'view')) {
      unsubs.push(
        subscribeManagementCollection<CourierShipment>('courierShipments', setCourierShipments, {
          orderByField: 'updatedAt',
          direction: 'desc',
          maxItems: 300,
        })
      );
    }

    if (
      role === 'owner' ||
      hasPermission('inventory', 'view') ||
      hasPermission('walkInSales', 'view') ||
      hasPermission('finance', 'view')
    ) {
      unsubs.push(
        subscribeManagementCollection<InventoryItem>('inventory', setInventory, {
          orderByField: 'updatedAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('inventory', 'view')) {
      unsubs.push(
        subscribeManagementCollection<StockMovement>('stockMovements', setMovements, {
          orderByField: 'createdAt',
          direction: 'desc',
          maxItems: 150,
        })
      );
    }

    if (
      role === 'owner' ||
      hasPermission('suppliers', 'view') ||
      hasPermission('packagingMaterials', 'view')
    ) {
      unsubs.push(
        subscribeManagementCollection<SupplierRecord>('suppliers', setSuppliers, {
          orderByField: 'updatedAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('packagingMaterials', 'view')) {
      const handlePhase2Err = (msg: string) => setPackagingPhase2Error(msg);
      unsubs.push(
        subscribePackagingCategories((items) => {
          setPackagingCategories(items);
          setPackagingCategoriesLoaded(true);
        }),
        subscribePackagingMaterials(setPackagingMaterials),
        subscribePackagingMovements(setPackagingMovements),
        subscribePackagingProfiles((items) => {
          setPackagingProfiles(items);
          setPackagingProfilesLoaded(true);
          setPackagingPhase2Error(null);
        }, handlePhase2Err),
        subscribeProductPackagingRules((items) => {
          setProductPackagingRules(items);
          setPackagingRulesLoaded(true);
          setPackagingPhase2Error(null);
        }, handlePhase2Err),
        subscribeProductPackagingAssignments((items) => {
          setProductPackagingAssignments(items);
          setPackagingAssignmentsLoaded(true);
          setPackagingPhase2Error(null);
        }, handlePhase2Err),
        subscribePackagingConsumptions(setPackagingConsumptions, handlePhase2Err),
        subscribePackagingConsumptionReversals(setPackagingReversals, handlePhase2Err)
      );
    }

    if (role === 'owner' || hasPermission('purchaseOrders', 'view')) {
      unsubs.push(
        subscribeManagementCollection<PurchaseOrder>('purchaseOrders', setPurchaseOrders, {
          orderByField: 'createdAt',
          direction: 'desc',
        })
      );
    }

    if (
      role === 'owner' ||
      hasPermission('customers', 'view') ||
      hasPermission('walkInSales', 'view') ||
      hasPermission('invoices', 'view')
    ) {
      unsubs.push(
        subscribeManagementCollection<CustomerRecord>('customers', setCustomers, {
          orderByField: 'updatedAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('returns', 'view')) {
      unsubs.push(
        subscribeManagementCollection<ReturnRecord>('returns', setReturnsList, {
          orderByField: 'createdAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('coupons', 'view')) {
      unsubs.push(
        subscribeManagementCollection<CouponRecord>('coupons', setCoupons, {
          orderByField: 'updatedAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner' || hasPermission('pricing', 'view')) {
      unsubs.push(
        subscribeProductPricingConfigs(setProductPricingConfigs),
        subscribeSpecialQuotations(setSpecialQuotations)
      );
    }

    if (role === 'owner' || hasPermission('notifications', 'view')) {
      unsubs.push(
        subscribeManagementCollection<NotificationRecord>(
          'notifications',
          (items) => {
            setNotifications(
              workspaceType === 'owner'
                ? items
                : items.filter((n) => n.targetRole === 'all' || n.targetRole === 'director')
            );
          },
          { orderByField: 'createdAt', direction: 'desc', maxItems: 100 }
        )
      );
    }

    if (role && user?.uid) {
      unsubs.push(subscribeContentRequests(role, user.uid, setContentRequests));
    }

    if (role === 'owner' || hasPermission('auditLogs', 'view')) {
      unsubs.push(
        subscribeManagementCollection<AuditLogRecord>('auditLogs', setAuditLogs, {
          orderByField: 'createdAt',
          direction: 'desc',
          maxItems: 200,
        })
      );
    } else if (role === 'director' && user?.uid) {
      unsubs.push(subscribeOwnAuditLogs(user.uid, setAuditLogs));
    }

    if (role === 'owner' || hasPermission('walkInSales', 'view') || hasPermission('finance', 'view')) {
      unsubs.push(subscribeWalkInSales(setWalkInSales));
    }

    if (role === 'owner' || hasPermission('invoices', 'view')) {
      unsubs.push(subscribeInvoices(setInvoices));
      unsubs.push(subscribeInvoicePayments(setInvoicePayments));
    }

    if (
      role === 'owner' ||
      hasPermission('invoices', 'view') ||
      hasPermission('businessSettings', 'view')
    ) {
      unsubs.push(subscribeBusinessSettings(setBusinessSettings));
    }

    if (role === 'owner' || hasPermission('expenses', 'view') || hasPermission('finance', 'view')) {
      unsubs.push(
        subscribeManagementCollection<ExpenseRecord>('expenses', setExpenses, {
          orderByField: 'createdAt',
          direction: 'desc',
        }),
        subscribeExpenseCategories((items) => {
          setExpenseCategories(items);
          setCategoriesLoaded(true);
        }),
        subscribeExpensePayments(setExpensePayments)
      );
    }

    if (role === 'owner' || hasPermission('expenses', 'view')) {
      unsubs.push(
        subscribeExpenseAttachments(setExpenseAttachments),
        subscribeRecurringExpenses(setRecurringExpenses)
      );
    }

    if (role === 'owner' || hasPermission('finance', 'view')) {
      unsubs.push(
        subscribeManagementCollection<PaymentRecord>('payments', setPayments, {
          orderByField: 'createdAt',
          direction: 'desc',
        }),
        subscribeManagementCollection<SalesTransaction>('salesTransactions', setTransactions, {
          orderByField: 'createdAt',
          direction: 'desc',
        })
      );
    }

    if (role === 'owner') {
      unsubs.push(
        subscribeManagementCollection<ActivityLogEntry>('activityLogs', setActivityLogs, {
          orderByField: 'createdAt',
          direction: 'desc',
          maxItems: 100,
        }),
        subscribeManagementCollection<NewsletterSubscriberRecord>(
          'newsletter_subscribers',
          setNewsletterSubscribers,
          {
            orderByField: 'subscribedAt',
            direction: 'desc',
            maxItems: 500,
          }
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [hasPermission, role, user?.uid, workspaceType]);

  const canViewOrders = role === 'owner' || hasPermission('orders', 'view');
  const canViewWalkIn = role === 'owner' || hasPermission('walkInSales', 'view');
  const canViewInvoices = role === 'owner' || hasPermission('invoices', 'view');
  const canViewPricing = role === 'owner' || hasPermission('pricing', 'view');
  const canViewFinance = role === 'owner' || hasPermission('finance', 'view');
  const canViewExpenses = role === 'owner' || hasPermission('expenses', 'view');

  const canViewCourier = role === 'owner' || hasPermission('courierTracking', 'view');
  const canCreateCourier = role === 'owner' || (canViewCourier && hasPermission('courierTracking', 'create'));

  const canViewPackaging = role === 'owner' || hasPermission('packagingMaterials', 'view');
  const packagingBundle: PackagingIntegrationBundle | undefined = canViewPackaging
    ? {
        materials: packagingMaterials,
        profiles: packagingProfiles,
        rules: productPackagingRules,
        assignments: productPackagingAssignments,
        consumptions: packagingConsumptions,
        reversals: packagingReversals,
        canView: canViewPackaging,
        canConsume: role === 'owner' || hasPermission('packagingMaterials', 'edit'),
        canReverse: role === 'owner' || hasPermission('packagingMaterials', 'delete'),
      }
    : undefined;

  const renderSection = () => {
    switch (section) {
      case 'overview':
        return (
          <OverviewDashboardView
            workspaceType={workspaceType}
            orders={orders}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            inventory={inventory}
            movements={movements}
            customers={customers}
            returnsList={returnsList}
            expenses={canViewExpenses || canViewFinance ? expenses : []}
            purchaseOrders={purchaseOrders}
            auditLogs={auditLogs}
          />
        );
      case 'orders':
        return (
          <OrdersModule
            orders={orders}
            customers={customers}
            auditLogs={auditLogs}
            productPricingConfigs={productPricingConfigs}
            specialQuotations={specialQuotations}
            invoices={canViewInvoices ? invoices : []}
            packagingBundle={packagingBundle}
            courierShipments={canViewCourier ? courierShipments : []}
            canViewCourier={canViewCourier}
            canCreateCourier={canCreateCourier}
          />
        );
      case 'courier-tracking':
        return (
          <CourierTrackingModule
            orders={canViewOrders ? orders : []}
            canReadOrders={canViewOrders}
          />
        );
      case 'walk-in-sales':
        return (
          <WalkInPosModule
            customers={customers}
            inventory={inventory}
            productPricingConfigs={productPricingConfigs}
            specialQuotations={specialQuotations}
            packagingBundle={packagingBundle}
          />
        );
      case 'walk-in-history':
        return (
          <WalkInSalesHistoryModule
            walkInSales={walkInSales}
            invoices={canViewInvoices ? invoices : []}
            packagingBundle={packagingBundle}
          />
        );
      case 'invoices':
        return (
          <InvoicesModule
            invoices={invoices}
            invoicePayments={invoicePayments}
            customers={customers}
            orders={canViewOrders ? orders : []}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            productPricingConfigs={canViewPricing ? productPricingConfigs : []}
            specialQuotations={canViewPricing ? specialQuotations : []}
            businessSettings={businessSettings}
          />
        );
      case 'inventory':
        return <InventoryModule inventory={inventory} movements={movements} />;
      case 'packaging-materials':
        return (
          <PackagingMaterialsModule
            categories={packagingCategories}
            categoriesLoaded={packagingCategoriesLoaded}
            materials={packagingMaterials}
            movements={packagingMovements}
            suppliers={suppliers}
            profiles={packagingProfiles}
            rules={productPackagingRules}
            assignments={productPackagingAssignments}
            consumptions={packagingConsumptions}
            reversals={packagingReversals}
            orders={canViewOrders ? orders : []}
            walkInSales={canViewWalkIn ? walkInSales : []}
            canReadOrders={canViewOrders}
            canReadWalkInSales={canViewWalkIn}
            phase2Loading={
              !packagingProfilesLoaded || !packagingRulesLoaded || !packagingAssignmentsLoaded
            }
            phase2Error={packagingPhase2Error}
          />
        );
      case 'suppliers':
        return (
          <SuppliersPurchasesModule
            initialTab="suppliers"
            suppliers={suppliers}
            purchaseOrders={purchaseOrders}
            inventory={inventory}
          />
        );
      case 'purchase-orders':
        return (
          <SuppliersPurchasesModule
            initialTab="purchaseOrders"
            suppliers={suppliers}
            purchaseOrders={purchaseOrders}
            inventory={inventory}
          />
        );
      case 'landed-cost':
        return (
          <LandedCostModule
            suppliers={suppliers}
            purchaseOrders={purchaseOrders}
            inventory={inventory}
          />
        );
      case 'customers':
        return (
          <CustomersModule
            customers={customers}
            orders={orders}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            payments={canViewFinance ? payments : []}
            invoices={canViewInvoices ? invoices : []}
            businessSettings={businessSettings}
          />
        );
      case 'products':
        return <CatalogOperationsModule mode="products" />;
      case 'pricing':
        return (
          <PricingManagementModule
            productPricingConfigs={productPricingConfigs}
            specialQuotations={specialQuotations}
            customers={customers}
          />
        );
      case 'categories':
        return <CatalogOperationsModule mode="categories" />;
      case 'brands':
        return <CatalogOperationsModule mode="brands" />;
      case 'collections':
        return <CatalogOperationsModule mode="collections" />;
      case 'offers':
        return <CatalogOperationsModule mode="offers" />;
      case 'returns':
        return (
          <ReturnsCouponsModule
            initialTab="returns"
            returnsList={returnsList}
            coupons={coupons}
            orders={orders}
          />
        );
      case 'coupons':
        return (
          <ReturnsCouponsModule
            initialTab="coupons"
            returnsList={returnsList}
            coupons={coupons}
            orders={orders}
          />
        );
      case 'coordination':
        return <ContentCoordinationModule requests={contentRequests} />;
      case 'letterhead':
        return (
          <LetterheadGeneratorModule
            customers={customers}
            suppliers={suppliers}
            businessSettings={businessSettings}
          />
        );
      case 'reports':
        return (
          <ReportsModule
            orders={orders}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            inventory={inventory}
            purchaseOrders={purchaseOrders}
            suppliers={suppliers}
            customers={customers}
            expenses={canViewExpenses || canViewFinance ? expenses : []}
            expenseCategories={expenseCategories}
            returnsList={returnsList}
            transactions={transactions}
            invoices={canViewInvoices ? invoices : []}
            invoicePayments={canViewInvoices ? invoicePayments : []}
          />
        );
      case 'notifications':
        return (
          <NotificationsCenterView
            notifications={notifications}
            orders={orders}
            inventory={inventory}
            purchaseOrders={purchaseOrders}
            payments={payments}
            returnsList={returnsList}
          />
        );
      case 'activity':
        return <DirectorActivityView ownAuditLogs={auditLogs} movements={movements} />;
      case 'finance':
      case 'expenses':
        return (
          <ExpenseManagementModule
            expenses={expenses}
            categories={expenseCategories}
            categoriesLoaded={categoriesLoaded}
            expensePayments={expensePayments}
            expenseAttachments={expenseAttachments}
            recurringConfigs={recurringExpenses}
            auditLogs={auditLogs}
            orders={orders}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            payments={canViewFinance ? payments : []}
            transactions={canViewFinance ? transactions : []}
            inventory={inventory}
            purchaseOrders={purchaseOrders}
            returnsList={returnsList}
            initialTab={section === 'finance' ? 'profit-ledger' : undefined}
          />
        );
      case 'promotional-campaigns':
        return workspaceType === 'owner' && role === 'owner' ? (
          <PromotionalCampaignsModule />
        ) : null;
      case 'newsletter-subscribers':
        return <NewsletterSubscribersModule subscribers={newsletterSubscribers} />;
      case 'users':
        return <UsersManagementModule />;
      case 'settings':
        return <BusinessSettingsView />;
      case 'audit-logs':
        return (
          <AuditLogsView
            auditLogs={auditLogs}
            activityLogs={role === 'owner' ? activityLogs : []}
          />
        );
      case 'data-protection':
        return <DataProtectionModule />;
      default:
        return (
          <OverviewDashboardView
            workspaceType={workspaceType}
            orders={orders}
            walkInSales={canViewWalkIn || canViewFinance ? walkInSales : []}
            inventory={inventory}
            movements={movements}
            customers={customers}
            returnsList={returnsList}
            expenses={canViewExpenses || canViewFinance ? expenses : []}
            purchaseOrders={purchaseOrders}
            auditLogs={auditLogs}
          />
        );
    }
  };

  const guardModuleKey: DirectorModuleKey =
    section === 'expenses' || section === 'finance'
      ? hasPermission('expenses', 'view')
        ? 'expenses'
        : 'finance'
      : meta.moduleKey;

  return (
    <WorkspaceShell
      workspaceType={workspaceType}
      title={meta.title}
      subtitle={meta.subtitle}
    >
      <PermissionGuard moduleKey={guardModuleKey} action="view" backHref={backHref}>
        {renderSection()}
      </PermissionGuard>
    </WorkspaceShell>
  );
}
