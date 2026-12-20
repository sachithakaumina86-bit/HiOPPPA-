import {
  DirectorModuleKey,
  DirectorPermissions,
  DirectorProfile,
  ModulePermissionSet,
  PermissionAction,
  WorkspaceRole,
} from './types';

export const OWNER_ONLY_MODULES: readonly DirectorModuleKey[] = [
  'promotionalCampaigns',
  'newsletterSubscribers',
  'users',
] as const;

export interface ModuleDefinition {
  key: DirectorModuleKey;
  label: string;
  description: string;
  group: 'Operations' | 'Catalog & Pricing' | 'Customer & Retention' | 'Owner-Restricted';
  ownerOnly: boolean;
  supportsApprove?: boolean;
  supportsExport?: boolean;
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    key: 'dashboard',
    label: 'Dashboard Overview',
    description: 'Daily KPIs, live order queue, and operational alerts.',
    group: 'Operations',
    ownerOnly: false,
  },
  {
    key: 'orders',
    label: 'Orders Management',
    description: 'Review orders, verify payments, update shipping status, and dispatch.',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
    supportsExport: true,
  },
  {
    key: 'inventory',
    label: 'Inventory & Stock Control',
    description: 'Track warehouse quantities, reorder levels, batches, and stock adjustments.',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'packagingMaterials',
    label: 'Packaging Materials Inventory',
    description: 'Manage packaging material catalogue, categories, stock receiving, adjustments, and movement ledger.',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'suppliers',
    label: 'Suppliers Directory',
    description: 'Manage Korean & local import partners and lead times.',
    group: 'Operations',
    ownerOnly: false,
  },
  {
    key: 'purchaseOrders',
    label: 'Purchase Orders & Inbound',
    description: 'Create inbound stock shipments and receive inventory lots.',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
  },
  {
    key: 'landedCosts',
    label: 'Landed Cost & Shipments',
    description: 'Calculate multi-product import landed costs, custom charges, allocations, and shipment cost reports.',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
    supportsExport: true,
  },
  {
    key: 'courierTracking',
    label: 'Courier & Tracking Management',
    description: 'Manage courier providers, dispatch parcels from existing orders, update tracking statuses, and export delivery reports.',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'products',
    label: 'Products Catalog',
    description: 'Maintain product SKUs, descriptions, and active availability.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'pricing',
    label: 'Pricing & Tiers (Wholesale / Bulk / Special)',
    description: 'View or manage private wholesale rates, bulk quantity tiers, and special customer quotations.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'categories',
    label: 'Categories',
    description: 'Organize product categories across K-Beauty, K-Food, and Lifestyle.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
  },
  {
    key: 'brands',
    label: 'Brands Directory',
    description: 'Manage authorized Korean brand records.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
  },
  {
    key: 'collections',
    label: 'Collections',
    description: 'Curate merchandising sets and campaign groups.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
  },
  {
    key: 'offers',
    label: 'Offers & Deals',
    description: 'Manage active seasonal discounts and promotions.',
    group: 'Catalog & Pricing',
    ownerOnly: false,
  },
  {
    key: 'customers',
    label: 'Customers CRM',
    description: 'View Sri Lankan customer history, tiers, and contact logs.',
    group: 'Customer & Retention',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'returns',
    label: 'Returns & Refunds',
    description: 'Process customer return requests and optional stock restocking.',
    group: 'Customer & Retention',
    ownerOnly: false,
    supportsApprove: true,
  },
  {
    key: 'coupons',
    label: 'Coupons & Vouchers',
    description: 'Create and monitor promotional discount codes.',
    group: 'Customer & Retention',
    ownerOnly: false,
  },
  {
    key: 'reports',
    label: 'Operational Reports',
    description: 'Sales velocity, low-stock lists, and fulfillment analytics.',
    group: 'Customer & Retention',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'notifications',
    label: 'System Notifications',
    description: 'Real-time low stock, new order, and return alerts.',
    group: 'Operations',
    ownerOnly: false,
  },
  {
    key: 'finance',
    label: 'Finance, Expenses & Profit',
    description: 'Financial ledger, payment reconciliation, and profit margins (Owner-delegable).',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
    supportsExport: true,
  },
  {
    key: 'expenses',
    label: 'Company Expense Management',
    description: 'Company expense ledger, categories, receipt uploads, payments, and recurring schedules (Owner-delegable).',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
    supportsExport: true,
  },
  {
    key: 'walkInSales',
    label: 'Walk-in Office Sales & POS',
    description: 'Direct office point-of-sale billing, partial payments, and walk-in history (Owner-delegable).',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'invoices',
    label: 'Invoices & Billing',
    description: 'Create draft invoices, issue official invoices, export PDFs, record payments, and approve cancellations/reversals.',
    group: 'Operations',
    ownerOnly: false,
    supportsApprove: true,
    supportsExport: true,
  },
  {
    key: 'promotionalCampaigns',
    label: 'Promotional Campaigns & Countdown',
    description: 'Owner-only homepage promotional banner and UTC countdown campaign management.',
    group: 'Owner-Restricted',
    ownerOnly: true,
  },
  {
    key: 'newsletterSubscribers',
    label: 'Newsletter Subscribers',
    description: 'Owner-only view and moderation of storefront email subscribers.',
    group: 'Owner-Restricted',
    ownerOnly: true,
  },
  {
    key: 'users',
    label: 'Users & Director Access',
    description: 'Owner-only provisioning, deactivation, and permission assignment.',
    group: 'Owner-Restricted',
    ownerOnly: true,
  },
  {
    key: 'businessSettings',
    label: 'Business Settings',
    description: 'Corporate details, invoice rules, shipping fees, and warehouse thresholds (Owner-delegable).',
    group: 'Operations',
    ownerOnly: false,
  },
  {
    key: 'auditLogs',
    label: 'Complete Audit Logs',
    description: 'Immutable audit trail of cross-workspace operational actions (Owner-delegable).',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
  {
    key: 'dataProtection',
    label: 'Data Protection & Deletion Control',
    description: 'Archive, restore, backup export, and activity review. Permanent deletion always remains Owner-only.',
    group: 'Operations',
    ownerOnly: false,
    supportsExport: true,
  },
];

const NO_ACCESS: ModulePermissionSet = {
  view: false,
  create: false,
  edit: false,
  delete: false,
  approve: false,
  export: false,
};

const FULL_ACCESS: ModulePermissionSet = {
  view: true,
  create: true,
  edit: true,
  delete: true,
  approve: true,
  export: true,
};

export function createFullOwnerPermissions(): DirectorPermissions {
  const result = {} as DirectorPermissions;
  for (const mod of MODULE_DEFINITIONS) {
    result[mod.key] = { ...FULL_ACCESS };
  }
  return result;
}

export function createDefaultDirectorPermissions(): DirectorPermissions {
  return {
    dashboard: { view: true, create: false, edit: false, delete: false },
    orders: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
    inventory: { view: true, create: true, edit: true, delete: false, export: true },
    packagingMaterials: { ...NO_ACCESS },
    suppliers: { view: true, create: true, edit: true, delete: false },
    purchaseOrders: { view: true, create: true, edit: true, delete: false, approve: false },
    customers: { view: true, create: true, edit: true, delete: false, export: false },
    products: { view: true, create: false, edit: true, delete: false, export: true },
    pricing: { ...NO_ACCESS },
    categories: { view: true, create: false, edit: false, delete: false },
    brands: { view: true, create: false, edit: false, delete: false },
    collections: { view: true, create: false, edit: false, delete: false },
    offers: { view: true, create: false, edit: false, delete: false },
    returns: { view: true, create: true, edit: true, delete: false, approve: false },
    coupons: { view: true, create: true, edit: true, delete: false },
    reports: { view: true, create: false, edit: false, delete: false, export: true },
    notifications: { view: true, create: false, edit: true, delete: false },
    finance: { ...NO_ACCESS },
    expenses: { ...NO_ACCESS },
    walkInSales: { ...NO_ACCESS },
    invoices: { ...NO_ACCESS },
    promotionalCampaigns: { ...NO_ACCESS },
    newsletterSubscribers: { ...NO_ACCESS },
    users: { ...NO_ACCESS },
    businessSettings: { ...NO_ACCESS },
    auditLogs: { ...NO_ACCESS },
    dataProtection: { ...NO_ACCESS },
    landedCosts: { ...NO_ACCESS },
    courierTracking: { ...NO_ACCESS },
  };
}

export function sanitizeDirectorPermissions(
  raw?: Partial<Record<DirectorModuleKey, Partial<ModulePermissionSet>>> | null
): DirectorPermissions {
  const defaults = createDefaultDirectorPermissions();
  const sanitized = {} as DirectorPermissions;

  for (const def of MODULE_DEFINITIONS) {
    if (OWNER_ONLY_MODULES.includes(def.key)) {
      sanitized[def.key] = { ...NO_ACCESS };
      continue;
    }

    const base = defaults[def.key];
    const incoming = raw?.[def.key];
    const view = typeof incoming?.view === 'boolean' ? incoming.view : base.view;

    sanitized[def.key] = {
      view,
      create: view && (typeof incoming?.create === 'boolean' ? incoming.create : base.create),
      edit: view && (typeof incoming?.edit === 'boolean' ? incoming.edit : base.edit),
      delete: view && (typeof incoming?.delete === 'boolean' ? incoming.delete : base.delete),
      approve: view && (typeof incoming?.approve === 'boolean' ? incoming.approve : Boolean(base.approve)),
      export: view && (typeof incoming?.export === 'boolean' ? incoming.export : Boolean(base.export)),
    };
  }

  return sanitized;
}

export function isOwnerOnlyModule(moduleKey: DirectorModuleKey): boolean {
  return OWNER_ONLY_MODULES.includes(moduleKey);
}

export function hasModulePermission(
  role: WorkspaceRole | null,
  directorProfile: DirectorProfile | null,
  moduleKey: DirectorModuleKey,
  action: PermissionAction = 'view'
): boolean {
  if (role === 'owner') {
    return true;
  }
  if (role !== 'director') {
    return false;
  }
  if (OWNER_ONLY_MODULES.includes(moduleKey)) {
    return false;
  }
  if (!directorProfile || !directorProfile.active) {
    return false;
  }
  const modSet = directorProfile.permissions?.[moduleKey];
  if (!modSet) return false;
  if (action !== 'view' && !modSet.view) return false;
  return Boolean(modSet[action]);
}
