import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  ShieldCheck,
  LogOut,
  RotateCcw,
  Sparkles,
  Check,
  X,
  Mail,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Tag,
} from "lucide-react-native";
import type { PurchasesOffering, PurchasesPackage } from "react-native-purchases";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  getMobileManagementUrl,
  getMobileOfferings,
  isRevenueCatKeyConfigured,
  presentIosOfferCodeRedemption,
  purchaseMobilePackage,
  restoreMobilePurchases,
} from "@/lib/revenuecat";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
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
  const { user, entitlement, isOnline, syncBillingAfterPurchase, logout, deleteAccount } = useAuth();
  const [cycle, setCycle] = useState<"monthly" | "annual">("annual");
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const canManageBilling = entitlement?.canManageBilling !== false;
  const isManagedOnWeb =
    entitlement?.hasAccess && entitlement?.billingProvider === "dodo";
  const isAccessPass = Boolean(
    entitlement?.hasAccess &&
      (entitlement?.billingProvider === "manual" ||
        entitlement?.status === "comped_forever" ||
        entitlement?.status === "comped_limited")
  );
  const isTrialEligible = !entitlement?.hadPriorSubscription && !entitlement?.hasAccess;
  const isPaywallGate = Boolean(
    user &&
      user.role !== "admin" &&
      entitlement &&
      !entitlement.hasAccess &&
      entitlement.accessMode === "activation_required"
  );

  useEffect(() => {
    if (canManageBilling && !isManagedOnWeb && !isAccessPass && isRevenueCatKeyConfigured()) {
      getMobileOfferings().then(setOffering).catch(() => {});
    }
  }, [canManageBilling, isManagedOnWeb, isAccessPass]);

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
        const updated = await syncBillingAfterPurchase();
        Alert.alert(
          "Subscribed!",
          "Your DoneAsap plan is active and synced across mobile and web."
        );
        if (updated?.hasAccess || res.hasActiveEntitlement) {
          router.replace("/(tabs)");
        }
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
      const updated = await syncBillingAfterPurchase();
      Alert.alert(
        res.success ? "Restored" : "Restore Failed",
        res.success
          ? res.hasActiveEntitlement || updated?.hasAccess
            ? "Active store subscription restored and synced!"
            : "Checked App Store / Google Play purchases — no active subscription found."
          : res.error || "Try again."
      );
      if (updated?.hasAccess || res.hasActiveEntitlement) {
        router.replace("/(tabs)");
      }
    } finally {
      setRestoring(false);
    }
  };

  const handleManageSubscription = async () => {
    const url = await getMobileManagementUrl();
    openExternalUrl(url);
  };

  const handleRedeemIosOfferCode = async () => {
    const res = await presentIosOfferCodeRedemption();
    if (!res.supported && res.error) {
      Alert.alert("Offer Codes", res.error);
      return;
    }
    const updated = await syncBillingAfterPurchase();
    if (updated?.hasAccess) {
      router.replace("/(tabs)");
    }
  };

  const handleResendVerification = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Connect to the internet to resend your verification email.");
      return;
    }
    setResendingVerify(true);
    try {
      const res = await apiFetch<{ message?: string }>("/api/auth/resend-verification", {
        method: "POST",
      });
      if (!res.ok) {
        Alert.alert("Could Not Send", res.error || "Please try again in a moment.");
        return;
      }
      Alert.alert(
        "Verification Email Sent",
        res.data?.message || `We sent a fresh verification link to ${user?.email}.`
      );
    } finally {
      setResendingVerify(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      Alert.alert("Confirmation Required", 'Type "DELETE" in the confirmation box to proceed.');
      return;
    }
    if (!deletePassword.trim()) {
      Alert.alert("Password Required", "Enter your account password to permanently delete your account.");
      return;
    }
    setDeleting(true);
    try {
      const res = await deleteAccount(deletePassword);
      if (!res.ok) {
        Alert.alert("Deletion Failed", res.error || "Could not delete account.");
        return;
      }
      setDeleteModalOpen(false);
      setDeleteConfirmText("");
      setDeletePassword("");
      Alert.alert("Account Deleted", "Your DoneAsap account and local data have been permanently removed.");
    } finally {
      setDeleting(false);
    }
  };

  const openExternalUrl = (url: string) => {
    Linking.openURL(url).catch(() => {
      Alert.alert("Unable to Open Link", `Please visit ${url} in your browser.`);
    });
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              {isPaywallGate ? "Activate Your Workspace" : "Billing & Account"}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {user?.email}
            </Text>
          </View>
          {!isPaywallGate ? (
            <GlassPill onPress={() => router.back()} style={styles.closePill}>
              <X size={16} color={GlassColors.text} />
            </GlassPill>
          ) : null}
        </View>

        {isPaywallGate ? (
          <GlassCard variant="accent" style={styles.card}>
            <Text style={styles.cardTitle}>Start Your 7-Day Free Trial</Text>
            <Text style={styles.meta}>
              Choose a plan below to unlock offline POS, CRM, invoicing, contracts, and your AI
              agent fleet across mobile and web. Already subscribed on doneasap.app? Tap Restore
              below or sign in with that account.
            </Text>
          </GlassCard>
        ) : null}

        {/* Unverified Email Banner */}
        {user?.emailVerified === false ? (
          <GlassCard variant="warning" style={styles.card}>
            <View style={styles.badgeRow}>
              <View style={styles.warnOrb}>
                <Mail size={15} color={GlassColors.warning} />
              </View>
              <Text style={styles.warnTitle}>Verify Your Email Address</Text>
            </View>
            <Text style={styles.infoText}>
              Your email ({user.email}) is not verified yet. Check your inbox or spam folder, or send
              a fresh verification link.
            </Text>
            <GlassButton
              variant="secondary"
              onPress={handleResendVerification}
              disabled={resendingVerify}
              style={{ marginTop: 4 }}
            >
              {resendingVerify ? (
                <ActivityIndicator color={GlassColors.text} />
              ) : (
                <>
                  <Mail size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryBtnText}>Resend Verification Email</Text>
                </>
              )}
            </GlassButton>
          </GlassCard>
        ) : null}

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
          {entitlement?.hasAccess && entitlement?.billingProvider === "revenuecat" ? (
            <GlassButton
              variant="secondary"
              onPress={handleManageSubscription}
              style={{ marginTop: 8, paddingVertical: 10 }}
            >
              <ExternalLink size={14} color={GlassColors.accent} />
              <Text style={styles.secondaryBtnText}>Manage Store Subscription</Text>
            </GlassButton>
          ) : null}
        </GlassCard>

        {!canManageBilling ? (
          <GlassCard variant="warning" style={styles.card}>
            <Text style={styles.warnTitle}>Managed by Workspace Owner</Text>
            <Text style={styles.infoText}>
              Billing, subscriptions, and payment cards are managed exclusively by your workspace
              owner. Contact your owner if your plan needs an upgrade or renewal.
            </Text>
          </GlassCard>
        ) : isAccessPass ? (
          <GlassCard variant="success" style={styles.card}>
            <Text style={styles.infoTitle}>
              {entitlement?.status === "comped_forever"
                ? "Free Forever Access Pass"
                : "Active Access Pass"}
            </Text>
            <Text style={styles.infoText}>
              Your workspace is unlocked via an administrative access pass with zero recurring
              billing on mobile or web.
            </Text>
          </GlassCard>
        ) : isManagedOnWeb ? (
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
              const isSameActiveTier =
                Boolean(entitlement?.hasAccess) && entitlement?.planTier === plan.tier;
              const isCurrent =
                isSameActiveTier &&
                (!entitlement?.billingCycle || entitlement.billingCycle === cycle);
              const isCycleSwitch = isSameActiveTier && !isCurrent;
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
                  <Text style={styles.trialHint}>
                    {isTrialEligible
                      ? "$0 today · 7-day free trial"
                      : cycle === "annual"
                      ? `Billed ${plan.annualTotal} · Save 20%`
                      : `Billed ${plan.monthlyUsd}/mo · Cancel anytime`}
                  </Text>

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
                          {isCurrent
                            ? "Current Active Plan"
                            : isCycleSwitch
                            ? `Switch to ${cycle === "annual" ? "Annual (-20%)" : "Monthly"}`
                            : isTrialEligible
                            ? `Start 7-Day Trial · ${plan.name}`
                            : `Switch to ${plan.name}`}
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

            {Platform.OS === "ios" ? (
              <GlassButton variant="secondary" onPress={handleRedeemIosOfferCode}>
                <Tag size={14} color={GlassColors.accent} />
                <Text style={styles.secondaryBtnText}>Redeem App Store Offer Code</Text>
              </GlassButton>
            ) : null}
          </View>
        )}

        {/* Store-Compliant Legal & Auto-Renewal Disclosure */}
        <GlassCard variant="clear" style={styles.card}>
          <Text style={styles.legalTitle}>Subscription Terms &amp; Legal</Text>
          <Text style={styles.legalText}>
            Subscriptions include a 7-day free trial for eligible new subscribers and automatically
            renew unless canceled at least 24 hours before the end of the current period. Manage or
            cancel anytime in your App Store / Google Play account settings (or at doneasap.app for
            web plans).
          </Text>
          <View style={styles.legalLinksRow}>
            <Pressable
              onPress={() => openExternalUrl("https://doneasap.app/terms")}
              style={({ pressed }) => [styles.legalLinkBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.legalLinkText}>Terms of Service</Text>
              <ExternalLink size={12} color={GlassColors.accent} />
            </Pressable>
            <Text style={styles.legalDot}>·</Text>
            <Pressable
              onPress={() => openExternalUrl("https://doneasap.app/refund-policy")}
              style={({ pressed }) => [styles.legalLinkBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.legalLinkText}>Privacy &amp; Refund Policy</Text>
              <ExternalLink size={12} color={GlassColors.accent} />
            </Pressable>
          </View>
        </GlassCard>

        <GlassButton variant="secondary" onPress={logout}>
          <LogOut size={16} color={GlassColors.text} />
          <Text style={styles.secondaryBtnText}>Sign Out &amp; Clear Offline Data</Text>
        </GlassButton>

        <GlassButton variant="danger" onPress={() => setDeleteModalOpen(true)}>
          <Trash2 size={16} color={GlassColors.danger} />
          <Text style={styles.logoutText}>Delete Account Permanently</Text>
        </GlassButton>
      </ScrollView>

      {/* Permanent Account Deletion Modal (App Store & Play Store Required) */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!deleting) setDeleteModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <View style={styles.badgeRow}>
                <AlertTriangle size={18} color={GlassColors.danger} />
                <Text style={styles.modalTitle}>Delete Account Permanently</Text>
              </View>
              <GlassPill
                onPress={() => !deleting && setDeleteModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <Text style={styles.legalText}>
              This permanently removes your DoneAsap login, cancels any linked web subscription, and
              clears offline data on this device. This action cannot be undone.
            </Text>

            <View style={{ gap: 10 }}>
              <Text style={styles.label}>TYPE DELETE TO CONFIRM</Text>
              <GlassInput
                value={deleteConfirmText}
                onChangeText={setDeleteConfirmText}
                placeholder="DELETE"
                autoCapitalize="characters"
              />
              <Text style={styles.label}>ACCOUNT PASSWORD</Text>
              <GlassInput
                value={deletePassword}
                onChangeText={setDeletePassword}
                placeholder="Enter your password"
                secureTextEntry
              />
            </View>

            <GlassButton
              variant="danger"
              onPress={handleConfirmDeleteAccount}
              disabled={deleting}
              style={{ marginTop: 4 }}
            >
              {deleting ? (
                <ActivityIndicator color={GlassColors.danger} />
              ) : (
                <>
                  <Trash2 size={15} color={GlassColors.danger} />
                  <Text style={styles.logoutText}>Permanently Delete My Account</Text>
                </>
              )}
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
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
  warnOrb: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(251, 191, 36, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  warnTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  legalTitle: { color: GlassColors.text, fontSize: 13.5, fontWeight: "800" },
  legalText: { color: GlassColors.textMuted, fontSize: 12, lineHeight: 18 },
  legalLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 4,
  },
  legalLinkBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  legalLinkText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "700" },
  legalDot: { color: GlassColors.textMuted, fontSize: 12 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 12, 0.72)",
    justifyContent: "flex-end",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  modalTitle: { color: GlassColors.text, fontSize: 16.5, fontWeight: "800" },
  label: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9 },
});
