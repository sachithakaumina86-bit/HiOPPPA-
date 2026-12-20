import {
  DataProtectionModuleKey,
  DataProtectionTier,
  DirectorModuleKey,
} from './types';

export interface DataProtectionModulePolicy {
  key: DataProtectionModuleKey;
  label: string;
  collectionName: string;
  permissionModuleKey: DirectorModuleKey;
  displayNameFields: string[];
  codeField?: string;
  statusField?: string;
  activeBooleanField?: string;
  /** Whether the Firestore rules for this collection have a strict keys().hasOnly allowlist. */
  hasStrictSourceKeys: boolean;
  /** Whether eligible records in this collection may be permanently deleted by Owner after archiving. */
  allowPermanentDelete: boolean;
  /** Human-readable protection guidance shown in UI. */
  policyNote: string;
  /** Default safe alternative for protected records. */
  safeAlternative: string;
  /** Whether directors can export this module when granted permission. */
  allowDirectorExport: boolean;
  /** Default status restored when originalStatus is missing. */
  defaultRestoreStatus?: string;
}

export const DATA_PROTECTION_MODULES: Record<DataProtectionModuleKey, DataProtectionModulePolicy> = {
  products: {
    key: 'products',
    label: 'Products Catalog',
    collectionName: 'products',
    permissionModuleKey: 'products',
    displayNameFields: ['name', 'slug'],
    codeField: 'sku',
    statusField: 'status',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Eligible products without orders, POS sales, invoices, or inventory links can be archived and Owner-deleted.',
    safeAlternative: 'Archive the product so historical orders and stock ledgers stay intact.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'published',
  },
  categories: {
    key: 'categories',
    label: 'Categories',
    collectionName: 'categories',
    permissionModuleKey: 'categories',
    displayNameFields: ['name', 'slug'],
    codeField: 'slug',
    statusField: 'status',
    activeBooleanField: 'enabled',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Categories referenced by products cannot be permanently deleted until products are reassigned.',
    safeAlternative: 'Archive/disable the category instead of deleting it.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'published',
  },
  brands: {
    key: 'brands',
    label: 'Brands Directory',
    collectionName: 'brands',
    permissionModuleKey: 'brands',
    displayNameFields: ['name', 'slug'],
    codeField: 'slug',
    statusField: 'status',
    activeBooleanField: 'enabled',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Brands referenced by products cannot be permanently deleted.',
    safeAlternative: 'Archive/disable the brand to hide it from the storefront.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'published',
  },
  collections: {
    key: 'collections',
    label: 'Collections',
    collectionName: 'collections',
    permissionModuleKey: 'collections',
    displayNameFields: ['title', 'slug'],
    codeField: 'slug',
    statusField: 'status',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Merchandising collections may be archived and safely deleted by Owner when no longer needed.',
    safeAlternative: 'Archive the collection to retain merchandising history.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'published',
  },
  offers: {
    key: 'offers',
    label: 'Offers & Deals',
    collectionName: 'offers',
    permissionModuleKey: 'offers',
    displayNameFields: ['title', 'slug'],
    codeField: 'slug',
    statusField: 'status',
    activeBooleanField: 'active',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Offers may be archived to deactivate them immediately and deleted by Owner once archived.',
    safeAlternative: 'Archive or deactivate the offer instead of deleting.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'published',
  },
  customers: {
    key: 'customers',
    label: 'Customers CRM',
    collectionName: 'customers',
    permissionModuleKey: 'customers',
    displayNameFields: ['name', 'email', 'phone'],
    codeField: 'phone',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Customers with linked orders, walk-in sales, invoices, or quotations are protected from permanent deletion.',
    safeAlternative: 'Archive the customer record to hide it from active CRM lists while preserving history.',
    allowDirectorExport: true,
  },
  suppliers: {
    key: 'suppliers',
    label: 'Suppliers Directory',
    collectionName: 'suppliers',
    permissionModuleKey: 'suppliers',
    displayNameFields: ['companyName', 'contactPerson'],
    codeField: 'country',
    statusField: 'status',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Suppliers referenced by purchase orders, inventory items, or packaging materials cannot be permanently deleted.',
    safeAlternative: 'Pause/archive the supplier to stop new procurement while keeping references valid.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'active',
  },
  purchaseOrders: {
    key: 'purchaseOrders',
    label: 'Purchase Orders',
    collectionName: 'purchaseOrders',
    permissionModuleKey: 'purchaseOrders',
    displayNameFields: ['poNumber', 'supplierName'],
    codeField: 'poNumber',
    statusField: 'status',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Only draft or cancelled purchase orders may be archived. Ordered or received POs are protected.',
    safeAlternative: 'Cancel unfulfilled POs; keep received POs archived or read-only for inbound audit integrity.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'draft',
  },
  specialQuotations: {
    key: 'specialQuotations',
    label: 'Special Quotations',
    collectionName: 'specialQuotations',
    permissionModuleKey: 'pricing',
    displayNameFields: ['arrangementLabel', 'customerName', 'productName'],
    codeField: 'productSku',
    activeBooleanField: 'active',
    hasStrictSourceKeys: true,
    allowPermanentDelete: true,
    policyNote: 'Quotations can be archived (deactivated) and deleted by Owner only when not referenced by invoices or sales.',
    safeAlternative: 'Deactivate/archive expired quotations to preserve pricing audit history.',
    allowDirectorExport: true,
  },
  coupons: {
    key: 'coupons',
    label: 'Coupons & Vouchers',
    collectionName: 'coupons',
    permissionModuleKey: 'coupons',
    displayNameFields: ['code', 'description'],
    codeField: 'code',
    activeBooleanField: 'active',
    hasStrictSourceKeys: false,
    allowPermanentDelete: true,
    policyNote: 'Coupons used on historical orders cannot be permanently deleted.',
    safeAlternative: 'Deactivate/archive the coupon to prevent future checkout redemption.',
    allowDirectorExport: true,
  },
  orders: {
    key: 'orders',
    label: 'Orders Management',
    collectionName: 'orders',
    permissionModuleKey: 'orders',
    displayNameFields: ['orderId', 'customerName'],
    codeField: 'orderId',
    statusField: 'orderStatus',
    hasStrictSourceKeys: false,
    allowPermanentDelete: false,
    policyNote: 'Completed, confirmed, and shipped orders are protected transaction history. Only cancelled orders may be archived. Never permanently deleted.',
    safeAlternative: 'Cancel the order or process a return/refund record instead of deleting.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'cancelled',
  },
  invoices: {
    key: 'invoices',
    label: 'Invoices & Billing',
    collectionName: 'invoices',
    permissionModuleKey: 'invoices',
    displayNameFields: ['invoiceNumber', 'customerName'],
    codeField: 'invoiceNumber',
    statusField: 'status',
    hasStrictSourceKeys: true,
    allowPermanentDelete: false,
    policyNote: 'Issued, sent, paid, partially paid, and cancelled invoices are protected financial records. Only draft invoices with zero payments may be archived.',
    safeAlternative: 'Cancel an unpaid issued invoice with a mandatory reason; keep financial records immutable.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'draft',
  },
  walkInSales: {
    key: 'walkInSales',
    label: 'POS / Walk-in Sales',
    collectionName: 'walkInSales',
    permissionModuleKey: 'walkInSales',
    displayNameFields: ['receiptNumber', 'customerName', 'id'],
    codeField: 'receiptNumber',
    hasStrictSourceKeys: false,
    allowPermanentDelete: false,
    policyNote: 'Walk-in POS sales are protected transaction history and cannot be archived or permanently deleted.',
    safeAlternative: 'Issue a return, refund, or credit adjustment record instead of deleting.',
    allowDirectorExport: true,
  },
  expenses: {
    key: 'expenses',
    label: 'Company Expenses',
    collectionName: 'expenses',
    permissionModuleKey: 'expenses',
    displayNameFields: ['title', 'expenseNumber'],
    codeField: 'expenseNumber',
    statusField: 'paymentStatus',
    hasStrictSourceKeys: true,
    allowPermanentDelete: false,
    policyNote: 'Paid or partially paid expenses used in financial reporting are protected. Only unpaid expenses without payment records may be archived.',
    safeAlternative: 'Record a correcting note or adjustment entry instead of deleting financial records.',
    allowDirectorExport: true,
  },
  packagingMaterials: {
    key: 'packagingMaterials',
    label: 'Packaging Materials',
    collectionName: 'packagingMaterials',
    permissionModuleKey: 'packagingMaterials',
    displayNameFields: ['name', 'sku'],
    codeField: 'sku',
    statusField: 'status',
    hasStrictSourceKeys: true,
    allowPermanentDelete: false,
    policyNote: 'Packaging materials cannot be permanently deleted to protect stock movement and consumption ledgers. Archive sets status to inactive.',
    safeAlternative: 'Mark the material inactive/archived so historical ledgers remain accurate.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'active',
  },
  packagingCategories: {
    key: 'packagingCategories',
    label: 'Packaging Categories',
    collectionName: 'packagingCategories',
    permissionModuleKey: 'packagingMaterials',
    displayNameFields: ['name', 'slug'],
    codeField: 'slug',
    activeBooleanField: 'active',
    hasStrictSourceKeys: true,
    allowPermanentDelete: false,
    policyNote: 'Packaging categories are protected from permanent deletion by Firestore rules. Archive sets active to false.',
    safeAlternative: 'Deactivate/archive the category instead of deleting it.',
    allowDirectorExport: true,
  },
  packagingProfiles: {
    key: 'packagingProfiles',
    label: 'Packaging Profiles',
    collectionName: 'packagingProfiles',
    permissionModuleKey: 'packagingMaterials',
    displayNameFields: ['name', 'code'],
    codeField: 'code',
    activeBooleanField: 'active',
    hasStrictSourceKeys: true,
    allowPermanentDelete: true,
    policyNote: 'Profiles assigned to products cannot be permanently deleted until unassigned.',
    safeAlternative: 'Deactivate/archive the profile instead of deleting.',
    allowDirectorExport: true,
  },
  companyLetters: {
    key: 'companyLetters',
    label: 'Company Letters',
    collectionName: 'companyLetters',
    permissionModuleKey: 'dashboard',
    displayNameFields: ['subject', 'referenceNumber'],
    codeField: 'referenceNumber',
    statusField: 'status',
    hasStrictSourceKeys: true,
    allowPermanentDelete: true,
    policyNote: 'Only draft company letters may be archived or deleted by Owner. Finalized letters are protected.',
    safeAlternative: 'Archive draft letters or issue a corrected revision letter.',
    allowDirectorExport: true,
    defaultRestoreStatus: 'draft',
  },
};

export const DATA_PROTECTION_MODULE_LIST: DataProtectionModulePolicy[] =
  Object.values(DATA_PROTECTION_MODULES);

export const IMMUTABLE_PROTECTED_LEDGERS: Array<{
  collectionName: string;
  label: string;
  reason: string;
  safeAlternative: string;
}> = [
  {
    collectionName: 'payments',
    label: 'Payment Records',
    reason: 'Auditable customer payment receipts and invoice settlement history.',
    safeAlternative: 'Record a refund or reversing entry with authorization.',
  },
  {
    collectionName: 'expensePayments',
    label: 'Expense Payment Records',
    reason: 'Auditable supplier and operating expense payment settlements.',
    safeAlternative: 'Record a correcting expense adjustment instead of deleting.',
  },
  {
    collectionName: 'salesTransactions',
    label: 'Sales Transaction Ledger',
    reason: 'Primary revenue ledger backing P&L and financial reporting.',
    safeAlternative: 'Create a linked return/refund entry.',
  },
  {
    collectionName: 'stockMovements',
    label: 'Product Stock Movement Ledger',
    reason: 'Immutable inventory quantity audit trail.',
    safeAlternative: 'Post a compensating stock adjustment movement.',
  },
  {
    collectionName: 'packagingMovements',
    label: 'Packaging Movement Ledger',
    reason: 'Immutable packaging stock valuation and movement ledger.',
    safeAlternative: 'Post a stock adjustment or authorized reversal.',
  },
  {
    collectionName: 'packagingConsumptions',
    label: 'Packaging Consumption Ledger',
    reason: 'Immutable record of packaging consumed on orders and POS sales.',
    safeAlternative: 'Use the authorized Packaging Reversal workflow.',
  },
  {
    collectionName: 'packagingConsumptionReversals',
    label: 'Packaging Reversal Ledger',
    reason: 'Immutable audit trail of reversed packaging consumptions.',
    safeAlternative: 'Post a new adjustment or consumption if needed.',
  },
  {
    collectionName: 'auditLogs',
    label: 'System Audit Logs',
    reason: 'Tamper-resistant accountability history across Owner and Director actions.',
    safeAlternative: 'Audit logs are strictly append-only and never deletable.',
  },
  {
    collectionName: 'activityLogs',
    label: 'Owner Activity Logs',
    reason: 'Immutable governance activity trail.',
    safeAlternative: 'Strictly append-only.',
  },
  {
    collectionName: 'invoiceCounters',
    label: 'Invoice Sequence Counters',
    reason: 'Prevents duplicate or broken official invoice numbering.',
    safeAlternative: 'Counters must remain intact permanently.',
  },
];

export const ARCHIVE_REASON_OPTIONS = [
  'Discontinued or no longer active',
  'Duplicate or superseded record',
  'Seasonal / temporary campaign ended',
  'Outdated contact or partner record',
  'Draft discarded before finalization',
  'Data cleanup / housekeeping',
  'Other (specify in notes)',
] as const;

export const PERMANENT_DELETION_REASON_OPTIONS = [
  'Confirmed duplicate test/draft entry',
  'Created in error before any business transaction',
  'Verified obsolete record with approved backup',
  'Data privacy / erasure request (verified no financial tie)',
  'Other (must explain clearly)',
] as const;

const SENSITIVE_KEY_PATTERN = /(password|token|secret|apiKey|refreshToken|idToken|credential|privateKey|signatureImageUrl|base64|receiptData)/i;

export function sanitizeSnapshotData(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (typeof val === 'string') {
      if (/^\s*data:/i.test(val)) {
        clean[key] = '[OMITTED_DATA_URI]';
      } else {
        clean[key] = val.length > 1000 ? `${val.slice(0, 1000)}…` : val;
      }
    } else if (Array.isArray(val)) {
      clean[key] = val.slice(0, 50).map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? sanitizeSnapshotData(item as Record<string, unknown>)
          : item
      );
    } else if (val && typeof val === 'object') {
      clean[key] = sanitizeSnapshotData(val as Record<string, unknown>);
    } else {
      clean[key] = val;
    }
  }
  return clean;
}

export function buildCompactSnapshotJson(raw: Record<string, unknown>, maxBytes = 28000): string {
  try {
    const sanitized = sanitizeSnapshotData(raw);
    const serialized = JSON.stringify(sanitized);
    if (serialized.length <= maxBytes) return serialized;
    const summaryOnly: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(sanitized)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
        summaryOnly[k] = v;
      }
    }
    const fallback = JSON.stringify(summaryOnly);
    return fallback.length <= maxBytes ? fallback : fallback.slice(0, maxBytes - 3) + '...';
  } catch {
    return '{}';
  }
}

export function resolveRecordDisplayName(
  moduleKey: DataProtectionModuleKey,
  recordId: string,
  data: Record<string, unknown>
): string {
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  for (const field of policy.displayNameFields) {
    const val = data[field];
    if (typeof val === 'string' && val.trim()) {
      return val.trim().slice(0, 180);
    }
  }
  return recordId;
}

export function resolveRecordCode(
  moduleKey: DataProtectionModuleKey,
  data: Record<string, unknown>
): string | undefined {
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  if (!policy.codeField) return undefined;
  const val = data[policy.codeField];
  return typeof val === 'string' && val.trim() ? val.trim().slice(0, 80) : undefined;
}

export function resolveOriginalStatus(
  moduleKey: DataProtectionModuleKey,
  data: Record<string, unknown>
): string {
  const policy = DATA_PROTECTION_MODULES[moduleKey];
  if (policy.statusField) {
    const val = data[policy.statusField];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  if (policy.activeBooleanField) {
    return data[policy.activeBooleanField] === false ? 'inactive' : 'active';
  }
  return policy.defaultRestoreStatus || 'active';
}

export function evaluateRecordProtection(
  moduleKey: DataProtectionModuleKey,
  data: Record<string, unknown>
): {
  protectionTier: DataProtectionTier;
  eligibleForArchive: boolean;
  eligibleForPermanentDeleteBase: boolean;
  protectionReason?: string;
} {
  const policy = DATA_PROTECTION_MODULES[moduleKey];

  if (moduleKey === 'walkInSales') {
    return {
      protectionTier: 'protected',
      eligibleForArchive: false,
      eligibleForPermanentDeleteBase: false,
      protectionReason: 'Walk-in POS sales are protected transaction history.',
    };
  }

  if (moduleKey === 'orders') {
    const status = String(data.orderStatus || '').toLowerCase();
    if (status === 'cancelled') {
      return {
        protectionTier: 'deletion_restricted',
        eligibleForArchive: true,
        eligibleForPermanentDeleteBase: false,
        protectionReason: 'Cancelled orders can be archived for housekeeping, but order history is never permanently deleted.',
      };
    }
    return {
      protectionTier: 'protected',
      eligibleForArchive: false,
      eligibleForPermanentDeleteBase: false,
      protectionReason: `Active/completed order (${status || 'unknown'}) is protected transaction history.`,
    };
  }

  if (moduleKey === 'invoices') {
    const status = String(data.status || '').toLowerCase();
    const amountPaid = Number(data.amountPaidLkr || 0);
    const paymentCount = Number(data.paymentCount || 0);
    if (status === 'draft' && amountPaid === 0 && paymentCount === 0) {
      return {
        protectionTier: 'deletion_restricted',
        eligibleForArchive: true,
        eligibleForPermanentDeleteBase: false,
        protectionReason: 'Draft invoices may be archived, but official invoices and billing records are protected from deletion via Data Protection.',
      };
    }
    return {
      protectionTier: 'protected',
      eligibleForArchive: false,
      eligibleForPermanentDeleteBase: false,
      protectionReason: `Finalized/paid invoice (${status || 'issued'}) is a protected financial record.`,
    };
  }

  if (moduleKey === 'expenses') {
    const paymentStatus = String(data.paymentStatus || '').toLowerCase();
    const amountPaid = Number(data.amountPaidLkr || 0);
    if (paymentStatus === 'paid' || paymentStatus === 'partially_paid' || amountPaid > 0) {
      return {
        protectionTier: 'protected',
        eligibleForArchive: false,
        eligibleForPermanentDeleteBase: false,
        protectionReason: 'Paid or partially paid expenses are protected financial reporting records.',
      };
    }
    return {
      protectionTier: 'deletion_restricted',
      eligibleForArchive: true,
      eligibleForPermanentDeleteBase: false,
      protectionReason: 'Unpaid expenses can be archived, but financial records cannot be permanently deleted.',
    };
  }

  if (moduleKey === 'purchaseOrders') {
    const status = String(data.status || '').toLowerCase();
    if (status === 'draft' || status === 'cancelled') {
      return {
        protectionTier: 'eligible',
        eligibleForArchive: true,
        eligibleForPermanentDeleteBase: true,
      };
    }
    return {
      protectionTier: 'protected',
      eligibleForArchive: false,
      eligibleForPermanentDeleteBase: false,
      protectionReason: `Purchase order in status "${status}" has active/inbound stock obligations and is protected.`,
    };
  }

  if (moduleKey === 'companyLetters') {
    const status = String(data.status || '').toLowerCase();
    if (status === 'final') {
      return {
        protectionTier: 'protected',
        eligibleForArchive: false,
        eligibleForPermanentDeleteBase: false,
        protectionReason: 'Finalized official company letters are protected records.',
      };
    }
    return {
      protectionTier: 'eligible',
      eligibleForArchive: true,
      eligibleForPermanentDeleteBase: true,
    };
  }

  if (moduleKey === 'packagingMaterials' || moduleKey === 'packagingCategories') {
    return {
      protectionTier: 'deletion_restricted',
      eligibleForArchive: true,
      eligibleForPermanentDeleteBase: false,
      protectionReason: policy.policyNote,
    };
  }

  if (!policy.allowPermanentDelete) {
    return {
      protectionTier: 'deletion_restricted',
      eligibleForArchive: true,
      eligibleForPermanentDeleteBase: false,
      protectionReason: policy.policyNote,
    };
  }

  return {
    protectionTier: 'eligible',
    eligibleForArchive: true,
    eligibleForPermanentDeleteBase: true,
  };
}

export function deriveDataProtectionKey(collectionName: string, recordId: string): string {
  const safeCol = collectionName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeId = recordId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeCol}__${safeId}`.slice(0, 200);
}

export function isValidDataProtectionModuleKey(val: unknown): val is DataProtectionModuleKey {
  return typeof val === 'string' && val in DATA_PROTECTION_MODULES;
}

export function neutralizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  str = str.replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function recordsToSafeCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const keySet = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) keySet.add(k);
  }
  const headers = Array.from(keySet);
  const lines = [headers.map((h) => neutralizeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => neutralizeCsvCell(row[h])).join(','));
  }
  return lines.join('\n');
}
