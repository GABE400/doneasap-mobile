import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Percent,
  Plus,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react-native";
import { useFinancialTargets } from "@/hooks/use-financial-targets";
import {
  computeAnnualMetrics,
  evaluateTargetPace,
  type MetricExpense,
  type MetricInvoice,
  type MetricReceipt,
} from "@/lib/finance-metrics";
import {
  COMMON_CURRENCIES,
  MONTH_LABELS,
  formatMoney,
  getRevenueSourceLabel,
  normalizeRevenueSourceScope,
  parseExpenseAmount,
  type CompanyTaxBasis,
  type CustomCompanyTaxRule,
  type RevenueSourceScope,
  type TargetRevenueBasis,
} from "@/lib/finance-types";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
} from "@/components/liquid-glass";

interface AnnualTargetPanelProps {
  invoices: MetricInvoice[];
  receipts: MetricReceipt[];
  expenses: MetricExpense[];
  baseCurrency: string;
  isOnline: boolean;
}

export function AnnualTargetPanel({
  invoices,
  receipts,
  expenses,
  baseCurrency,
  isOnline,
}: AnnualTargetPanelProps) {
  const {
    targets,
    hasAccess,
    canEdit,
    isLoading,
    error,
    saveTarget,
    deleteTarget,
  } = useFinancialTargets(isOnline);

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [sourceOverride, setSourceOverride] = useState<RevenueSourceScope | null>(null);
  const [showMonthly, setShowMonthly] = useState(false);

  // Edit / Setup Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formRevenueTarget, setFormRevenueTarget] = useState("");
  const [formRevenueSource, setFormRevenueSource] = useState<RevenueSourceScope>("both");
  const [formCrmSubTarget, setFormCrmSubTarget] = useState("");
  const [formPosSubTarget, setFormPosSubTarget] = useState("");
  const [formExpenseBudget, setFormExpenseBudget] = useState("");
  const [formProfitTarget, setFormProfitTarget] = useState("");
  const [formCurrency, setFormCurrency] = useState(baseCurrency.toUpperCase());
  const [formBasis, setFormBasis] = useState<TargetRevenueBasis>("collected");
  const [formNotes, setFormNotes] = useState("");
  const [formTaxRules, setFormTaxRules] = useState<CustomCompanyTaxRule[]>([]);

  // Inline new tax rule fields inside modal
  const [newTaxName, setNewTaxName] = useState("");
  const [newTaxRate, setNewTaxRate] = useState("");
  const [newTaxBasis, setNewTaxBasis] = useState<CompanyTaxBasis>("net_profit");

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const t of targets) {
      yrs.add(t.target_year);
    }
    return Array.from(yrs).sort((a, b) => a - b);
  }, [currentYear, targets]);

  const activeTarget = useMemo(
    () => targets.find((t) => t.target_year === selectedYear) || null,
    [selectedYear, targets]
  );

  const displayCurrency = (
    activeTarget?.currency ||
    baseCurrency ||
    "USD"
  ).toUpperCase();
  const revenueBasis: TargetRevenueBasis =
    activeTarget?.revenue_basis || "collected";
  const effectiveSource: RevenueSourceScope =
    sourceOverride || normalizeRevenueSourceScope(activeTarget?.revenue_source);

  const metrics = useMemo(
    () =>
      computeAnnualMetrics({
        targetYear: selectedYear,
        targetCurrency: displayCurrency,
        baseCurrency,
        basis: revenueBasis,
        source: effectiveSource,
        invoices,
        receipts,
        expenses,
      }),
    [baseCurrency, displayCurrency, effectiveSource, expenses, invoices, receipts, revenueBasis, selectedYear]
  );

  const pace = useMemo(() => {
    if (!activeTarget || activeTarget.revenue_target <= 0) return null;
    return evaluateTargetPace(
      selectedYear,
      metrics.yearRevenue,
      activeTarget.revenue_target
    );
  }, [activeTarget, metrics.yearRevenue, selectedYear]);

  const taxSummary = useMemo(() => {
    const rules = activeTarget?.company_tax_rules || [];
    const items = rules.map((rule) => {
      const taxableBase =
        rule.basis === "gross_revenue"
          ? Math.max(0, metrics.yearRevenue)
          : Math.max(0, metrics.yearNetProfit);
      const estimated = rule.enabled ? (taxableBase * rule.rate) / 100 : 0;
      return {
        ...rule,
        estimated: Math.round(estimated * 100) / 100,
      };
    });
    const totalTax = items.reduce((sum, r) => sum + r.estimated, 0);
    return {
      items,
      totalTax,
      postTaxNetProfit: metrics.yearNetProfit - totalTax,
    };
  }, [activeTarget, metrics.yearNetProfit, metrics.yearRevenue]);

  const openEditorForYear = (year: number) => {
    const existing = targets.find((t) => t.target_year === year) || null;
    setSelectedYear(year);
    setFormRevenueTarget(existing ? String(existing.revenue_target) : "");
    setFormRevenueSource(
      normalizeRevenueSourceScope(existing?.revenue_source || effectiveSource)
    );
    setFormCrmSubTarget(
      existing?.crm_revenue_target != null ? String(existing.crm_revenue_target) : ""
    );
    setFormPosSubTarget(
      existing?.pos_revenue_target != null ? String(existing.pos_revenue_target) : ""
    );
    setFormExpenseBudget(
      existing?.expense_budget != null ? String(existing.expense_budget) : ""
    );
    setFormProfitTarget(
      existing?.profit_target != null ? String(existing.profit_target) : ""
    );
    setFormCurrency((existing?.currency || baseCurrency || "USD").toUpperCase());
    setFormBasis(existing?.revenue_basis || "collected");
    setFormNotes(existing?.notes || "");
    setFormTaxRules(existing?.company_tax_rules ? [...existing.company_tax_rules] : []);
    setNewTaxName("");
    setNewTaxRate("");
    setNewTaxBasis("net_profit");
    setModalOpen(true);
  };

  const handleAddTaxRule = () => {
    const name = newTaxName.trim();
    const rate = parseExpenseAmount(newTaxRate);
    if (!name) {
      Alert.alert("Tax Name Required", "Enter a tax name (e.g., Corporate Tax, Turnover Tax, VAT).");
      return;
    }
    if (rate <= 0 || rate > 100) {
      Alert.alert("Invalid Rate", "Tax rate must be between 0.01% and 100%.");
      return;
    }
    const next: CustomCompanyTaxRule = {
      id: `ctax-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      rate: Math.round(rate * 100) / 100,
      basis: newTaxBasis,
      enabled: true,
    };
    setFormTaxRules((prev) => [...prev, next]);
    setNewTaxName("");
    setNewTaxRate("");
  };

  const handleToggleTaxRule = (id: string) => {
    setFormTaxRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleDeleteTaxRule = (id: string) => {
    setFormTaxRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSave = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Connect to the internet to save annual financial targets.");
      return;
    }
    const revTarget = parseExpenseAmount(formRevenueTarget);
    if (revTarget <= 0) {
      Alert.alert("Revenue Target Required", "Enter an annual revenue target greater than 0.");
      return;
    }
    const expBudget = formExpenseBudget.trim()
      ? parseExpenseAmount(formExpenseBudget)
      : null;
    const profTarget = formProfitTarget.trim()
      ? parseExpenseAmount(formProfitTarget)
      : null;
    const crmSub =
      formRevenueSource === "both" && formCrmSubTarget.trim()
        ? parseExpenseAmount(formCrmSubTarget)
        : null;
    const posSub =
      formRevenueSource === "both" && formPosSubTarget.trim()
        ? parseExpenseAmount(formPosSubTarget)
        : null;

    setSaving(true);
    try {
      await saveTarget({
        targetYear: selectedYear,
        revenueTarget: revTarget,
        revenueSource: formRevenueSource,
        crmRevenueTarget: crmSub,
        posRevenueTarget: posSub,
        expenseBudget: expBudget,
        profitTarget: profTarget,
        currency: formCurrency,
        revenueBasis: formBasis,
        companyTaxRules: formTaxRules,
        notes: formNotes.trim() || null,
      });
      setSourceOverride(null);
      setModalOpen(false);
    } catch (err) {
      Alert.alert(
        "Save Failed",
        err instanceof Error ? err.message : "Could not save target."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTarget = () => {
    if (!activeTarget) return;
    Alert.alert(
      `Delete ${selectedYear} Target?`,
      "This removes the configured revenue target, budget, and company tax rules for this year.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setSaving(true);
            try {
              await deleteTarget(selectedYear);
              setModalOpen(false);
            } catch (err) {
              Alert.alert(
                "Delete Failed",
                err instanceof Error ? err.message : "Could not delete target."
              );
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  if (isLoading && targets.length === 0) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color={GlassColors.accent} />
        <Text style={styles.loadingText}>Loading annual financial targets...</Text>
      </View>
    );
  }

  if (!hasAccess) {
    return (
      <GlassCard variant="warning" radius={22} style={styles.restrictedCard}>
        <ShieldAlert size={22} color={GlassColors.warning} />
        <Text style={styles.restrictedTitle}>Targets Restricted</Text>
        <Text style={styles.restrictedSub}>
          Annual revenue targets and company tax planning are visible to Owners, Accountants, and Managers.
        </Text>
      </GlassCard>
    );
  }

  const toneColor =
    pace?.statusTone === "achieved" || pace?.statusTone === "ahead"
      ? GlassColors.success
      : pace?.statusTone === "behind" || pace?.statusTone === "missed"
      ? GlassColors.warning
      : pace?.statusTone === "upcoming"
      ? GlassColors.sky
      : GlassColors.accent;

  const StatusIcon =
    pace?.statusTone === "achieved"
      ? Award
      : pace?.statusTone === "ahead" || pace?.statusTone === "on_track"
      ? CheckCircle2
      : pace?.statusTone === "upcoming"
      ? Calendar
      : pace?.statusTone === "behind"
      ? AlertTriangle
      : Clock;

  const expenseBudget = activeTarget?.expense_budget ?? null;
  const expensePct =
    expenseBudget && expenseBudget > 0
      ? (metrics.yearExpenses / expenseBudget) * 100
      : null;
  const overBudget =
    expenseBudget !== null && expenseBudget > 0 && metrics.yearExpenses > expenseBudget;

  const maxMonthlyVal = Math.max(
    1,
    ...metrics.monthlyRevenue,
    ...metrics.monthlyExpenses
  );

  return (
    <View style={styles.wrap}>
      {/* Year Selector + Edit CTA */}
      <View style={styles.topControls}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.yearsRow}
        >
          {availableYears.map((yr) => {
            const selected = yr === selectedYear;
            const configured = targets.some((t) => t.target_year === yr);
            return (
              <Pressable
                key={yr}
                onPress={() => {
                  setSelectedYear(yr);
                  setSourceOverride(null);
                }}
                style={[styles.yearChip, selected && styles.yearChipActive]}
              >
                <Text
                  style={[
                    styles.yearChipText,
                    selected && styles.yearChipTextActive,
                  ]}
                >
                  {yr}
                </Text>
                {configured ? (
                  <View
                    style={[
                      styles.yearDot,
                      selected && { backgroundColor: GlassColors.accentDark },
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {canEdit ? (
          <GlassPill
            variant="accent"
            onPress={() => openEditorForYear(selectedYear)}
            style={styles.editPill}
          >
            {activeTarget ? (
              <Edit3 size={13} color={GlassColors.accent} />
            ) : (
              <Plus size={13} color={GlassColors.accent} />
            )}
            <Text style={styles.editPillText}>
              {activeTarget ? "Edit" : "Set Target"}
            </Text>
          </GlassPill>
        ) : null}
      </View>

      {/* Revenue Source Filter (Both / CRM / POS Walk-in) */}
      <View style={styles.chipsWrap}>
        {(
          [
            { id: "both", label: "Both (CRM + POS)" },
            { id: "crm", label: "CRM Customers" },
            { id: "pos", label: "POS Walk-in" },
          ] as const
        ).map((opt) => (
          <Pressable
            key={opt.id}
            onPress={() => setSourceOverride(opt.id)}
            style={[
              styles.chip,
              effectiveSource === opt.id && styles.chipActive,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                effectiveSource === opt.id && styles.chipTextActive,
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <GlassCard variant="danger" radius={16} style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </GlassCard>
      ) : null}

      {/* Hero Target Progress Card */}
      {activeTarget && pace ? (
        <GlassCard radius={22} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.eyebrow}>
                {selectedYear} TARGET · {getRevenueSourceLabel(effectiveSource).toUpperCase()} ·{" "}
                {revenueBasis === "collected" ? "COLLECTED" : "INVOICED"}
              </Text>
              <Text
                style={styles.heroValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(metrics.yearRevenue, displayCurrency)}
              </Text>
              <Text style={styles.heroSub}>
                of {formatMoney(activeTarget.revenue_target, displayCurrency)} annual goal
              </Text>
            </View>

            <View
              style={[
                styles.statusBadge,
                {
                  borderColor: `${toneColor}55`,
                  backgroundColor: `${toneColor}1F`,
                },
              ]}
            >
              <StatusIcon size={12} color={toneColor} />
              <Text style={[styles.statusBadgeText, { color: toneColor }]}>
                {pace.statusLabel}
              </Text>
            </View>
          </View>

          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                {
                  backgroundColor: toneColor,
                  width: `${Math.min(100, Math.max(pace.pct > 0 ? 3 : 0, pace.pct))}%`,
                },
              ]}
            />
          </View>

          <View style={styles.heroFooter}>
            <Text style={styles.heroFooterText}>
              <Text style={{ color: GlassColors.text, fontWeight: "800" }}>
                {pace.pct.toFixed(1)}%
              </Text>{" "}
              achieved
            </Text>
            <Text style={styles.heroFooterText}>
              {pace.remaining > 0
                ? `${formatMoney(pace.remaining, displayCurrency, { compact: true })} remaining`
                : "Target reached!"}
            </Text>
          </View>

          {activeTarget.notes ? (
            <Text style={styles.notesText}>{activeTarget.notes}</Text>
          ) : null}
        </GlassCard>
      ) : (
        <GlassCard variant="clear" radius={22} style={styles.emptyTargetCard}>
          <Target size={24} color={GlassColors.accent} />
          <Text style={styles.emptyTitle}>No {selectedYear} Target Configured</Text>
          <Text style={styles.emptySub}>
            Set your annual revenue goal, expense budget, profit target, and custom company tax rules to track progress automatically.
          </Text>
          {canEdit ? (
            <GlassButton
              onPress={() => openEditorForYear(selectedYear)}
              style={{ marginTop: 6, paddingVertical: 11, paddingHorizontal: 18 }}
            >
              <Plus size={15} color={GlassColors.accentDark} />
              <Text style={styles.primaryBtnText}>Set {selectedYear} Target</Text>
            </GlassButton>
          ) : null}
        </GlassCard>
      )}

      {/* CRM Customers vs POS Walk-in Revenue Split */}
      <View style={styles.kpiGrid}>
        <GlassCard
          radius={18}
          style={[
            styles.kpiBox,
            effectiveSource === "crm" && { borderColor: GlassColors.sky },
          ]}
        >
          <Text style={[styles.kpiLabel, { color: GlassColors.sky }]}>
            CRM CUSTOMERS
          </Text>
          <Text
            style={styles.kpiVal}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(metrics.yearCrmRevenue, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta} numberOfLines={1}>
            {activeTarget?.crm_revenue_target
              ? `Goal ${formatMoney(activeTarget.crm_revenue_target, displayCurrency, { compact: true })}`
              : `${metrics.yearCrmCount} CRM ${metrics.yearCrmCount === 1 ? "sale" : "sales"}`}
          </Text>
        </GlassCard>

        <GlassCard
          radius={18}
          style={[
            styles.kpiBox,
            effectiveSource === "pos" && { borderColor: GlassColors.accent },
          ]}
        >
          <Text style={[styles.kpiLabel, { color: GlassColors.accent }]}>
            POS WALK-IN
          </Text>
          <Text
            style={styles.kpiVal}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(metrics.yearPosRevenue, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta} numberOfLines={1}>
            {activeTarget?.pos_revenue_target
              ? `Goal ${formatMoney(activeTarget.pos_revenue_target, displayCurrency, { compact: true })}`
              : `${metrics.yearPosCount} walk-in ${metrics.yearPosCount === 1 ? "receipt" : "receipts"}`}
          </Text>
        </GlassCard>
      </View>

      {/* KPI Breakdown Grid */}
      <View style={styles.kpiGrid}>
        <GlassCard radius={18} style={styles.kpiBox}>
          <Text style={styles.kpiLabel}>YTD EXPENSES</Text>
          <Text
            style={[styles.kpiVal, { color: GlassColors.danger }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(metrics.yearExpenses, displayCurrency, { compact: true })}
          </Text>
          {expenseBudget ? (
            <Text
              style={[
                styles.kpiMeta,
                overBudget && { color: GlassColors.danger, fontWeight: "700" },
              ]}
              numberOfLines={1}
            >
              {overBudget ? "Over" : `${(expensePct || 0).toFixed(0)}% of`}{" "}
              {formatMoney(expenseBudget, displayCurrency, { compact: true })}
            </Text>
          ) : (
            <Text style={styles.kpiMeta}>No budget cap set</Text>
          )}
        </GlassCard>

        <GlassCard radius={18} style={styles.kpiBox}>
          <Text style={styles.kpiLabel}>PRE-TAX NET PROFIT</Text>
          <Text
            style={[
              styles.kpiVal,
              {
                color:
                  metrics.yearNetProfit >= 0
                    ? GlassColors.success
                    : GlassColors.danger,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(metrics.yearNetProfit, displayCurrency, { compact: true })}
          </Text>
          {activeTarget?.profit_target ? (
            <Text style={styles.kpiMeta} numberOfLines={1}>
              Goal: {formatMoney(activeTarget.profit_target, displayCurrency, { compact: true })}
            </Text>
          ) : (
            <Text style={styles.kpiMeta}>Revenue minus spend</Text>
          )}
        </GlassCard>
      </View>

      {/* Custom Company Taxes Card */}
      <GlassCard radius={22} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Percent size={14} color={GlassColors.violet} />
            <Text style={styles.sectionTitle}>Custom Company Taxes</Text>
          </View>
          {canEdit ? (
            <Pressable
              onPress={() => openEditorForYear(selectedYear)}
              hitSlop={8}
            >
              <Text style={styles.sectionAction}>Configure</Text>
            </Pressable>
          ) : null}
        </View>

        {taxSummary.items.length === 0 ? (
          <Text style={styles.sectionEmpty}>
            No custom company tax rules configured for {selectedYear}. Add rules like Corporate Income Tax or Turnover Tax to project post-tax net profit.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {taxSummary.items.map((rule) => (
              <View key={rule.id} style={styles.taxRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[
                      styles.taxName,
                      !rule.enabled && { color: GlassColors.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {rule.name} {!rule.enabled ? "(Paused)" : ""}
                  </Text>
                  <Text style={styles.taxMeta}>
                    {rule.rate}% of{" "}
                    {rule.basis === "gross_revenue"
                      ? "Gross Revenue"
                      : "Net Profit"}
                  </Text>
                </View>
                <Text style={styles.taxAmount}>
                  {formatMoney(rule.estimated, displayCurrency)}
                </Text>
              </View>
            ))}

            <View style={styles.taxTotalsBox}>
              <View style={styles.taxTotalLine}>
                <Text style={styles.taxTotalLabel}>Estimated Annual Taxes</Text>
                <Text style={[styles.taxTotalVal, { color: GlassColors.warning }]}>
                  -{formatMoney(taxSummary.totalTax, displayCurrency)}
                </Text>
              </View>
              <View style={styles.taxTotalLine}>
                <Text style={styles.taxTotalLabel}>Post-Tax Net Profit</Text>
                <Text
                  style={[
                    styles.taxTotalVal,
                    {
                      color:
                        taxSummary.postTaxNetProfit >= 0
                          ? GlassColors.success
                          : GlassColors.danger,
                    },
                  ]}
                >
                  {formatMoney(taxSummary.postTaxNetProfit, displayCurrency)}
                </Text>
              </View>
            </View>
          </View>
        )}
      </GlassCard>

      {/* Monthly Breakdown Collapsible */}
      <GlassCard radius={22} style={styles.sectionCard}>
        <Pressable
          onPress={() => setShowMonthly((v) => !v)}
          style={styles.sectionHeaderRow}
        >
          <View style={styles.sectionTitleWrap}>
            <TrendingUp size={14} color={GlassColors.sky} />
            <Text style={styles.sectionTitle}>{selectedYear} Monthly Breakdown</Text>
          </View>
          {showMonthly ? (
            <ChevronUp size={16} color={GlassColors.textSecondary} />
          ) : (
            <ChevronDown size={16} color={GlassColors.textSecondary} />
          )}
        </Pressable>

        {showMonthly ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            {MONTH_LABELS.map((month, idx) => {
              const rev = metrics.monthlyRevenue[idx] || 0;
              const exp = metrics.monthlyExpenses[idx] || 0;
              const net = rev - exp;
              const revW = Math.min(100, (rev / maxMonthlyVal) * 100);
              const expW = Math.min(100, (exp / maxMonthlyVal) * 100);
              return (
                <View key={month} style={styles.monthRow}>
                  <Text style={styles.monthName}>{month}</Text>
                  <View style={styles.monthBarsWrap}>
                    <View style={styles.miniTrack}>
                      <View
                        style={[
                          styles.miniFill,
                          {
                            width: `${revW}%`,
                            backgroundColor: GlassColors.success,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.miniTrack}>
                      <View
                        style={[
                          styles.miniFill,
                          {
                            width: `${expW}%`,
                            backgroundColor: GlassColors.danger,
                          },
                        ]}
                      />
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.monthNet,
                      {
                        color:
                          net >= 0 ? GlassColors.text : GlassColors.danger,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {formatMoney(net, displayCurrency, {
                      compact: true,
                      signed: true,
                    })}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </GlassCard>

      {/* Set / Edit Target Sheet Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {selectedYear} Annual Target &amp; Taxes
              </Text>
              <GlassPill
                onPress={() => !saving && setModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 11, paddingBottom: 12 }}
            >
              <Text style={styles.fieldLabel}>ANNUAL REVENUE TARGET ({formCurrency}) *</Text>
              <GlassInput
                value={formRevenueTarget}
                onChangeText={setFormRevenueTarget}
                placeholder="e.g. 500000"
                keyboardType="decimal-pad"
              />

              <Text style={styles.fieldLabel}>EXPENSE BUDGET CAP (OPTIONAL)</Text>
              <GlassInput
                value={formExpenseBudget}
                onChangeText={setFormExpenseBudget}
                placeholder="e.g. 250000"
                keyboardType="decimal-pad"
              />

              <Text style={styles.fieldLabel}>NET PROFIT TARGET (OPTIONAL)</Text>
              <GlassInput
                value={formProfitTarget}
                onChangeText={setFormProfitTarget}
                placeholder="e.g. 200000"
                keyboardType="decimal-pad"
              />

              <Text style={styles.fieldLabel}>TARGET CURRENCY</Text>
              <View style={styles.chipsWrap}>
                {COMMON_CURRENCIES.map((cur) => (
                  <Pressable
                    key={cur}
                    onPress={() => setFormCurrency(cur)}
                    style={[
                      styles.chip,
                      formCurrency === cur && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        formCurrency === cur && styles.chipTextActive,
                      ]}
                    >
                      {cur}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>REVENUE SOURCE FOR THIS TARGET</Text>
              <View style={styles.chipsWrap}>
                {(
                  [
                    { id: "both", label: "Both (CRM + POS)" },
                    { id: "crm", label: "CRM Only" },
                    { id: "pos", label: "POS Walk-in Only" },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.id}
                    onPress={() => setFormRevenueSource(opt.id)}
                    style={[
                      styles.chip,
                      formRevenueSource === opt.id && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        formRevenueSource === opt.id && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {formRevenueSource === "both" ? (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>
                    OPTIONAL CHANNEL SUB-GOALS (CRM &amp; POS WALK-IN)
                  </Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <GlassInput
                      value={formCrmSubTarget}
                      onChangeText={setFormCrmSubTarget}
                      placeholder="CRM Goal"
                      keyboardType="decimal-pad"
                      style={{ flex: 1 }}
                    />
                    <GlassInput
                      value={formPosSubTarget}
                      onChangeText={setFormPosSubTarget}
                      placeholder="POS Walk-in Goal"
                      keyboardType="decimal-pad"
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>REVENUE BASIS</Text>
              <View style={styles.chipsWrap}>
                {(
                  [
                    { id: "collected", label: "Collected Cash" },
                    { id: "invoiced", label: "Invoiced Revenue" },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.id}
                    onPress={() => setFormBasis(opt.id)}
                    style={[
                      styles.chip,
                      formBasis === opt.id && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        formBasis === opt.id && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* Custom Company Tax Rules Builder */}
              <Text style={[styles.fieldLabel, { marginTop: 4 }]}>
                CUSTOM COMPANY TAX RULES
              </Text>
              {formTaxRules.map((rule) => (
                <View key={rule.id} style={styles.modalTaxRow}>
                  <Pressable
                    onPress={() => handleToggleTaxRule(rule.id)}
                    style={{ flex: 1, minWidth: 0 }}
                  >
                    <Text
                      style={[
                        styles.taxName,
                        !rule.enabled && {
                          color: GlassColors.textMuted,
                          textDecorationLine: "line-through",
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {rule.name} · {rule.rate}%
                    </Text>
                    <Text style={styles.taxMeta}>
                      Basis: {rule.basis === "gross_revenue" ? "Gross Revenue" : "Net Profit"} · Tap to {rule.enabled ? "pause" : "enable"}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleDeleteTaxRule(rule.id)}
                    hitSlop={10}
                    style={styles.trashBtn}
                  >
                    <Trash2 size={14} color={GlassColors.danger} />
                  </Pressable>
                </View>
              ))}

              <GlassCard variant="clear" radius={16} style={styles.addTaxBox}>
                <GlassInput
                  value={newTaxName}
                  onChangeText={setNewTaxName}
                  placeholder="Tax name (e.g. Corporate Tax, Turnover Tax)"
                />
                <View style={styles.taxInputsRow}>
                  <GlassInput
                    value={newTaxRate}
                    onChangeText={setNewTaxRate}
                    placeholder="Rate %"
                    keyboardType="decimal-pad"
                    style={{ flex: 1 }}
                  />
                  <Pressable
                    onPress={() =>
                      setNewTaxBasis((b) =>
                        b === "net_profit" ? "gross_revenue" : "net_profit"
                      )
                    }
                    style={styles.basisToggleBtn}
                  >
                    <Text style={styles.basisToggleText}>
                      {newTaxBasis === "net_profit" ? "Net Profit" : "Gross Rev"}
                    </Text>
                  </Pressable>
                </View>
                <GlassButton
                  variant="secondary"
                  onPress={handleAddTaxRule}
                  style={{ paddingVertical: 10 }}
                >
                  <Plus size={14} color={GlassColors.accent} />
                  <Text style={styles.secondaryBtnText}>Add Tax Rule</Text>
                </GlassButton>
              </GlassCard>

              <Text style={styles.fieldLabel}>NOTES (OPTIONAL)</Text>
              <GlassInput
                value={formNotes}
                onChangeText={setFormNotes}
                placeholder="Key milestones, growth assumptions..."
                multiline
                style={{ minHeight: 68, textAlignVertical: "top" }}
              />

              <GlassButton
                onPress={() => {
                  void handleSave();
                }}
                disabled={saving}
                style={{ marginTop: 4 }}
              >
                {saving ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>Save {selectedYear} Target</Text>
                )}
              </GlassButton>

              {activeTarget ? (
                <GlassButton
                  variant="danger"
                  onPress={handleDeleteTarget}
                  disabled={saving}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Delete {selectedYear} Target</Text>
                </GlassButton>
              ) : null}
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
  },
  loadingText: {
    color: GlassColors.textSecondary,
    fontSize: 13,
  },
  restrictedCard: {
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  restrictedTitle: {
    color: GlassColors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  restrictedSub: {
    color: GlassColors.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  topControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  yearsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  yearChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  yearChipActive: {
    backgroundColor: GlassColors.accent,
    borderColor: GlassColors.accent,
  },
  yearChipText: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    fontWeight: "700",
  },
  yearChipTextActive: {
    color: GlassColors.accentDark,
    fontWeight: "800",
  },
  yearDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: GlassColors.accent,
  },
  editPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  editPillText: {
    color: GlassColors.accent,
    fontSize: 12,
    fontWeight: "800",
  },
  errorCard: {
    padding: 12,
  },
  errorText: {
    color: GlassColors.danger,
    fontSize: 12.5,
  },
  heroCard: {
    padding: 16,
    gap: 11,
  },
  heroHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  eyebrow: {
    color: GlassColors.textMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  heroValue: {
    color: GlassColors.text,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 2,
  },
  heroSub: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
  },
  barTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
  },
  heroFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroFooterText: {
    color: GlassColors.textSecondary,
    fontSize: 12,
  },
  notesText: {
    color: GlassColors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  emptyTargetCard: {
    padding: 22,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    color: GlassColors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  emptySub: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    textAlign: "center",
    lineHeight: 18,
  },
  kpiGrid: {
    flexDirection: "row",
    gap: 10,
  },
  kpiBox: {
    flex: 1,
    padding: 14,
    gap: 3,
  },
  kpiLabel: {
    color: GlassColors.textMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  kpiVal: {
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 2,
  },
  kpiMeta: {
    color: GlassColors.textSecondary,
    fontSize: 11,
  },
  sectionCard: {
    padding: 16,
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  sectionTitle: {
    color: GlassColors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  sectionAction: {
    color: GlassColors.accent,
    fontSize: 12,
    fontWeight: "700",
  },
  sectionEmpty: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  taxRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
  },
  taxName: {
    color: GlassColors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  taxMeta: {
    color: GlassColors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  taxAmount: {
    color: GlassColors.warning,
    fontSize: 13,
    fontWeight: "800",
  },
  taxTotalsBox: {
    marginTop: 4,
    padding: 11,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    gap: 6,
  },
  taxTotalLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  taxTotalLabel: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  taxTotalVal: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  monthName: {
    color: GlassColors.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
    width: 30,
  },
  monthBarsWrap: {
    flex: 1,
    gap: 3,
  },
  miniTrack: {
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.07)",
    overflow: "hidden",
  },
  miniFill: {
    height: "100%",
    borderRadius: 999,
  },
  monthNet: {
    fontSize: 11.5,
    fontWeight: "700",
    width: 72,
    textAlign: "right",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(2, 6, 16, 0.66)",
    justifyContent: "flex-end",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  modalTitle: {
    color: GlassColors.text,
    fontSize: 17,
    fontWeight: "800",
    flex: 1,
  },
  closePill: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  fieldLabel: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  chipActive: {
    backgroundColor: GlassColors.accent,
    borderColor: GlassColors.accent,
  },
  chipText: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  chipTextActive: {
    color: GlassColors.accentDark,
    fontWeight: "800",
  },
  modalTaxRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  trashBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(239, 68, 68, 0.14)",
  },
  addTaxBox: {
    padding: 12,
    gap: 9,
  },
  taxInputsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  basisToggleBtn: {
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: "rgba(167, 139, 250, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.36)",
  },
  basisToggleText: {
    color: GlassColors.violet,
    fontSize: 12,
    fontWeight: "800",
  },
  primaryBtnText: {
    color: GlassColors.accentDark,
    fontSize: 14,
    fontWeight: "800",
  },
  secondaryBtnText: {
    color: GlassColors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  dangerBtnText: {
    color: GlassColors.danger,
    fontSize: 13.5,
    fontWeight: "800",
  },
});
