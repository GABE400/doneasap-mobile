export type TargetRevenueBasis = "collected" | "invoiced";
export type CompanyTaxBasis = "net_profit" | "gross_revenue";
export type SaleChannel = "crm" | "pos";
export type RevenueSourceScope = "both" | "crm" | "pos";
export type PayrollFundingSource = "both" | "crm" | "pos";

export function normalizeRevenueSourceScope(raw?: string | null): RevenueSourceScope {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "crm") return "crm";
  if (val === "pos") return "pos";
  return "both";
}

export function normalizePayrollFundingSource(raw?: string | null): PayrollFundingSource {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "crm") return "crm";
  if (val === "pos") return "pos";
  return "both";
}

export function getRevenueSourceLabel(scope: RevenueSourceScope): string {
  if (scope === "crm") return "CRM Customers";
  if (scope === "pos") return "POS Walk-in";
  return "CRM + POS Walk-in";
}

export function getFundingSourceLabel(source: PayrollFundingSource): string {
  if (source === "crm") return "CRM Revenue";
  if (source === "pos") return "POS Walk-in";
  return "Both (Shared)";
}

export function classifyReceiptChannel(receipt: {
  sale_channel?: string | null;
  invoice_id?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  rail?: string | null;
  notes?: string | null;
}): SaleChannel {
  const explicit = String(receipt.sale_channel || "").trim().toLowerCase();
  if (explicit === "pos") return "pos";
  if (explicit === "crm") return "crm";
  if (receipt.invoice_id) return "crm";

  const notes = String(receipt.notes || "");
  const clientName = String(receipt.client_name || "").trim();
  const rail = String(receipt.rail || "");

  if (
    /counter\s*\/?\s*walk-?in|counter\s+sale|pos\s+sale|quick\s+sale|desktop\s+pos|walk-in/i.test(
      notes
    )
  ) {
    return "pos";
  }

  if (/^walk-?in(\s+customer)?$/i.test(clientName)) {
    return "pos";
  }

  if (!receipt.client_id && /\b(cash|pos|mobile\s+money)\b/i.test(rail)) {
    return "pos";
  }

  return "crm";
}

export interface CustomCompanyTaxRule {
  id: string;
  name: string;
  rate: number; // percentage 0..100
  basis: CompanyTaxBasis;
  enabled: boolean;
}

export interface FinancialTargetRecord {
  id: string;
  organization_id: string;
  target_year: number;
  revenue_target: number;
  revenue_source?: RevenueSourceScope;
  crm_revenue_target?: number | null;
  pos_revenue_target?: number | null;
  expense_budget: number | null;
  profit_target: number | null;
  currency: string;
  revenue_basis: TargetRevenueBasis;
  company_tax_rules: CustomCompanyTaxRule[];
  notes: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveFinancialTargetInput {
  targetYear: number;
  revenueTarget: number;
  revenueSource?: RevenueSourceScope;
  crmRevenueTarget?: number | null;
  posRevenueTarget?: number | null;
  expenseBudget?: number | null;
  profitTarget?: number | null;
  currency?: string;
  revenueBasis?: TargetRevenueBasis;
  companyTaxRules?: CustomCompanyTaxRule[];
  notes?: string | null;
}

export type PayrollTaxMode = "percent" | "fixed";

export interface CustomPayrollTaxRule {
  id: string;
  name: string;
  mode: PayrollTaxMode;
  employeeRate: number;
  employerRate: number;
  enabled: boolean;
}

export interface PayrollSettings {
  payrollEnabled: boolean;
  allowAccountantAccess: boolean;
  requirePasswordUnlock: boolean;
  customPayrollTaxes: CustomPayrollTaxRule[];
}

export interface PayrollAuditEntry {
  id: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface PayrollTeamMember {
  userId: string;
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  jobTitle: string | null;
  department: string | null;
  status: string;
  avatarUrl: string | null;
  initials: string;
  isOwner: boolean;
  payrollEntryId: string | null;
  monthlySalary: number;
  currency: string;
  isActive: boolean;
  fundingSource?: PayrollFundingSource;
  notes: string | null;
}

export interface OffAppPayrollEntry {
  id: string;
  name: string;
  role: string;
  monthlySalary: number;
  currency: string;
  isActive: boolean;
  fundingSource?: PayrollFundingSource;
  notes: string | null;
  updatedAt?: string;
}

export interface PayrollFundingBucket {
  count: number;
  grossByCurrency: Record<string, number>;
  employerTaxByCurrency: Record<string, number>;
}

export interface PayrollSummary {
  activeEmployeeCount: number;
  totalsByCurrency: Record<string, number>;
  employeeTaxByCurrency: Record<string, number>;
  employerTaxByCurrency: Record<string, number>;
  byFundingSource?: Record<PayrollFundingSource, PayrollFundingBucket>;
}

export interface ExpenseCategoryDef {
  id: string;
  label: string;
  color: string;
  isCustom?: boolean;
}

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategoryDef[] = [
  { id: "infrastructure", label: "Cloud & Infra", color: "#38BDF8" },
  { id: "payroll", label: "Payroll & Salaries", color: "#818CF8" },
  { id: "contractors", label: "Contractors", color: "#FBBF24" },
  { id: "saas", label: "SaaS & AI Tools", color: "#34D399" },
  { id: "legal", label: "Legal & Tax", color: "#C084FC" },
  { id: "operations", label: "Office & Ops", color: "#94A3B8" },
];

export const CUSTOM_CATEGORY_COLORS = [
  "#F472B6",
  "#22D3EE",
  "#818CF8",
  "#FB923C",
  "#2DD4BF",
  "#A3E635",
];

export const COMMON_CURRENCIES = ["USD", "ZMW", "ZAR", "KES", "NGN", "GBP", "EUR"] as const;

export const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const STARTER_PAYROLL_TAX_PRESETS: {
  label: string;
  shortLabel: string;
  rules: Omit<CustomPayrollTaxRule, "id">[];
}[] = [
  {
    label: "Zambia (PAYE, NAPSA, NHIMA)",
    shortLabel: "Zambia",
    rules: [
      { name: "PAYE (Income Tax)", mode: "percent", employeeRate: 20, employerRate: 0, enabled: true },
      { name: "NAPSA", mode: "percent", employeeRate: 5, employerRate: 5, enabled: true },
      { name: "NHIMA", mode: "percent", employeeRate: 1, employerRate: 1, enabled: true },
    ],
  },
  {
    label: "South Africa (PAYE, UIF, SDL)",
    shortLabel: "South Africa",
    rules: [
      { name: "PAYE", mode: "percent", employeeRate: 18, employerRate: 0, enabled: true },
      { name: "UIF", mode: "percent", employeeRate: 1, employerRate: 1, enabled: true },
      { name: "SDL (Skills Levy)", mode: "percent", employeeRate: 0, employerRate: 1, enabled: true },
    ],
  },
  {
    label: "Kenya (PAYE, NSSF, SHIF, Housing)",
    shortLabel: "Kenya",
    rules: [
      { name: "PAYE", mode: "percent", employeeRate: 20, employerRate: 0, enabled: true },
      { name: "NSSF", mode: "percent", employeeRate: 6, employerRate: 6, enabled: true },
      { name: "SHIF", mode: "percent", employeeRate: 2.75, employerRate: 0, enabled: true },
      { name: "Housing Levy", mode: "percent", employeeRate: 1.5, employerRate: 1.5, enabled: true },
    ],
  },
  {
    label: "USA (Federal, FICA, Medicare)",
    shortLabel: "USA",
    rules: [
      { name: "Federal Withholding", mode: "percent", employeeRate: 15, employerRate: 0, enabled: true },
      { name: "FICA Social Security", mode: "percent", employeeRate: 6.2, employerRate: 6.2, enabled: true },
      { name: "Medicare", mode: "percent", employeeRate: 1.45, employerRate: 1.45, enabled: true },
    ],
  },
  {
    label: "UK (PAYE, National Insurance)",
    shortLabel: "UK",
    rules: [
      { name: "PAYE Income Tax", mode: "percent", employeeRate: 20, employerRate: 0, enabled: true },
      { name: "National Insurance", mode: "percent", employeeRate: 8, employerRate: 13.8, enabled: true },
    ],
  },
];

export function slugifyCategory(label: string): string {
  return (
    String(label || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "operations"
  );
}

export function formatCategoryLabel(raw: string): string {
  const slug = slugifyCategory(raw);
  const builtIn = DEFAULT_EXPENSE_CATEGORIES.find((c) => c.id === slug);
  if (builtIn) return builtIn.label;
  return slug
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function parseExpenseAmount(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  ZMW: "K",
  ZAR: "R",
  KES: "KSh ",
  NGN: "₦",
  GBP: "£",
  EUR: "€",
  JPY: "¥",
  CAD: "CA$",
  AUD: "A$",
  AED: "AED ",
  SGD: "S$",
  INR: "₹",
  GHS: "GH₵",
  UGX: "USh ",
  TZS: "TSh ",
  BWP: "P",
  MWK: "MK",
};

export function getCurrencySymbol(code?: string | null): string {
  const upper = (code || "USD").trim().toUpperCase();
  return CURRENCY_SYMBOLS[upper] ?? `${upper} `;
}

const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1.0,
  ZMW: 20.87,
  EUR: 0.924,
  GBP: 0.789,
  ZAR: 18.4,
  KES: 129.0,
  NGN: 1550.0,
  JPY: 154.2,
  CAD: 1.38,
  AUD: 1.54,
  AED: 3.67,
  SGD: 1.34,
};

export function convertCurrencyAmount(
  amount: number,
  fromCurrency?: string | null,
  toCurrency?: string | null,
  ratesData?: Record<string, number> | null
): number {
  const from = (fromCurrency || toCurrency || "USD").trim().toUpperCase();
  const to = (toCurrency || "USD").trim().toUpperCase();
  if (!Number.isFinite(amount) || from === to) return Number.isFinite(amount) ? amount : 0;

  const getRate = (code: string) => {
    if (code === "USD") return 1.0;
    if (ratesData && ratesData[code]) return Number(ratesData[code]);
    return FALLBACK_USD_RATES[code] ?? 1.0;
  };

  const fromRate = getRate(from);
  const toRate = getRate(to);
  if (!fromRate || !toRate) return amount;
  return (amount / fromRate) * toRate;
}

export function formatMoney(
  amount: number,
  currencyCode?: string | null,
  options?: { compact?: boolean; signed?: boolean }
): string {
  const sym = getCurrencySymbol(currencyCode);
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : options?.signed && safe > 0 ? "+" : "";

  if (options?.compact) {
    if (abs >= 1_000_000_000) return `${sign}${sym}${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 10_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
  }

  return `${sign}${sym}${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function parseDateParts(
  primaryDate?: string | null,
  fallbackIso?: string | null
): { year: number; month: number } | null {
  for (const raw of [primaryDate, fallbackIso]) {
    if (!raw || typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      if (year >= 1970 && month >= 0 && month <= 11) {
        return { year, month };
      }
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return { year: parsed.getFullYear(), month: parsed.getMonth() };
    }
  }
  return null;
}

export function computeSalaryTaxesForAmount(
  grossMonthly: number,
  rules: CustomPayrollTaxRule[]
): {
  employeeTax: number;
  employerTax: number;
  netTakeHome: number;
  totalCompanyCost: number;
} {
  if (grossMonthly <= 0 || rules.length === 0) {
    return {
      employeeTax: 0,
      employerTax: 0,
      netTakeHome: Math.max(0, grossMonthly),
      totalCompanyCost: Math.max(0, grossMonthly),
    };
  }
  let employeeTax = 0;
  let employerTax = 0;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.mode === "percent") {
      employeeTax += (grossMonthly * rule.employeeRate) / 100;
      employerTax += (grossMonthly * rule.employerRate) / 100;
    } else {
      employeeTax += rule.employeeRate;
      employerTax += rule.employerRate;
    }
  }
  const cappedEmployeeTax = Math.min(grossMonthly, employeeTax);
  return {
    employeeTax: Math.round(cappedEmployeeTax * 100) / 100,
    employerTax: Math.round(employerTax * 100) / 100,
    netTakeHome: Math.round((grossMonthly - cappedEmployeeTax) * 100) / 100,
    totalCompanyCost: Math.round((grossMonthly + employerTax) * 100) / 100,
  };
}
