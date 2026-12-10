import { normalizeExpenseRecord } from './expense-validation';
import {
  ExpenseRecord,
  InventoryItem,
  OrderRecord,
  Product,
  PurchaseOrder,
  ReturnRecord,
  WalkInSaleRecord,
} from './types';

export type DateFilterPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'all'
  | 'custom';

export interface DateRangeValue {
  preset: DateFilterPreset;
  startDate: string;
  endDate: string;
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveDateBounds(
  range: DateRangeValue,
  now: Date = new Date()
): { startIso: string | null; endIso: string | null } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (range.preset) {
    case 'today': {
      const iso = formatIsoDate(today);
      return { startIso: iso, endIso: iso };
    }
    case 'yesterday': {
      const yest = new Date(today);
      yest.setDate(yest.getDate() - 1);
      const iso = formatIsoDate(yest);
      return { startIso: iso, endIso: iso };
    }
    case 'last_7_days': {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(today) };
    }
    case 'last_30_days': {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(today) };
    }
    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(today) };
    }
    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(end) };
    }
    case 'custom': {
      return {
        startIso: range.startDate || null,
        endIso: range.endDate || null,
      };
    }
    case 'all':
    default:
      return { startIso: null, endIso: null };
  }
}

export function isDateInRange(
  dateStr: string | undefined,
  bounds: { startIso: string | null; endIso: string | null }
): boolean {
  if (!bounds.startIso && !bounds.endIso) return true;
  if (!dateStr) return false;
  const isoDay = dateStr.slice(0, 10);
  if (bounds.startIso && isoDay < bounds.startIso) return false;
  if (bounds.endIso && isoDay > bounds.endIso) return false;
  return true;
}

export interface FinancialProfitSummary {
  grossSales: number;
  netSales: number;
  onlineGrossSales: number;
  walkInGrossSales: number;
  walkInCollectedSales: number;
  walkInOutstandingBalance: number;
  walkInCount: number;
  pipelineSales: number;
  pipelineCount: number;
  deliveredCount: number;
  refundedTotal: number;
  totalExpenses: number;
  paidExpenses: number;
  outstandingExpenses: number;
  operatingExpensesOnly: number;
  importLandedExpenses: number;
  operatingSurplusDeficit: number;
  cogsAvailable: boolean;
  cogsMissingSkus: string[];
  cogsTotal: number | null;
  grossProfit: number | null;
  netProfit: number | null;
  inventoryRetailValue: number;
  inventoryCostValue: number | null;
  inventoryCostComplete: boolean;
}

/**
 * Computes Recognized Revenue (delivered online orders + completed walk-in office sales minus refunded returns),
 * Active Order Pipeline, Expenses (with Paid vs Unpaid & Operating vs Import-Landed breakdown), COGS, Gross Profit,
 * Net Profit, and Operating Cash Surplus/Deficit strictly from verified persisted data. Never fabricates COGS or
 * Net Profit when unit cost data is incomplete and never double-counts across channels or purchase orders.
 */
export function computeFinancialProfitSummary(params: {
  orders: OrderRecord[];
  walkInSales?: WalkInSaleRecord[];
  expenses: ExpenseRecord[];
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrder[];
  products: Product[];
  returnsList?: ReturnRecord[];
}): FinancialProfitSummary {
  const {
    orders,
    walkInSales = [],
    expenses,
    inventory,
    purchaseOrders,
    products,
    returnsList = [],
  } = params;

  const unitCostByProductId = new Map<string, number>();
  for (const inv of inventory) {
    if (inv.productId && typeof inv.unitCostLkr === 'number' && inv.unitCostLkr > 0) {
      unitCostByProductId.set(inv.productId, inv.unitCostLkr);
    }
  }
  for (const po of purchaseOrders) {
    if (po.status === 'cancelled') continue;
    for (const item of po.items || []) {
      if (
        item.productId &&
        !unitCostByProductId.has(item.productId) &&
        typeof item.unitCostLkr === 'number' &&
        item.unitCostLkr > 0
      ) {
        unitCostByProductId.set(item.productId, item.unitCostLkr);
      }
    }
  }

  const deliveredOrders = orders.filter((o) => o.orderStatus === 'delivered');
  const pipelineOrders = orders.filter(
    (o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'delivered'
  );
  const completedWalkIns = walkInSales.filter((w) => w.saleStatus !== 'voided');

  const refundedTotal = returnsList
    .filter((r) => r.status === 'refunded')
    .reduce((s, r) => s + (r.refundAmountLkr || 0), 0);

  const onlineGrossSales = deliveredOrders.reduce((s, o) => s + (o.total || 0), 0);
  const walkInGrossSales = completedWalkIns.reduce((s, w) => s + (w.finalPayableLkr || 0), 0);
  const walkInCollectedSales = completedWalkIns.reduce((s, w) => s + (w.amountPaidLkr || 0), 0);
  const walkInOutstandingBalance = completedWalkIns.reduce(
    (s, w) => s + (w.outstandingBalanceLkr || 0),
    0
  );

  const grossSales = onlineGrossSales + walkInGrossSales;
  const deliveredMerchNet =
    deliveredOrders.reduce((s, o) => s + Math.max(0, (o.subtotal || 0) - (o.discount || 0)), 0) +
    walkInGrossSales;
  const netSales = Math.max(0, deliveredMerchNet - refundedTotal);
  const pipelineSales = pipelineOrders.reduce((s, o) => s + (o.total || 0), 0);

  let totalExpenses = 0;
  let paidExpenses = 0;
  let outstandingExpenses = 0;
  let operatingExpensesOnly = 0;
  let importLandedExpenses = 0;

  for (const rawExp of expenses) {
    const exp = normalizeExpenseRecord(rawExp);
    totalExpenses += exp.finalAmountLkr;
    paidExpenses += exp.amountPaidLkr;
    outstandingExpenses += exp.outstandingBalanceLkr;
    if (exp.costScope === 'landed_import') {
      importLandedExpenses += exp.finalAmountLkr;
    } else {
      operatingExpensesOnly += exp.finalAmountLkr;
    }
  }

  const operatingSurplusDeficit = grossSales - refundedTotal - totalExpenses;

  const missingSet = new Set<string>();
  let cogsAccum = 0;
  let itemCountChecked = 0;

  for (const ord of deliveredOrders) {
    for (const line of ord.items || []) {
      itemCountChecked += 1;
      const cost = unitCostByProductId.get(line.productId);
      if (cost === undefined || cost <= 0) {
        missingSet.add(line.productName || line.productId);
      } else {
        cogsAccum += cost * Math.max(1, line.quantity || 1);
      }
    }
  }

  for (const sale of completedWalkIns) {
    for (const line of sale.items || []) {
      itemCountChecked += 1;
      const cost = unitCostByProductId.get(line.productId);
      if (cost === undefined || cost <= 0) {
        missingSet.add(line.productName || line.productId);
      } else {
        cogsAccum += cost * Math.max(1, line.quantity || 1);
      }
    }
  }

  const cogsAvailable = itemCountChecked === 0 || missingSet.size === 0;
  const cogsTotal = cogsAvailable ? cogsAccum : null;
  const grossProfit = cogsTotal !== null ? grossSales - refundedTotal - cogsTotal : null;
  const netProfit = grossProfit !== null ? grossProfit - totalExpenses : null;

  const invByProd = new Map(inventory.map((i) => [i.productId || i.id, i]));
  let inventoryRetailValue = 0;
  let inventoryCostAccum = 0;
  let inventoryCostComplete = true;

  for (const p of products) {
    const inv = invByProd.get(p.id);
    const qty = Math.max(0, inv ? inv.currentStock : p.stockQuantity || 0);
    inventoryRetailValue += qty * (p.priceLkr || 0);
    if (qty > 0) {
      const cost = unitCostByProductId.get(p.id);
      if (cost === undefined || cost <= 0) {
        inventoryCostComplete = false;
      } else {
        inventoryCostAccum += qty * cost;
      }
    }
  }

  return {
    grossSales,
    netSales,
    onlineGrossSales,
    walkInGrossSales,
    walkInCollectedSales,
    walkInOutstandingBalance,
    walkInCount: completedWalkIns.length,
    pipelineSales,
    pipelineCount: pipelineOrders.length,
    deliveredCount: deliveredOrders.length + completedWalkIns.length,
    refundedTotal,
    totalExpenses,
    paidExpenses,
    outstandingExpenses,
    operatingExpensesOnly,
    importLandedExpenses,
    operatingSurplusDeficit,
    cogsAvailable,
    cogsMissingSkus: Array.from(missingSet),
    cogsTotal,
    grossProfit,
    netProfit,
    inventoryRetailValue,
    inventoryCostValue: inventoryCostComplete ? inventoryCostAccum : null,
    inventoryCostComplete,
  };
}
