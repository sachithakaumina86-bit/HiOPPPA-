import {
  ExpenseCategoryRecord,
  ExpenseCostScope,
  ExpensePaymentMethod,
  ExpensePaymentStatus,
  ExpenseRecord,
  RecurringFrequency,
} from './types';

export interface DefaultExpenseCategorySpec {
  id: string;
  slug: string;
  name: string;
  description: string;
  displayOrder: number;
  legacyAliases?: string[];
  costScope?: ExpenseCostScope;
}

export const DEFAULT_EXPENSE_CATEGORIES: DefaultExpenseCategorySpec[] = [
  {
    id: 'cat_office_rent',
    slug: 'office-rent',
    name: 'Office Rent',
    description: 'Monthly office, showroom, and warehouse lease or rental payments.',
    displayOrder: 1,
    legacyAliases: ['rent'],
  },
  {
    id: 'cat_electricity_bills',
    slug: 'electricity-bills',
    name: 'Electricity Bills',
    description: 'CEB electricity utility invoices for office and storage units.',
    displayOrder: 2,
    legacyAliases: ['utilities'],
  },
  {
    id: 'cat_water_bills',
    slug: 'water-bills',
    name: 'Water Bills',
    description: 'Water supply and facility sanitation utility bills.',
    displayOrder: 3,
  },
  {
    id: 'cat_internet_telephone',
    slug: 'internet-telephone',
    name: 'Internet & Telephone',
    description: 'Fiber broadband, mobile business lines, and hotline charges.',
    displayOrder: 4,
  },
  {
    id: 'cat_employee_salaries',
    slug: 'employee-salaries',
    name: 'Employee Salaries',
    description: 'Staff payroll, EPF/ETF contributions, allowances, and overtime.',
    displayOrder: 5,
    legacyAliases: ['payroll'],
  },
  {
    id: 'cat_transportation_fuel',
    slug: 'transportation-fuel',
    name: 'Transportation & Fuel',
    description: 'Local dispatch vehicle fuel, port pickup transport, and travel.',
    displayOrder: 6,
  },
  {
    id: 'cat_courier_delivery',
    slug: 'courier-delivery-charges',
    name: 'Courier & Delivery Charges',
    description: 'Islandwide courier partner fees, cash-on-delivery settlement charges, and dispatch.',
    displayOrder: 7,
  },
  {
    id: 'cat_packaging_materials',
    slug: 'packaging-materials',
    name: 'Packaging Materials',
    description: 'Shipping boxes, bubble wrap, thermal labels, tapes, and insulated pouches.',
    displayOrder: 8,
    legacyAliases: ['packaging'],
  },
  {
    id: 'cat_office_supplies',
    slug: 'office-supplies',
    name: 'Office Supplies',
    description: 'Stationery, thermal receipt rolls, printer toner, and daily consumables.',
    displayOrder: 9,
  },
  {
    id: 'cat_marketing_advertising',
    slug: 'marketing-advertising',
    name: 'Marketing & Advertising',
    description: 'Meta/TikTok/Google ad campaigns, influencer promos, and creative production.',
    displayOrder: 10,
    legacyAliases: ['marketing'],
  },
  {
    id: 'cat_software_subscriptions',
    slug: 'software-subscriptions',
    name: 'Software & Subscriptions',
    description: 'Cloud hosting, domains, POS/productivity software, and SaaS renewals.',
    displayOrder: 11,
  },
  {
    id: 'cat_maintenance_repairs',
    slug: 'maintenance-repairs',
    name: 'Maintenance & Repairs',
    description: 'AC servicing, chiller maintenance, equipment repairs, and office upkeep.',
    displayOrder: 12,
  },
  {
    id: 'cat_bank_charges',
    slug: 'bank-charges',
    name: 'Bank Charges',
    description: 'Wire transfer fees, merchant card commissions, and bank account charges.',
    displayOrder: 13,
  },
  {
    id: 'cat_import_shipping',
    slug: 'import-shipping-related',
    name: 'Import & Shipping Related Expenses',
    description: 'Air/sea freight forwarding, customs clearance, duties, and demurrage.',
    displayOrder: 14,
    legacyAliases: ['freight', 'customs_duty'],
    costScope: 'landed_import',
  },
  {
    id: 'cat_other_expenses',
    slug: 'other-expenses',
    name: 'Other Expenses',
    description: 'Miscellaneous verified company expenses not covered by primary categories.',
    displayOrder: 15,
    legacyAliases: ['other'],
  },
];

export const LEGACY_CATEGORY_LABELS: Record<string, string> = {
  freight: 'Import & Shipping Related Expenses',
  customs_duty: 'Import & Shipping Related Expenses',
  packaging: 'Packaging Materials',
  marketing: 'Marketing & Advertising',
  payroll: 'Employee Salaries',
  utilities: 'Electricity Bills',
  rent: 'Office Rent',
  other: 'Other Expenses',
};

export function resolveExpenseCategoryLabel(
  expense: Pick<ExpenseRecord, 'category' | 'categoryId' | 'categoryName'>,
  categories: ExpenseCategoryRecord[] = []
): string {
  if (expense.categoryName && expense.categoryName.trim()) {
    return expense.categoryName.trim();
  }
  const byId = categories.find(
    (c) =>
      (expense.categoryId && c.id === expense.categoryId) ||
      c.slug === expense.category ||
      c.id === expense.category
  );
  if (byId) return byId.name;
  if (LEGACY_CATEGORY_LABELS[expense.category]) {
    return LEGACY_CATEGORY_LABELS[expense.category];
  }
  const byDefault = DEFAULT_EXPENSE_CATEGORIES.find(
    (c) =>
      c.id === expense.categoryId ||
      c.slug === expense.category ||
      c.legacyAliases?.includes(expense.category)
  );
  if (byDefault) return byDefault.name;
  return expense.category ? expense.category.replace(/_/g, ' ') : 'Other Expenses';
}

export function inferExpenseCostScope(
  category: string,
  categoryId?: string,
  explicitScope?: ExpenseCostScope | 'operating'
): ExpenseCostScope {
  if (explicitScope === 'landed_import') {
    return 'landed_import';
  }
  if (explicitScope === 'operating_overhead' || explicitScope === 'operating') {
    return 'operating_overhead';
  }
  if (
    categoryId === 'cat_import_shipping' ||
    category === 'import-shipping-related' ||
    category === 'freight' ||
    category === 'customs_duty'
  ) {
    return 'landed_import';
  }
  return 'operating_overhead';
}

export function computeExpenseTotals(input: {
  baseAmountLkr: number;
  additionalChargesLkr?: number;
  taxLkr?: number;
  discountLkr?: number;
}): {
  baseAmountLkr: number;
  additionalChargesLkr: number;
  taxLkr: number;
  discountLkr: number;
  finalAmountLkr: number;
} {
  const baseAmountLkr = Math.max(0, Math.round(Number(input.baseAmountLkr) || 0));
  const additionalChargesLkr = Math.max(0, Math.round(Number(input.additionalChargesLkr) || 0));
  const taxLkr = Math.max(0, Math.round(Number(input.taxLkr) || 0));
  const gross = baseAmountLkr + additionalChargesLkr + taxLkr;
  const discountLkr = Math.min(gross, Math.max(0, Math.round(Number(input.discountLkr) || 0)));
  const finalAmountLkr = Math.max(0, gross - discountLkr);

  return {
    baseAmountLkr,
    additionalChargesLkr,
    taxLkr,
    discountLkr,
    finalAmountLkr,
  };
}

export function computeExpensePaymentState(
  finalAmountLkr: number,
  requestedPaidLkr: number,
  requestedStatus?: ExpensePaymentStatus
): {
  amountPaidLkr: number;
  outstandingBalanceLkr: number;
  paymentStatus: ExpensePaymentStatus;
} {
  const total = Math.max(0, Math.round(Number(finalAmountLkr) || 0));
  let paid = Math.max(0, Math.round(Number(requestedPaidLkr) || 0));

  if (requestedStatus === 'unpaid') {
    paid = 0;
  } else if (requestedStatus === 'paid') {
    paid = total;
  }

  paid = Math.min(total, paid);
  const outstanding = Math.max(0, total - paid);

  let paymentStatus: ExpensePaymentStatus;
  if (total === 0 || outstanding === 0) {
    paymentStatus = 'paid';
  } else if (paid > 0) {
    paymentStatus = 'partially_paid';
  } else {
    paymentStatus = 'unpaid';
  }

  return {
    amountPaidLkr: paid,
    outstandingBalanceLkr: outstanding,
    paymentStatus,
  };
}

export interface NormalizedExpenseRecord extends ExpenseRecord {
  expenseNumber: string;
  categoryName: string;
  baseAmountLkr: number;
  additionalChargesLkr: number;
  taxLkr: number;
  discountLkr: number;
  finalAmountLkr: number;
  paymentStatus: ExpensePaymentStatus;
  amountPaidLkr: number;
  outstandingBalanceLkr: number;
  attachmentCount: number;
  costScope: ExpenseCostScope;
}

export function normalizeExpenseRecord(
  raw: ExpenseRecord,
  categories: ExpenseCategoryRecord[] = []
): NormalizedExpenseRecord {
  const finalAmountLkr = Math.max(
    0,
    Math.round(raw.finalAmountLkr ?? raw.amountLkr ?? 0)
  );
  const baseAmountLkr = Math.max(
    0,
    Math.round(raw.baseAmountLkr ?? finalAmountLkr)
  );
  const additionalChargesLkr = Math.max(0, Math.round(raw.additionalChargesLkr ?? 0));
  const taxLkr = Math.max(0, Math.round(raw.taxLkr ?? 0));
  const discountLkr = Math.max(0, Math.round(raw.discountLkr ?? 0));

  // Legacy expenses created before payment status support defaulted to paid in full.
  const hasExplicitStatus = Boolean(raw.paymentStatus);
  const rawPaid =
    typeof raw.amountPaidLkr === 'number'
      ? raw.amountPaidLkr
      : hasExplicitStatus
      ? raw.paymentStatus === 'paid'
        ? finalAmountLkr
        : 0
      : finalAmountLkr;

  const payState = computeExpensePaymentState(
    finalAmountLkr,
    rawPaid,
    raw.paymentStatus
  );

  return {
    ...raw,
    expenseNumber:
      raw.expenseNumber && raw.expenseNumber.trim()
        ? raw.expenseNumber.trim()
        : `EXP-${raw.id.replace(/^exp_?/i, '').slice(0, 8).toUpperCase()}`,
    categoryName: resolveExpenseCategoryLabel(raw, categories),
    baseAmountLkr,
    additionalChargesLkr,
    taxLkr,
    discountLkr,
    finalAmountLkr,
    amountLkr: finalAmountLkr,
    paymentMethod: normalizePaymentMethod(raw.paymentMethod),
    paymentStatus: payState.paymentStatus,
    amountPaidLkr: payState.amountPaidLkr,
    outstandingBalanceLkr: payState.outstandingBalanceLkr,
    attachmentCount: Math.max(0, Math.round(raw.attachmentCount ?? 0)),
    costScope: inferExpenseCostScope(raw.category, raw.categoryId, raw.costScope),
  };
}

export function normalizePaymentMethod(method: unknown): ExpensePaymentMethod {
  if (
    method === 'cash' ||
    method === 'bank_transfer' ||
    method === 'card' ||
    method === 'cheque' ||
    method === 'other'
  ) {
    return method;
  }
  return 'bank_transfer';
}

export function computeNextDueDate(currentIsoDate: string, frequency: RecurringFrequency): string {
  const clean = (currentIsoDate || '').slice(0, 10);
  const parts = clean.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return new Date().toISOString().slice(0, 10);
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d));

  if (frequency === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
    return dt.toISOString().slice(0, 10);
  }
  if (frequency === 'monthly') {
    const targetMonth = m; // 0-indexed next month is `m` (since m is 1-based)
    const nextYear = y + Math.floor(targetMonth / 12);
    const nextMonthIdx = targetMonth % 12;
    const daysInTargetMonth = new Date(Date.UTC(nextYear, nextMonthIdx + 1, 0)).getUTCDate();
    const clampedDay = Math.min(d, daysInTargetMonth);
    return new Date(Date.UTC(nextYear, nextMonthIdx, clampedDay)).toISOString().slice(0, 10);
  }
  // yearly
  const nextYear = y + 1;
  const daysInMonth = new Date(Date.UTC(nextYear, m, 0)).getUTCDate();
  const clampedDay = Math.min(d, daysInMonth);
  return new Date(Date.UTC(nextYear, m - 1, clampedDay)).toISOString().slice(0, 10);
}

export function generateExpenseNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `EXP-${y}${m}${d}-${rand}`;
}

export function hasAllowedReceiptMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 5) return false;
  if (mimeType === 'application/pdf') {
    // Allow optional leading whitespace/BOM before %PDF-
    const head = Buffer.from(bytes.subarray(0, 16)).toString('ascii');
    return head.includes('%PDF-');
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    if (bytes.length < 8) return false;
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return false;
}
