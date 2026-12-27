import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Target,
} from "lucide-react-native";
import { useFinancialTargets } from "@/hooks/use-financial-targets";
import {
  computeAnnualMetrics,
  evaluateTargetPace,
  selectActiveTarget,
  type MetricExpense,
  type MetricInvoice,
  type MetricReceipt,
} from "@/lib/finance-metrics";
import {
  formatMoney,
  getRevenueSourceLabel,
  normalizeRevenueSourceScope,
} from "@/lib/finance-types";
import { GlassCard, GlassColors } from "@/components/liquid-glass";

interface OverviewTargetCardProps {
  invoices: MetricInvoice[];
  receipts: MetricReceipt[];
  expenses: MetricExpense[];
  baseCurrency: string;
  isOnline: boolean;
  onPressManage: () => void;
}

export function OverviewTargetCard({
  invoices,
  receipts,
  expenses,
  baseCurrency,
  isOnline,
  onPressManage,
}: OverviewTargetCardProps) {
  const { targets, hasAccess, canEdit, isLoading } = useFinancialTargets(isOnline);

  const activeTarget = useMemo(() => selectActiveTarget(targets), [targets]);

  const summary = useMemo(() => {
    if (!activeTarget || activeTarget.revenue_target <= 0) return null;
    const targetCurrency = (activeTarget.currency || baseCurrency || "USD").toUpperCase();
    const source = normalizeRevenueSourceScope(activeTarget.revenue_source);
    const metrics = computeAnnualMetrics({
      targetYear: activeTarget.target_year,
      targetCurrency,
      baseCurrency,
      basis: activeTarget.revenue_basis,
      source,
      invoices,
      receipts,
      expenses,
    });
    const pace = evaluateTargetPace(
      activeTarget.target_year,
      metrics.yearRevenue,
      activeTarget.revenue_target
    );
    return {
      targetCurrency,
      source,
      earned: metrics.yearRevenue,
      expenses: metrics.yearExpenses,
      netProfit: metrics.yearNetProfit,
      ...pace,
    };
  }, [activeTarget, baseCurrency, expenses, invoices, receipts]);

  if (isLoading && targets.length === 0) return null;
  if (!hasAccess) return null;

  if (!activeTarget || !summary) {
    if (!canEdit) return null;
    return (
      <Pressable
        onPress={onPressManage}
        style={({ pressed }) => [pressed && { opacity: 0.85 }]}
      >
        <GlassCard variant="accent" radius={22} style={styles.emptyCard}>
          <View style={styles.orb}>
            <Target size={18} color={GlassColors.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.emptyTitle}>Set Annual Revenue Target</Text>
            <Text style={styles.emptySub}>
              Track YTD revenue pace, expense budgets, and custom company taxes.
            </Text>
          </View>
          <ArrowRight size={16} color={GlassColors.accent} />
        </GlassCard>
      </Pressable>
    );
  }

  const toneColor =
    summary.statusTone === "achieved" || summary.statusTone === "ahead"
      ? GlassColors.success
      : summary.statusTone === "behind" || summary.statusTone === "missed"
      ? GlassColors.warning
      : summary.statusTone === "upcoming"
      ? GlassColors.sky
      : GlassColors.accent;

  const StatusIcon =
    summary.statusTone === "achieved"
      ? Award
      : summary.statusTone === "ahead" || summary.statusTone === "on_track"
      ? CheckCircle2
      : summary.statusTone === "upcoming"
      ? Calendar
      : summary.statusTone === "behind"
      ? AlertTriangle
      : Clock;

  return (
    <Pressable
      onPress={onPressManage}
      style={({ pressed }) => [pressed && { opacity: 0.88 }]}
    >
      <GlassCard radius={22} interactive style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <View style={styles.orbSmall}>
              <Target size={14} color={GlassColors.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.eyebrow} numberOfLines={1}>
                {activeTarget.target_year} TARGET · {getRevenueSourceLabel(summary.source).toUpperCase()} ·{" "}
                {activeTarget.revenue_basis === "collected" ? "COLLECTED" : "INVOICED"}
              </Text>
              <Text style={styles.headline} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {formatMoney(summary.earned, summary.targetCurrency, { compact: true })}{" "}
                <Text style={styles.targetOf}>
                  / {formatMoney(activeTarget.revenue_target, summary.targetCurrency, { compact: true })}
                </Text>
              </Text>
            </View>
          </View>

          <View style={[styles.badge, { borderColor: `${toneColor}55`, backgroundColor: `${toneColor}1F` }]}>
            <StatusIcon size={11} color={toneColor} />
            <Text style={[styles.badgeText, { color: toneColor }]} numberOfLines={1}>
              {summary.statusLabel}
            </Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: toneColor,
                width: `${Math.min(100, Math.max(summary.pct > 0 ? 3 : 0, summary.pct))}%`,
              },
            ]}
          />
        </View>

        <View style={styles.bottomRow}>
          <Text style={styles.metaText}>
            <Text style={{ color: GlassColors.text, fontWeight: "800" }}>
              {summary.pct.toFixed(1)}%
            </Text>{" "}
            complete ·{" "}
            {summary.remaining > 0
              ? `${formatMoney(summary.remaining, summary.targetCurrency, { compact: true })} to go`
              : "Target exceeded"}
          </Text>
          <View style={styles.linkWrap}>
            <Text style={styles.linkText}>Targets &amp; Tax</Text>
            <ArrowRight size={12} color={GlassColors.accent} />
          </View>
        </View>
      </GlassCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  emptyCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 15,
    gap: 12,
    marginBottom: 20,
  },
  orb: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "rgba(250, 204, 21, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    color: GlassColors.text,
    fontSize: 14.5,
    fontWeight: "800",
  },
  emptySub: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  card: {
    padding: 16,
    gap: 11,
    marginBottom: 20,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  orbSmall: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    color: GlassColors.textMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  headline: {
    color: GlassColors.text,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 1,
  },
  targetOf: {
    color: GlassColors.textSecondary,
    fontSize: 13.5,
    fontWeight: "600",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "800",
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaText: {
    color: GlassColors.textSecondary,
    fontSize: 11.5,
    flex: 1,
  },
  linkWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  linkText: {
    color: GlassColors.accent,
    fontSize: 11.5,
    fontWeight: "800",
  },
});
