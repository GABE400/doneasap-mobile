import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  Sparkles,
  Mail,
  Check,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  LogOut,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  LiquidScreen,
} from "@/components/liquid-glass";

const INDUSTRIES = ["Technology", "Agency", "Retail & POS", "Consulting", "Services", "Logistics"] as const;
const TEAM_SIZES = ["1-5", "6-20", "21-50", "50+"] as const;
const CURRENCIES = ["USD", "ZMW", "ZAR", "KES", "NGN", "GBP", "EUR"] as const;

const AGENT_OPTIONS = [
  { id: "sales_agent", label: "Sales & Proposals" },
  { id: "finance_agent", label: "Finance & Invoicing" },
  { id: "support_agent", label: "Client Support" },
  { id: "pm_agent", label: "Projects & Tasks" },
  { id: "operations_agent", label: "Operations & Stock" },
  { id: "executive_assistant", label: "Executive Assistant" },
] as const;

export default function OnboardingScreen() {
  const router = useRouter();
  const { user, refreshUser, refreshBilling, triggerSync, logout } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Step 1
  const [companyName, setCompanyName] = useState(user?.organizationName || "");
  const [website, setWebsite] = useState("");
  const [industry, setIndustry] = useState<string>("Technology");
  const [teamSize, setTeamSize] = useState<string>("1-5");
  const [country, setCountry] = useState("");
  const [baseCurrency, setBaseCurrency] = useState<string>(user?.baseCurrency || "USD");

  // Step 2
  const [targetAudience, setTargetAudience] = useState("");
  const [valueProp, setValueProp] = useState("");

  // Step 3
  const [activeAgents, setActiveAgents] = useState<string[]>(
    AGENT_OPTIONS.map((a) => a.id)
  );
  const [autonomyMode, setAutonomyMode] = useState<"approval_required" | "autonomous">(
    "approval_required"
  );

  const toggleAgent = (id: string) => {
    setActiveAgents((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await apiFetch<{ message?: string }>("/api/auth/resend-verification", {
        method: "POST",
      });
      Alert.alert(
        res.ok ? "Email Sent" : "Error",
        res.ok
          ? res.data?.message || `Verification link sent to ${user?.email}.`
          : res.error || "Could not resend email."
      );
    } finally {
      setResending(false);
    }
  };

  const handleCheckVerified = async () => {
    setCheckingVerify(true);
    try {
      const updated = await refreshUser();
      if (!updated?.emailVerified) {
        Alert.alert(
          "Not Verified Yet",
          "Please click the verification link in your email inbox (or spam folder), then tap again."
        );
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleComplete = async () => {
    if (!companyName.trim()) {
      Alert.alert("Company Name Required", "Enter your business or workspace name in Step 1.");
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch("/api/onboarding", {
        method: "POST",
        body: JSON.stringify({
          companyName: companyName.trim(),
          website: website.trim(),
          industry,
          teamSize,
          country: country.trim(),
          baseCurrency,
          targetAudience: targetAudience.trim(),
          valueProp: valueProp.trim(),
          activeAgents: activeAgents.length > 0 ? activeAgents : ["sales_agent", "finance_agent"],
          autonomyMode,
        }),
      });
      if (!res.ok) {
        Alert.alert("Setup Error", res.error || "Could not complete onboarding.");
        return;
      }
      await refreshUser();
      await refreshBilling().catch(() => {});
      triggerSync().catch(() => {});
      router.replace("/(tabs)");
    } finally {
      setSubmitting(false);
    }
  };

  // Zero-trust email verification gate before onboarding
  if (user?.emailVerified === false) {
    return (
      <LiquidScreen edges={["top", "bottom"]}>
        <ScrollView contentContainerStyle={styles.verifyWrap} showsVerticalScrollIndicator={false}>
          <GlassCard variant="warning" style={styles.verifyCard}>
            <View style={styles.verifyOrb}>
              <Mail size={26} color={GlassColors.warning} />
            </View>
            <Text style={styles.verifyTitle}>Verify Your Email First</Text>
            <Text style={styles.verifyText}>
              We sent a verification link to{" "}
              <Text style={{ color: GlassColors.text, fontWeight: "700" }}>{user.email}</Text>.
              Click the link in your inbox (or spam folder) to unlock workspace setup.
            </Text>

            <GlassButton onPress={handleCheckVerified} disabled={checkingVerify}>
              {checkingVerify ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <>
                  <RefreshCw size={15} color={GlassColors.accentDark} />
                  <Text style={styles.primaryBtnText}>I&apos;ve Verified — Continue</Text>
                </>
              )}
            </GlassButton>

            <GlassButton variant="secondary" onPress={handleResend} disabled={resending}>
              <Mail size={14} color={GlassColors.text} />
              <Text style={styles.secondaryBtnText}>
                {resending ? "Sending..." : "Resend Verification Email"}
              </Text>
            </GlassButton>

            <Pressable onPress={logout} style={styles.signOutLink}>
              <LogOut size={13} color={GlassColors.textMuted} />
              <Text style={styles.signOutText}>Sign out &amp; switch account</Text>
            </Pressable>
          </GlassCard>
        </ScrollView>
      </LiquidScreen>
    );
  }

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.badge}>
            <Sparkles size={13} color={GlassColors.accent} />
            <Text style={styles.badgeText}>STEP {step} OF 3 · WORKSPACE SETUP</Text>
          </View>
          <Text style={styles.title}>
            {step === 1
              ? "Set Up Your Business"
              : step === 2
              ? "Train Your AI Agents"
              : "Activate Your AI Fleet"}
          </Text>
          <Text style={styles.subtitle}>
            {step === 1
              ? "Configure your workspace branding, currency, and team size."
              : step === 2
              ? "Tell DoneAsap who you serve so AI drafts tailored proposals and outreach."
              : "Choose which AI specialists to activate and how they handle approvals."}
          </Text>

          {/* Progress Bar */}
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(step / 3) * 100}%` }]} />
          </View>

          {step === 1 ? (
            <GlassCard style={styles.card}>
              <Text style={styles.label}>COMPANY / WORKSPACE NAME *</Text>
              <GlassInput
                value={companyName}
                onChangeText={setCompanyName}
                placeholder="e.g. Techado Agency Ltd"
              />

              <Text style={styles.label}>WEBSITE (OPTIONAL)</Text>
              <GlassInput
                value={website}
                onChangeText={setWebsite}
                placeholder="https://yourcompany.com"
                autoCapitalize="none"
                keyboardType="url"
              />

              <Text style={styles.label}>COUNTRY</Text>
              <GlassInput
                value={country}
                onChangeText={setCountry}
                placeholder="e.g. Zambia, South Africa, US"
              />

              <Text style={styles.label}>INDUSTRY</Text>
              <View style={styles.chipsWrap}>
                {INDUSTRIES.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => setIndustry(item)}
                    style={[styles.chip, industry === item && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, industry === item && styles.chipTextActive]}>
                      {item}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>TEAM SIZE</Text>
              <View style={styles.chipsWrap}>
                {TEAM_SIZES.map((sz) => (
                  <Pressable
                    key={sz}
                    onPress={() => setTeamSize(sz)}
                    style={[styles.chip, teamSize === sz && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, teamSize === sz && styles.chipTextActive]}>
                      {sz}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>BASE CURRENCY</Text>
              <View style={styles.chipsWrap}>
                {CURRENCIES.map((cur) => (
                  <Pressable
                    key={cur}
                    onPress={() => setBaseCurrency(cur)}
                    style={[styles.chip, baseCurrency === cur && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, baseCurrency === cur && styles.chipTextActive]}>
                      {cur}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </GlassCard>
          ) : step === 2 ? (
            <GlassCard style={styles.card}>
              <Text style={styles.label}>TARGET AUDIENCE / IDEAL CLIENTS</Text>
              <GlassInput
                value={targetAudience}
                onChangeText={setTargetAudience}
                placeholder="e.g. Solar installers, B2B SaaS founders, retail stores in Lusaka"
                multiline
                style={{ minHeight: 82, textAlignVertical: "top" }}
              />

              <Text style={styles.label}>CORE VALUE PROPOSITION</Text>
              <GlassInput
                value={valueProp}
                onChangeText={setValueProp}
                placeholder="e.g. We deliver turnkey web apps and growth systems in 14 days."
                multiline
                style={{ minHeight: 88, textAlignVertical: "top" }}
              />
            </GlassCard>
          ) : (
            <GlassCard style={styles.card}>
              <Text style={styles.label}>ACTIVE AI SPECIALISTS</Text>
              <View style={{ gap: 8 }}>
                {AGENT_OPTIONS.map((ag) => {
                  const selected = activeAgents.includes(ag.id);
                  return (
                    <Pressable
                      key={ag.id}
                      onPress={() => toggleAgent(ag.id)}
                      style={[styles.agentRow, selected && styles.agentRowActive]}
                    >
                      <Text style={styles.agentLabel}>{ag.label}</Text>
                      <View style={[styles.checkOrb, selected && styles.checkOrbActive]}>
                        {selected ? <Check size={12} color={GlassColors.accentDark} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { marginTop: 8 }]}>AUTONOMY MODE</Text>
              <View style={styles.chipsWrap}>
                <Pressable
                  onPress={() => setAutonomyMode("approval_required")}
                  style={[
                    styles.chip,
                    autonomyMode === "approval_required" && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      autonomyMode === "approval_required" && styles.chipTextActive,
                    ]}
                  >
                    Human Approval (Recommended)
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setAutonomyMode("autonomous")}
                  style={[styles.chip, autonomyMode === "autonomous" && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      autonomyMode === "autonomous" && styles.chipTextActive,
                    ]}
                  >
                    Autonomous
                  </Text>
                </Pressable>
              </View>
            </GlassCard>
          )}

          {/* Footer Navigation */}
          <View style={styles.navRow}>
            {step > 1 ? (
              <View style={{ flex: 1 }}>
                <GlassButton
                  variant="secondary"
                  onPress={() => setStep((s) => (s === 3 ? 2 : 1))}
                >
                  <ArrowLeft size={15} color={GlassColors.text} />
                  <Text style={styles.secondaryBtnText}>Back</Text>
                </GlassButton>
              </View>
            ) : null}

            <View style={{ flex: 1.5 }}>
              {step < 3 ? (
                <GlassButton
                  onPress={() => {
                    if (step === 1 && !companyName.trim()) {
                      Alert.alert("Company Name Required", "Please enter your workspace name.");
                      return;
                    }
                    setStep((s) => (s === 1 ? 2 : 3));
                  }}
                >
                  <Text style={styles.primaryBtnText}>Continue</Text>
                  <ArrowRight size={15} color={GlassColors.accentDark} />
                </GlassButton>
              ) : (
                <GlassButton onPress={handleComplete} disabled={submitting}>
                  {submitting ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <ShieldCheck size={16} color={GlassColors.accentDark} />
                      <Text style={styles.primaryBtnText}>Launch Workspace</Text>
                    </>
                  )}
                </GlassButton>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  verifyWrap: { flexGrow: 1, justifyContent: "center", padding: 20 },
  verifyCard: { padding: 24, gap: 14, alignItems: "center" },
  verifyOrb: {
    width: 56,
    height: 56,
    borderRadius: 999,
    backgroundColor: "rgba(251, 191, 36, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  verifyTitle: { color: GlassColors.text, fontSize: 21, fontWeight: "800", textAlign: "center" },
  verifyText: {
    color: GlassColors.textSecondary,
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 20,
  },
  signOutLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 4 },
  signOutText: { color: GlassColors.textMuted, fontSize: 12.5, fontWeight: "600" },
  container: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 36, gap: 12 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6 },
  badgeText: { color: GlassColors.accent, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  title: { color: GlassColors.text, fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
    marginVertical: 4,
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: GlassColors.accent },
  card: { padding: 16, gap: 10 },
  label: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginTop: 2,
  },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  chipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  chipText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  agentRowActive: {
    backgroundColor: "rgba(250, 204, 21, 0.12)",
    borderColor: "rgba(250, 204, 21, 0.4)",
  },
  agentLabel: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  checkOrb: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  checkOrbActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  navRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  primaryBtnText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
  secondaryBtnText: { color: GlassColors.text, fontSize: 14, fontWeight: "700" },
});
