import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { ShieldCheck, LogOut, RotateCcw, Sparkles, Check, X } from "lucide-react-native";
import type { PurchasesOffering, PurchasesPackage } from "react-native-purchases";
import { useAuth } from "@/lib/auth-context";
import {
  getMobileOfferings,
  isRevenueCatKeyConfigured,
  purchaseMobilePackage,
  restoreMobilePurchases,
} from "@/lib/revenuecat";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassPill,
  LiquidScreen,
} from "@/components/liquid-glass";

const MOBILE_PLAN_SPECS = [
  {
    tier: "starter",
    name: "Starter",
    monthlyUsd: "$19",
    annualUsd: "$15",
    annualTotal: "$180/yr",
    productIds: {
      monthly: "doneasap_starter_monthly",
      annual: "doneasap_starter_annual",
    },
    features: [
      "7-day free trial · Cancel anytime",
      "Up to 2 team seats",
      "Offline POS, Stock Inventory, Invoices, Quotes & Receipts",
      "Contracts/SOW with Client E-Signatures & 30 AI runs/mo",
    ],
  },
  {
    tier: "growth",
    name: "Growth & Pro",
    badge: "MOST POPULAR",
    monthlyUsd: "$49",
    annualUsd: "$39",
    annualTotal: "$468/yr",
    productIds: {
      monthly: "doneasap_growth_monthly",
      annual: "doneasap_growth_annual",
    },
    features: [
      "Everything in Starter + up to 10 team seats & RBAC",
      "Collaborative 6-Agent AI Fleet + Mobile Approval Queue",
      "200 platform AI runs/mo (+ unlimited BYOK)",
      "45 Cloud Browser min/mo + 200 verified prospect scans/mo",
    ],
  },
  {
    tier: "enterprise",
    name: "Enterprise",
    badge: "UNLIMITED SCALE",
    monthlyUsd: "$129",
    annualUsd: "$103",
    annualTotal: "$1,236/yr",
    productIds: {
      monthly: "doneasap_enterprise_monthly",
      annual: "doneasap_enterprise_annual",
    },
    features: [
      "Unlimited team seats & custom AI agents",
      "600 platform AI runs/mo (+ unlimited BYOK)",
      "180 Cloud Browser min/mo & unlimited prospect scans",
      "Priority dedicated support & full audit trail",
    ],
  },
] as const;

function formatStoreLabel(store: string | null | undefined): string {
  const normalized = (store || "").toUpperCase();
  if (normalized.includes("APP_STORE") || normalized.includes("MAC_APP_STORE")) {
    return "App Store";
  }
  if (normalized.includes("PLAY_STORE")) {
    return "Google Play";
  }
  return "Mobile Store";
}

export default function BillingScreen() {
  const router = useRouter();
  const { user, entitlement, refreshBilling, logout } = useAuth();
  const [cycle, setCycle] = useState<"monthly" | "annual">("annual");
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const isManagedOnWeb =
    entitlement?.hasAccess && entitlement?.billingProvider === "dodo";

  useEffect(() => {
    if (!isManagedOnWeb && isRevenueCatKeyConfigured()) {
      getMobileOfferings().then(setOffering).catch(() => {});
    }
  }, [isManagedOnWeb]);

  const findMatchingPackage = (tier: string): PurchasesPackage | undefined => {
    const pkgs = offering?.availablePackages || [];
    const targetId = `doneasap_${tier}_${cycle}`;
    return (
      pkgs.find((p) => p.product.identifier.toLowerCase() === targetId) ||
      pkgs.find(
        (p) =>
          p.product.identifier.toLowerCase().includes(tier) &&
          (cycle === "annual"
            ? p.product.identifier.toLowerCase().includes("annual") ||
              p.product.identifier.toLowerCase().includes("year")
            : p.product.identifier.toLowerCase().includes("month"))
      )
    );
  };

  const handleSubscribe = async (tier: string) => {
    const pkg = findMatchingPackage(tier);
    if (!pkg) {
      Alert.alert(
        "Plan Unavailable",
        "This subscription plan isn't available for in-app purchase right now. Please try again later or manage your plan at doneasap.app."
      );
      return;
    }
    setBusyTier(tier);
    try {
      const res = await purchaseMobilePackage(pkg);
      if (res.success) {
        await refreshBilling();
        Alert.alert("Subscribed!", "Your DoneAsap plan is active across mobile and web.");
      } else if (!res.cancelled && res.error) {
        Alert.alert("Purchase Error", res.error);
      }
    } finally {
      setBusyTier(null);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const res = await restoreMobilePurchases();
      await refreshBilling();
      Alert.alert(
        res.success ? "Restored" : "Restore Failed",
        res.success ? "Checked App Store / Google Play purchases." : res.error || "Try again."
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Billing &amp; Account
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {user?.email}
            </Text>
          </View>
          <GlassPill onPress={() => router.back()} style={styles.closePill}>
            <X size={16} color={GlassColors.text} />
          </GlassPill>
        </View>

        {/* Active Plan Glass Card */}
        <GlassCard style={styles.card}>
          <View style={styles.badgeRow}>
            <View style={styles.iconOrb}>
              <ShieldCheck size={16} color={GlassColors.success} />
            </View>
            <Text style={styles.cardTitle}>
              {entitlement?.planName || "Workspace Plan"}
            </Text>
          </View>
          <Text style={styles.meta}>
            Status: {(entitlement?.status || entitlement?.accessMode || "Inactive").toUpperCase()}
          </Text>
          <Text style={styles.meta}>
            Billing Source:{" "}
            {entitlement?.billingProvider === "revenuecat"
              ? `Mobile In-App (${formatStoreLabel(entitlement.revenuecatStore)})`
              : entitlement?.billingProvider === "dodo"
              ? "Web Billing (doneasap.app)"
              : entitlement?.billingProvider === "manual"
              ? "Access Pass"
              : "Not subscribed"}
          </Text>
          {entitlement?.daysRemaining !== null && entitlement?.daysRemaining !== undefined ? (
            <Text style={styles.meta}>Days remaining: {entitlement.daysRemaining}</Text>
          ) : null}
        </GlassCard>

        {isManagedOnWeb ? (
          <GlassCard variant="success" style={styles.card}>
            <Text style={styles.infoTitle}>Managed on Web (doneasap.app)</Text>
            <Text style={styles.infoText}>
              Your active web subscription automatically unlocks the DoneAsap mobile app. Manage or
              cancel your plan anytime at doneasap.app → Billing &amp; Plans.
            </Text>
          </GlassCard>
        ) : (
          <View style={{ gap: 14 }}>
            <GlassCard radius={999} style={styles.cycleRow}>
              <Pressable
                onPress={() => setCycle("monthly")}
                style={[styles.cycleBtn, cycle === "monthly" && styles.cycleBtnActive]}
              >
                <Text
                  style={[styles.cycleText, cycle === "monthly" && styles.cycleTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Monthly
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCycle("annual")}
                style={[styles.cycleBtn, cycle === "annual" && styles.cycleBtnActive]}
              >
                <Text
                  style={[styles.cycleText, cycle === "annual" && styles.cycleTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Annual (Save 20%)
                </Text>
              </Pressable>
            </GlassCard>

            {MOBILE_PLAN_SPECS.map((plan) => {
              const matchedPkg = findMatchingPackage(plan.tier);
              const isCurrent =
                entitlement?.hasAccess && entitlement?.planTier === plan.tier;
              const priceDisplay = matchedPkg
                ? matchedPkg.product.priceString
                : cycle === "annual"
                ? `${plan.annualUsd}/mo`
                : `${plan.monthlyUsd}/mo`;

              return (
                <GlassCard
                  key={plan.tier}
                  variant={plan.tier === "growth" ? "accent" : "regular"}
                  style={styles.card}
                >
                  <View style={styles.planTop}>
                    <Text style={styles.planName}>{plan.name}</Text>
                    {"badge" in plan && plan.badge ? (
                      <View style={styles.planBadge}>
                        <Text style={styles.planBadgeText}>{plan.badge}</Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.priceRow}>
                    <Text style={styles.priceMain}>{priceDisplay}</Text>
                    {!matchedPkg && cycle === "annual" ? (
                      <Text style={styles.priceSub}>billed {plan.annualTotal}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.trialHint}>$0 today · 7-day free trial</Text>

                  <View style={{ gap: 7, marginVertical: 8 }}>
                    {plan.features.map((f, idx) => (
                      <View key={idx} style={styles.featRow}>
                        <Check size={14} color={GlassColors.success} style={{ marginTop: 1 }} />
                        <Text style={styles.featText}>{f}</Text>
                      </View>
                    ))}
                  </View>

                  <GlassButton
                    variant={isCurrent ? "success" : "primary"}
                    onPress={() => handleSubscribe(plan.tier)}
                    disabled={isCurrent || busyTier !== null}
                    style={{ marginTop: 4 }}
                  >
                    {busyTier === plan.tier ? (
                      <ActivityIndicator color={GlassColors.accentDark} />
                    ) : (
                      <>
                        <Sparkles
                          size={14}
                          color={isCurrent ? GlassColors.success : GlassColors.accentDark}
                        />
                        <Text
                          style={[
                            styles.pkgAction,
                            isCurrent && { color: GlassColors.success },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          {isCurrent ? "Current Active Plan" : `Start 7-Day Trial · ${plan.name}`}
                        </Text>
                      </>
                    )}
                  </GlassButton>
                </GlassCard>
              );
            })}

            <GlassButton variant="secondary" onPress={handleRestore} disabled={restoring}>
              <RotateCcw size={14} color={GlassColors.text} />
              <Text style={styles.secondaryBtnText}>
                {restoring ? "Restoring..." : "Restore Store Purchases"}
              </Text>
            </GlassButton>
          </View>
        )}

        <GlassButton variant="danger" onPress={logout}>
          <LogOut size={16} color={GlassColors.danger} />
          <Text style={styles.logoutText}>Sign Out &amp; Clear Offline Data</Text>
        </GlassButton>
      </ScrollView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32, gap: 14 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  closePill: {
    width: 36,
    height: 36,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 13, marginTop: 2 },
  card: {
    padding: 18,
    gap: 6,
  },
  iconOrb: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(52, 211, 153, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardTitle: { color: GlassColors.text, fontSize: 16, fontWeight: "700" },
  meta: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  infoTitle: { color: GlassColors.success, fontSize: 15, fontWeight: "800" },
  infoText: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  cycleRow: {
    flexDirection: "row",
    padding: 4,
    gap: 6,
  },
  cycleBtn: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: "center",
  },
  cycleBtnActive: {
    backgroundColor: GlassColors.accent,
  },
  cycleText: { color: GlassColors.textSecondary, fontSize: 13, fontWeight: "700" },
  cycleTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  planTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  planName: { color: GlassColors.text, fontSize: 18, fontWeight: "800", flexShrink: 1 },
  planBadge: {
    backgroundColor: GlassColors.accent,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  planBadgeText: { color: GlassColors.accentDark, fontSize: 9, fontWeight: "900", letterSpacing: 0.4 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 4, flexWrap: "wrap" },
  priceMain: { color: GlassColors.text, fontSize: 30, fontWeight: "900", letterSpacing: -0.6 },
  priceSub: { color: GlassColors.textMuted, fontSize: 12 },
  trialHint: { color: GlassColors.success, fontSize: 12, fontWeight: "700" },
  featRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  featText: { color: GlassColors.textSecondary, fontSize: 12.5, flex: 1, lineHeight: 18 },
  pkgAction: { color: GlassColors.accentDark, fontSize: 13, fontWeight: "800", flexShrink: 1 },
  secondaryBtnText: { color: GlassColors.text, fontSize: 13, fontWeight: "700" },
  logoutText: { color: GlassColors.danger, fontSize: 14, fontWeight: "700" },
});
