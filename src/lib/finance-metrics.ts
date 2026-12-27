import {
  classifyReceiptChannel,
  convertCurrencyAmount,
  parseDateParts,
  parseExpenseAmount,
  type FinancialTargetRecord,
  type RevenueSourceScope,
  type TargetRevenueBasis,
} from "./finance-types";

export interface MetricInvoice {
  id: string;
  amount: number;
  amount_paid?: number;
  currency?: string | null;
  status?: string | null;
  paid_at?: string | null;
  date?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  payment_history?: { amount?: number; date?: string | null }[] | null;
}

export interface MetricReceipt {
  id: string;
  invoice_id?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  rail?: string | null;
  notes?: string | null;
  sale_channel?: "crm" | "pos" | null;
  amount: number;
  currency?: string | null;
  status?: string | null;
  date?: string | null;
  created_at?: string | null;
}

export interface MetricExpense {
  id: string;
  amount: number;
  currency?: string | null;
  category?: string | null;
  date?: string | null;
  created_at?: string | null;
}

export interface AnnualMetrics {
  yearRevenue: number;
  yearTotalRevenue: number;
  yearCrmRevenue: number;
  yearPosRevenue: number;
  yearCrmCount: number;
  yearPosCount: number;
  yearExpenses: number;
  yearNetProfit: number;
  monthlyRevenue: number[];
  monthlyCrmRevenue: number[];
  monthlyPosRevenue: number[];
  monthlyExpenses: number[];
}

export function selectActiveTarget(
  targets: FinancialTargetRecord[],
  now = new Date()
): FinancialTargetRecord | null {
  if (targets.length === 0) return null;
  const currentYear = now.getFullYear();
  const currentMonthIdx = now.getMonth();

  if (currentMonthIdx >= 11) {
    const nextYr = targets.find((t) => t.target_year === currentYear + 1);
    if (nextYr) return nextYr;
  }
  const curr = targets.find((t) => t.target_year === currentYear);
  if (curr) return curr;

  const upcoming = [...targets]
    .filter((t) => t.target_year > currentYear)
    .sort((a, b) => a.target_year - b.target_year);
  if (upcoming.length > 0) return upcoming[0];

  return targets[0];
}

export function computeAnnualMetrics(params: {
  targetYear: number;
  targetCurrency: string;
  baseCurrency: string;
  basis: TargetRevenueBasis;
  source?: RevenueSourceScope;
  invoices: MetricInvoice[];
  receipts: MetricReceipt[];
  expenses: MetricExpense[];
}): AnnualMetrics {
  const {
    targetYear,
    targetCurrency,
    baseCurrency,
    basis,
    source = "both",
    invoices,
    receipts,
    expenses,
  } = params;

  const monthlyCrmRevenue = Array(12).fill(0) as number[];
  const monthlyPosRevenue = Array(12).fill(0) as number[];
  const monthlyExpenses = Array(12).fill(0) as number[];
  let yearCrmCount = 0;
  let yearPosCount = 0;

  const convert = (amt: number, curr?: string | null) =>
    convertCurrencyAmount(amt, curr || baseCurrency, targetCurrency);

  const invoiceIdsWithPayments = new Set<string>();
  const allInvoiceIds = new Set<string>();

  for (const inv of invoices) {
    allInvoiceIds.add(inv.id);
    const status = String(inv.status || "").toUpperCase();
    if (status === "PAID" || status === "PARTIAL" || Number(inv.amount_paid || 0) > 0) {
      invoiceIdsWithPayments.add(inv.id);
    }
  }

  if (basis === "collected") {
    for (const inv of invoices) {
      const amt = parseExpenseAmount(inv.amount);
      const status = String(inv.status || "").toUpperCase();
      if (status === "PAID") {
        const parts = parseDateParts(inv.paid_at, inv.updated_at || inv.created_at || inv.date);
        if (parts && parts.year === targetYear) {
          monthlyCrmRevenue[parts.month] += convert(amt, inv.currency);
          yearCrmCount += 1;
        }
      } else if (status === "PARTIAL" || Number(inv.amount_paid || 0) > 0) {
        const history = Array.isArray(inv.payment_history) ? inv.payment_history : [];
        if (history.length > 0) {
          for (const entry of history) {
            const pAmt = parseExpenseAmount(entry.amount);
            const parts = parseDateParts(entry.date, inv.updated_at || inv.created_at);
            if (pAmt > 0 && parts && parts.year === targetYear) {
              monthlyCrmRevenue[parts.month] += convert(pAmt, inv.currency);
              yearCrmCount += 1;
            }
          }
        } else {
          const paidPortion = Math.min(amt, Math.max(0, parseExpenseAmount(inv.amount_paid)));
          const parts = parseDateParts(inv.updated_at, inv.created_at || inv.date);
          if (paidPortion > 0 && parts && parts.year === targetYear) {
            monthlyCrmRevenue[parts.month] += convert(paidPortion, inv.currency);
            yearCrmCount += 1;
          }
        }
      }
    }

    for (const r of receipts) {
      const status = String(r.status || "PAID").toUpperCase();
      if (status === "VOID" || status === "REFUNDED" || status === "CANCELLED") continue;
      if (r.invoice_id && invoiceIdsWithPayments.has(r.invoice_id)) continue;
      const amt = parseExpenseAmount(r.amount);
      if (amt <= 0) continue;
      const parts = parseDateParts(r.date, r.created_at);
      if (parts && parts.year === targetYear) {
        const val = convert(amt, r.currency);
        if (classifyReceiptChannel(r) === "pos") {
          monthlyPosRevenue[parts.month] += val;
          yearPosCount += 1;
        } else {
          monthlyCrmRevenue[parts.month] += val;
          yearCrmCount += 1;
        }
      }
    }
  } else {
    // Invoiced basis
    for (const inv of invoices) {
      const status = String(inv.status || "").toUpperCase();
      if (status === "VOID" || status === "CANCELLED" || status === "DRAFT") continue;
      const amt = parseExpenseAmount(inv.amount);
      if (amt <= 0) continue;
      const parts = parseDateParts(inv.date, inv.created_at || inv.updated_at);
      if (parts && parts.year === targetYear) {
        monthlyCrmRevenue[parts.month] += convert(amt, inv.currency);
        yearCrmCount += 1;
      }
    }

    for (const r of receipts) {
      const status = String(r.status || "PAID").toUpperCase();
      if (status === "VOID" || status === "REFUNDED" || status === "CANCELLED") continue;
      if (r.invoice_id && allInvoiceIds.has(r.invoice_id)) continue;
      const amt = parseExpenseAmount(r.amount);
      if (amt <= 0) continue;
      const parts = parseDateParts(r.date, r.created_at);
      if (parts && parts.year === targetYear) {
        const val = convert(amt, r.currency);
        if (classifyReceiptChannel(r) === "pos") {
          monthlyPosRevenue[parts.month] += val;
          yearPosCount += 1;
        } else {
          monthlyCrmRevenue[parts.month] += val;
          yearCrmCount += 1;
        }
      }
    }
  }

  for (const exp of expenses) {
    const amt = parseExpenseAmount(exp.amount);
    if (amt <= 0) continue;
    const parts = parseDateParts(exp.date, exp.created_at);
    if (parts && parts.year === targetYear) {
      monthlyExpenses[parts.month] += convert(amt, exp.currency);
    }
  }

  const yearCrmRevenue = monthlyCrmRevenue.reduce((sum, v) => sum + v, 0);
  const yearPosRevenue = monthlyPosRevenue.reduce((sum, v) => sum + v, 0);
  const yearTotalRevenue = yearCrmRevenue + yearPosRevenue;
  const monthlyRevenue =
    source === "crm"
      ? monthlyCrmRevenue
      : source === "pos"
      ? monthlyPosRevenue
      : monthlyCrmRevenue.map((v, i) => v + monthlyPosRevenue[i]);
  const yearRevenue =
    source === "crm"
      ? yearCrmRevenue
      : source === "pos"
      ? yearPosRevenue
      : yearTotalRevenue;
  const yearExpenses = monthlyExpenses.reduce((sum, v) => sum + v, 0);

  return {
    yearRevenue,
    yearTotalRevenue,
    yearCrmRevenue,
    yearPosRevenue,
    yearCrmCount,
    yearPosCount,
    yearExpenses,
    yearNetProfit: yearRevenue - yearExpenses,
    monthlyRevenue,
    monthlyCrmRevenue,
    monthlyPosRevenue,
    monthlyExpenses,
  };
}

export function evaluateTargetPace(
  targetYear: number,
  earned: number,
  targetAmount: number,
  now = new Date()
): {
  pct: number;
  remaining: number;
  expectedPct: number;
  statusLabel: string;
  statusTone: "achieved" | "ahead" | "on_track" | "behind" | "upcoming" | "missed";
} {
  const pct = targetAmount > 0 ? (earned / targetAmount) * 100 : 0;
  const remaining = Math.max(0, targetAmount - earned);
  const currentYear = now.getFullYear();

  if (pct >= 100) {
    return {
      pct,
      remaining: 0,
      expectedPct: 100,
      statusLabel: "Goal Achieved",
      statusTone: "achieved",
    };
  }

  if (targetYear > currentYear) {
    return {
      pct,
      remaining,
      expectedPct: 0,
      statusLabel: `Upcoming ${targetYear}`,
      statusTone: "upcoming",
    };
  }

  if (targetYear < currentYear) {
    return {
      pct,
      remaining,
      expectedPct: 100,
      statusLabel: "Year Closed",
      statusTone: "missed",
    };
  }

  const startOfYear = new Date(currentYear, 0, 1).getTime();
  const endOfYear = new Date(currentYear + 1, 0, 1).getTime();
  const elapsedFraction = Math.min(
    1,
    Math.max(0.01, (now.getTime() - startOfYear) / (endOfYear - startOfYear))
  );
  const expectedPct = elapsedFraction * 100;

  if (pct >= expectedPct + 5) {
    return {
      pct,
      remaining,
      expectedPct,
      statusLabel: "Ahead of Pace",
      statusTone: "ahead",
    };
  }
  if (pct >= expectedPct - 10) {
    return {
      pct,
      remaining,
      expectedPct,
      statusLabel: "On Track",
      statusTone: "on_track",
    };
  }
  return {
    pct,
    remaining,
    expectedPct,
    statusLabel: "Behind Pace",
    statusTone: "behind",
  };
}
