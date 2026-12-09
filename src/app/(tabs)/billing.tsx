import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ShieldCheck, LogOut, RotateCcw, Sparkles, Check } from "lucide-react-native";
import type { PurchasesOffering, PurchasesPackage } from "react-native-purchases";
import { useAuth } from "@/lib/auth-context";
import {
  getMobileOfferings,
  isRevenueCatKeyConfigured,
  purchaseMobilePackage,
  restoreMobilePurchases,
} from "@/lib/revenuecat";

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

export default function BillingScreen() {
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
        "Store Product Not Linked Yet",
        `Configure "${`doneasap_${tier}_${cycle}`}" in App Store Connect / Google Play Console and link it to your Default Offering in RevenueCat (with your SDK keys in .env).`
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
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Billing &amp; Account</Text>
        <Text style={styles.subtitle}>{user?.email}</Text>

        {/* Active Plan Card */}
        <View style={styles.card}>
          <View style={styles.badgeRow}>
            <ShieldCheck size={18} color="#34D399" />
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
              ? `Mobile In-App (${entitlement.revenuecatStore || "Store"})`
              : entitlement?.billingProvider === "dodo"
              ? "Web Billing (doneasap.app)"
              : entitlement?.billingProvider === "manual"
              ? "Access Pass"
              : "Not subscribed"}
          </Text>
          {entitlement?.daysRemaining !== null && entitlement?.daysRemaining !== undefined ? (
            <Text style={styles.meta}>Days remaining: {entitlement.daysRemaining}</Text>
          ) : null}
        </View>

        {/* Prevent double-billing if already subscribed on Web via Dodo */}
        {isManagedOnWeb ? (
          <View style={styles.infoBox}>
            <Text style={styles.infoTitle}>Managed on Web (doneasap.app)</Text>
            <Text style={styles.infoText}>
              Your active web subscription automatically unlocks the DoneAsap mobile app. Manage or
              cancel your plan anytime at doneasap.app → Billing &amp; Plans.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <View style={styles.cycleRow}>
              <Pressable
                onPress={() => setCycle("monthly")}
                style={[styles.cycleBtn, cycle === "monthly" && styles.cycleBtnActive]}
              >
                <Text style={[styles.cycleText, cycle === "monthly" && styles.cycleTextActive]}>
                  Monthly
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCycle("annual")}
                style={[styles.cycleBtn, cycle === "annual" && styles.cycleBtnActive]}
              >
                <Text style={[styles.cycleText, cycle === "annual" && styles.cycleTextActive]}>
                  Annual (Save 20%)
                </Text>
              </Pressable>
            </View>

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
                <View
                  key={plan.tier}
                  style={[
                    styles.card,
                    plan.tier === "growth" && { borderColor: "rgba(250,204,21,0.55)" },
                  ]}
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

                  <View style={{ gap: 6, marginVertical: 8 }}>
                    {plan.features.map((f, idx) => (
                      <View key={idx} style={styles.featRow}>
                        <Check size={13} color="#34D399" />
                        <Text style={styles.featText}>{f}</Text>
                      </View>
                    ))}
                  </View>

                  <Pressable
                    onPress={() => handleSubscribe(plan.tier)}
                    disabled={isCurrent || busyTier !== null}
                    style={[
                      styles.pkgBtn,
                      isCurrent && { backgroundColor: "rgba(16,185,129,0.2)" },
                    ]}
                  >
                    {busyTier === plan.tier ? (
                      <ActivityIndicator color="#040508" />
                    ) : (
                      <View style={styles.badgeRow}>
                        <Sparkles size={14} color={isCurrent ? "#34D399" : "#040508"} />
                        <Text
                          style={[
                            styles.pkgAction,
                            isCurrent && { color: "#34D399" },
                          ]}
                        >
                          {isCurrent ? "Current Active Plan" : `Start 7-Day Trial · ${plan.name}`}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              );
            })}

            <Pressable onPress={handleRestore} disabled={restoring} style={styles.secondaryBtn}>
              <RotateCcw size={14} color="#F8FAFC" />
              <Text style={styles.secondaryBtnText}>
                {restoring ? "Restoring..." : "Restore Store Purchases"}
              </Text>
            </Pressable>
          </View>
        )}

        <Pressable onPress={logout} style={styles.logoutBtn}>
          <LogOut size={16} color="#FCA5A5" />
          <Text style={styles.logoutText}>Sign Out &amp; Clear Local Cache</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#040508" },
  container: { padding: 20, paddingBottom: 40, gap: 16 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 13, marginTop: -10 },
  card: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 18,
    padding: 18,
    gap: 6,
  },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  meta: { color: "#94A3B8", fontSize: 13, lineHeight: 19 },
  infoBox: {
    backgroundColor: "rgba(16,185,129,0.1)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.3)",
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  infoTitle: { color: "#34D399", fontSize: 14, fontWeight: "800" },
  infoText: { color: "#CBD5E1", fontSize: 13, lineHeight: 19 },
  cycleRow: {
    flexDirection: "row",
    backgroundColor: "#0C101A",
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: "#1E293B",
    gap: 6,
  },
  cycleBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  cycleBtnActive: { backgroundColor: "#FACC15" },
  cycleText: { color: "#94A3B8", fontSize: 13, fontWeight: "700" },
  cycleTextActive: { color: "#040508", fontWeight: "800" },
  planTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  planName: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
  planBadge: {
    backgroundColor: "#FACC15",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  planBadgeText: { color: "#040508", fontSize: 9, fontWeight: "900" },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 4 },
  priceMain: { color: "#F8FAFC", fontSize: 28, fontWeight: "900" },
  priceSub: { color: "#94A3B8", fontSize: 12 },
  trialHint: { color: "#34D399", fontSize: 11, fontWeight: "700" },
  featRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  featText: { color: "#CBD5E1", fontSize: 12, flex: 1 },
  pkgBtn: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 6,
  },
  pkgAction: { color: "#040508", fontSize: 13, fontWeight: "900" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1E293B",
    borderRadius: 12,
    paddingVertical: 12,
  },
  secondaryBtnText: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(239,68,68,0.12)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.35)",
    borderRadius: 14,
    paddingVertical: 14,
  },
  logoutText: { color: "#FCA5A5", fontSize: 14, fontWeight: "800" },
});
