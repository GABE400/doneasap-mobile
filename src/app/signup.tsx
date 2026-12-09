import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Link } from "expo-router";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Sparkles,
  User,
} from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  LiquidScreen,
} from "@/components/liquid-glass";

export default function SignupScreen() {
  const { signup } = useAuth();
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSignup = async () => {
    setError(null);
    if (!name.trim() || !email.trim() || password.length < 6) {
      setError("Enter your name, email, and a password (6+ characters).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await signup({
        name: name.trim(),
        companyName: companyName.trim() || undefined,
        email: email.trim(),
        password,
      });
      if (!res.ok) {
        setError(res.error || "Could not create account.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <GlassCard variant="accent" radius={22} style={styles.iconBadge}>
              <Image
                source={require("@/assets/images/app-icon.png")}
                style={styles.appIcon}
                resizeMode="contain"
              />
            </GlassCard>
            <Image
              source={require("@/assets/images/logo-dark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
            <View style={styles.trialBadge}>
              <Sparkles size={11} color={GlassColors.accent} />
              <Text style={styles.trialBadgeText}>7-DAY FREE TRIAL · WEB + MOBILE SYNC</Text>
            </View>
          </View>

          <GlassCard radius={30} style={styles.card}>
            <Text style={styles.cardTitle}>Create your workspace</Text>
            <Text style={styles.cardDesc}>
              Launch your offline-ready POS, CRM &amp; AI agents in seconds
            </Text>

            {error ? (
              <GlassCard variant="danger" radius={14} style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </GlassCard>
            ) : null}

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <User size={11} color={GlassColors.textMuted} />
                <Text style={styles.label}>FULL NAME</Text>
              </View>
              <GlassInput
                value={name}
                onChangeText={setName}
                placeholder="Jane Banda"
                autoComplete="name"
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Building2 size={11} color={GlassColors.textMuted} />
                <Text style={styles.label}>BUSINESS / COMPANY NAME</Text>
              </View>
              <GlassInput
                value={companyName}
                onChangeText={setCompanyName}
                placeholder="Acme Retail Studio"
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Mail size={11} color={GlassColors.textMuted} />
                <Text style={styles.label}>WORK EMAIL</Text>
              </View>
              <GlassInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@company.com"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Lock size={11} color={GlassColors.textMuted} />
                <Text style={styles.label}>PASSWORD</Text>
              </View>
              <View style={styles.passwordWrap}>
                <GlassInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 6 characters"
                  secureTextEntry={!showPassword}
                  style={{ paddingRight: 46 }}
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={10}
                  style={styles.eyeBtn}
                >
                  {showPassword ? (
                    <EyeOff size={17} color={GlassColors.textSecondary} />
                  ) : (
                    <Eye size={17} color={GlassColors.textSecondary} />
                  )}
                </Pressable>
              </View>
            </View>

            <GlassButton
              onPress={handleSignup}
              disabled={submitting}
              style={{ marginTop: 20 }}
            >
              {submitting ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <>
                  <Text style={styles.buttonText}>Create Workspace</Text>
                  <ArrowRight size={16} color={GlassColors.accentDark} />
                </>
              )}
            </GlassButton>

            <Text style={styles.legalText}>
              By continuing, you agree to DoneAsap&apos;s{" "}
              <Text
                style={styles.legalLink}
                onPress={() => Linking.openURL("https://doneasap.app/terms").catch(() => {})}
              >
                Terms of Service
              </Text>{" "}
              and{" "}
              <Text
                style={styles.legalLink}
                onPress={() =>
                  Linking.openURL("https://doneasap.app/refund-policy").catch(() => {})
                }
              >
                Privacy &amp; Refund Policy
              </Text>
              .
            </Text>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <Link href="/login" style={styles.footerLink}>
                Sign in
              </Link>
            </View>
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 20 },
  header: { alignItems: "center", marginBottom: 18 },
  iconBadge: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    padding: 9,
    marginBottom: 10,
  },
  appIcon: { width: 36, height: 36, borderRadius: 9 },
  logo: { width: 150, height: 34, marginBottom: 8 },
  trialBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
  },
  trialBadgeText: {
    color: GlassColors.accent,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  card: { padding: 22 },
  cardTitle: {
    color: GlassColors.text,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  cardDesc: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    marginTop: 3,
    marginBottom: 12,
  },
  fieldGroup: { marginTop: 10 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6 },
  label: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.9,
  },
  passwordWrap: { position: "relative", justifyContent: "center" },
  eyeBtn: {
    position: "absolute",
    right: 14,
    height: "100%",
    justifyContent: "center",
  },
  buttonText: { color: GlassColors.accentDark, fontWeight: "800", fontSize: 15 },
  errorBox: { padding: 12, marginBottom: 8 },
  errorText: { color: GlassColors.danger, fontSize: 13 },
  legalText: {
    color: GlassColors.textMuted,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
    marginTop: 12,
  },
  legalLink: { color: GlassColors.accent, fontWeight: "700" },
  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 14 },
  footerText: { color: GlassColors.textSecondary, fontSize: 13 },
  footerLink: { color: GlassColors.accent, fontSize: 13, fontWeight: "700" },
});
